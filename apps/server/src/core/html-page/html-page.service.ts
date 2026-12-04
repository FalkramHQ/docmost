import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { executeTx } from '@docmost/db/utils';
import { Page } from '@docmost/db/types/entity.types';
import { PageService } from '../page/services/page.service';
import { extractText, extractTitle, sanitizeHtml } from './sanitize/html-sanitizer';

export const HTML_PAGE_MAX_BYTES = 5 * 1024 * 1024;

@Injectable()
export class HtmlPageService {
  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly pageService: PageService,
  ) {}

  async create(opts: {
    raw: string;
    fileName: string;
    spaceId: string;
    parentPageId?: string;
    userId: string;
    workspaceId: string;
  }): Promise<Page> {
    const html = sanitizeHtml(opts.raw);
    const title = extractTitle(opts.raw) ?? opts.fileName;

    return executeTx(this.db, async (trx) => {
      // Reuse upstream creation (position, parent checks, watchers), then mark the page as HTML.
      const page = await this.pageService.create(
        opts.userId,
        opts.workspaceId,
        { title, spaceId: opts.spaceId, parentPageId: opts.parentPageId },
        trx,
      );

      const updated = await trx
        .updateTable('pages')
        .set({ format: 'html', textContent: extractText(html) })
        .where('id', '=', page.id)
        .returningAll()
        .executeTakeFirstOrThrow();

      await trx
        .insertInto('pageHtml')
        .values({
          pageId: page.id,
          html,
          sizeBytes: Buffer.byteLength(html),
          updatedById: opts.userId,
        })
        .execute();

      return updated;
    });
  }

  async replace(page: Page, raw: string, userId: string): Promise<void> {
    assertHtmlPage(page);
    await this.writeHtml(page.id, sanitizeHtml(raw), userId);
  }

  async restore(page: Page, versionId: string, userId: string): Promise<void> {
    assertHtmlPage(page);
    const version = await this.db
      .selectFrom('pageHtmlVersions')
      .select('html')
      .where('id', '=', versionId)
      .where('pageId', '=', page.id)
      .executeTakeFirst();
    if (!version) throw new NotFoundException('Version not found');
    // Re-sanitize so versions stored before a sanitizer fix can't bring old gaps back.
    await this.writeHtml(page.id, sanitizeHtml(version.html), userId);
  }

  async getHtml(page: Page) {
    assertHtmlPage(page);
    const row = await this.db
      .selectFrom('pageHtml')
      .select(['html', 'updatedAt', 'updatedById', 'lockedById', 'lockedAt'])
      .where('pageId', '=', page.id)
      .executeTakeFirst();
    if (!row) throw new NotFoundException('HTML content not found');
    return row;
  }

  async listVersions(page: Page) {
    assertHtmlPage(page);
    return this.db
      .selectFrom('pageHtmlVersions')
      .leftJoin('users', 'users.id', 'pageHtmlVersions.createdById')
      .select([
        'pageHtmlVersions.id',
        'pageHtmlVersions.createdAt',
        'pageHtmlVersions.createdById',
        'users.name as createdByName',
        'users.avatarUrl as createdByAvatarUrl',
      ])
      .where('pageHtmlVersions.pageId', '=', page.id)
      .orderBy('pageHtmlVersions.createdAt', 'desc')
      .execute();
  }

  async getVersion(page: Page, versionId: string) {
    assertHtmlPage(page);
    const version = await this.db
      .selectFrom('pageHtmlVersions')
      .select(['id', 'html', 'createdAt'])
      .where('id', '=', versionId)
      .where('pageId', '=', page.id)
      .executeTakeFirst();
    if (!version) throw new NotFoundException('Version not found');
    return version;
  }

  // Snapshots the current HTML into versions before overwriting, so a replace or restore never loses content.
  private async writeHtml(pageId: string, html: string, userId: string) {
    await executeTx(this.db, async (trx) => {
      const current = await trx
        .selectFrom('pageHtml')
        .select(['html', 'updatedById', 'updatedAt'])
        .where('pageId', '=', pageId)
        .forUpdate()
        .executeTakeFirst();
      if (!current) throw new NotFoundException('HTML content not found');

      // A version keeps the author and time of the content it holds, not of the replacement.
      await trx
        .insertInto('pageHtmlVersions')
        .values({
          pageId,
          html: current.html,
          createdById: current.updatedById,
          createdAt: current.updatedAt,
        })
        .execute();

      await trx
        .updateTable('pageHtml')
        .set({
          html,
          sizeBytes: Buffer.byteLength(html),
          updatedById: userId,
          updatedAt: new Date(),
        })
        .where('pageId', '=', pageId)
        .execute();

      await trx
        .updateTable('pages')
        .set({
          textContent: extractText(html),
          lastUpdatedById: userId,
          updatedAt: new Date(),
        })
        .where('id', '=', pageId)
        .execute();
    });
  }
}

function assertHtmlPage(page: Page) {
  if (page.format !== 'html') {
    throw new BadRequestException('Not an HTML page');
  }
}
