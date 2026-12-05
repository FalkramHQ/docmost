import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Post,
  Req,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { IsString, IsUUID } from 'class-validator';
import * as path from 'path';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthUser } from '../../common/decorators/auth-user.decorator';
import { AuthWorkspace } from '../../common/decorators/auth-workspace.decorator';
import { OAuthScope } from '../../common/decorators/oauth-scope.decorator';
import { FileInterceptor } from '../../common/interceptors/file.interceptor';
import { bufferMultipartFile } from '../../common/helpers/multipart.utils';
import { Page, User, Workspace } from '@docmost/db/types/entity.types';
import { PageRepo } from '@docmost/db/repos/page/page.repo';
import { PageAccessService } from '../page/page-access/page-access.service';
import SpaceAbilityFactory from '../casl/abilities/space-ability.factory';
import {
  SpaceCaslAction,
  SpaceCaslSubject,
} from '../casl/interfaces/space-ability.type';
import { HTML_PAGE_MAX_BYTES, HtmlPageService } from './html-page.service';
import { HtmlPageLockService } from './html-page-lock.service';

class HtmlPageIdDto {
  @IsString()
  pageId: string;
}

class HtmlPageVersionDto extends HtmlPageIdDto {
  @IsUUID()
  versionId: string;
}

const HTML_EXTENSIONS = ['.html', '.htm'];

@UseGuards(JwtAuthGuard)
@Controller('html-pages')
export class HtmlPageController {
  constructor(
    private readonly htmlPageService: HtmlPageService,
    private readonly pageRepo: PageRepo,
    private readonly pageAccessService: PageAccessService,
    private readonly spaceAbility: SpaceAbilityFactory,
    private readonly htmlPageLock: HtmlPageLockService,
  ) {}

  @UseInterceptors(FileInterceptor)
  @HttpCode(HttpStatus.OK)
  @Post('create')
  @OAuthScope('write')
  async create(
    @Req() req: any,
    @AuthUser() user: User,
    @AuthWorkspace() workspace: Workspace,
  ) {
    const { raw, fileName, fields } = await readHtmlUpload(req);
    const spaceId = fields.spaceId;
    const parentPageId = fields.parentPageId || undefined;
    if (!spaceId) throw new BadRequestException('spaceId is required');

    if (parentPageId) {
      const parent = await this.findLivePage(parentPageId);
      if (parent.spaceId !== spaceId) {
        throw new NotFoundException('Parent page not found');
      }
      await this.pageAccessService.validateCanEdit(parent, user);
    } else {
      const ability = await this.spaceAbility.createForUser(user, spaceId);
      if (ability.cannot(SpaceCaslAction.Create, SpaceCaslSubject.Page)) {
        throw new ForbiddenException();
      }
    }

    return this.htmlPageService.create({
      raw,
      fileName,
      spaceId,
      parentPageId,
      userId: user.id,
      workspaceId: workspace.id,
    });
  }

  @UseInterceptors(FileInterceptor)
  @HttpCode(HttpStatus.OK)
  @Post('replace')
  @OAuthScope('write')
  async replace(@Req() req: any, @AuthUser() user: User) {
    const { raw, fields } = await readHtmlUpload(req);
    if (!fields.pageId) throw new BadRequestException('pageId is required');
    const page = await this.findLivePage(fields.pageId);
    await this.pageAccessService.validateCanEdit(page, user);
    await this.htmlPageLock.assertCanModify(page, user);
    await this.htmlPageService.replace(page, raw, user.id);
    return this.content(page, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('info')
  @OAuthScope('read')
  async info(@Body() dto: HtmlPageIdDto, @AuthUser() user: User) {
    const page = await this.findLivePage(dto.pageId);
    await this.pageAccessService.validateCanView(page, user);
    return this.content(page, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('versions')
  @OAuthScope('read')
  async versions(@Body() dto: HtmlPageIdDto, @AuthUser() user: User) {
    const page = await this.findLivePage(dto.pageId);
    await this.pageAccessService.validateCanView(page, user);
    return this.htmlPageService.listVersions(page);
  }

  @HttpCode(HttpStatus.OK)
  @Post('version')
  @OAuthScope('read')
  async version(@Body() dto: HtmlPageVersionDto, @AuthUser() user: User) {
    const page = await this.findLivePage(dto.pageId);
    await this.pageAccessService.validateCanView(page, user);
    return this.htmlPageService.getVersion(page, dto.versionId);
  }

  @HttpCode(HttpStatus.OK)
  @Post('restore')
  @OAuthScope('write')
  async restore(@Body() dto: HtmlPageVersionDto, @AuthUser() user: User) {
    const page = await this.findLivePage(dto.pageId);
    await this.pageAccessService.validateCanEdit(page, user);
    await this.htmlPageLock.assertCanModify(page, user);
    await this.htmlPageService.restore(page, dto.versionId, user.id);
    return this.content(page, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('lock')
  @OAuthScope('write')
  async lock(@Body() dto: HtmlPageIdDto, @AuthUser() user: User) {
    return this.setLocked(dto.pageId, user, true);
  }

  @HttpCode(HttpStatus.OK)
  @Post('unlock')
  @OAuthScope('write')
  async unlock(@Body() dto: HtmlPageIdDto, @AuthUser() user: User) {
    return this.setLocked(dto.pageId, user, false);
  }

  private async setLocked(pageId: string, user: User, locked: boolean) {
    const page = await this.findLivePage(pageId);
    await this.pageAccessService.validateCanEdit(page, user);
    await this.htmlPageLock.setLocked(page, user, locked);
    return this.content(page, user);
  }

  // The stored HTML plus whether this user may lock/unlock, so the client can show the right actions.
  private async content(page: Page, user: User) {
    const row = await this.htmlPageService.getHtml(page);
    const canManageLock = await this.htmlPageLock.canManageLock(page, user);
    return { ...row, canManageLock };
  }

  private async findLivePage(pageId: string): Promise<Page> {
    const page = await this.pageRepo.findById(pageId);
    if (!page || page.deletedAt) throw new NotFoundException('Page not found');
    return page;
  }
}

async function readHtmlUpload(req: any) {
  let file = null;
  try {
    file = await req.file({
      limits: { fileSize: HTML_PAGE_MAX_BYTES, fields: 4, files: 1 },
    });
  } catch (err: any) {
    if (err?.statusCode === 413) throw tooLarge();
    throw err;
  }
  if (!file) throw new BadRequestException('Failed to upload file');

  const ext = path.extname(file.filename).toLowerCase();
  // Browsers send text/html; some clients (curl, scripts) send a generic type.
  const typeOk = ['text/html', 'application/octet-stream', ''].includes(
    (file.mimetype ?? '').toLowerCase(),
  );
  if (!HTML_EXTENSIONS.includes(ext) || !typeOk) {
    throw new BadRequestException('Only .html or .htm files are allowed');
  }

  let buffer: Buffer;
  try {
    buffer = await bufferMultipartFile(file);
  } catch (err: any) {
    if (err?.statusCode === 413) throw tooLarge();
    throw err;
  }

  const fields: Record<string, string> = {};
  for (const [key, field] of Object.entries<any>(file.fields ?? {})) {
    if (typeof field?.value === 'string') fields[key] = field.value;
  }

  return {
    raw: buffer.toString('utf8'),
    fileName: path.basename(file.filename, ext),
    fields,
  };
}

function tooLarge() {
  return new BadRequestException('File too large. Exceeds the 5 MB limit');
}
