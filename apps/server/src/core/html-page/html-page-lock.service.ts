import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { Page, User } from '@docmost/db/types/entity.types';
import { UserRole } from '../../common/helpers/types/permission';
import SpaceAbilityFactory from '../casl/abilities/space-ability.factory';
import {
  SpaceCaslAction,
  SpaceCaslSubject,
} from '../casl/interfaces/space-ability.type';

/**
 * Locking for HTML pages. Provided by PageModule (not HtmlPageModule) so PageController can use it
 * without a module cycle. Callers run it after validateCanEdit, never inside it: validateCanEdit also
 * guards child-page creation and comments, which a lock must not block.
 */
@Injectable()
export class HtmlPageLockService {
  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly spaceAbility: SpaceAbilityFactory,
  ) {}

  /** The page creator, a workspace owner/admin or a space admin. */
  async canManageLock(page: Page, user: User): Promise<boolean> {
    if (page.creatorId === user.id) return true;
    if (user.role === UserRole.OWNER || user.role === UserRole.ADMIN) {
      return true;
    }
    const ability = await this.spaceAbility.createForUser(user, page.spaceId);
    return ability.can(SpaceCaslAction.Manage, SpaceCaslSubject.Settings);
  }

  /** Throws 403 when the page is a locked HTML page and the user may not manage its lock. */
  async assertCanModify(page: Page, user: User): Promise<void> {
    if (page.format !== 'html') return;
    const row = await this.db
      .selectFrom('pageHtml')
      .select('lockedById')
      .where('pageId', '=', page.id)
      .executeTakeFirst();
    if (!row?.lockedById) return;
    if (!(await this.canManageLock(page, user))) {
      throw new ForbiddenException('This page is locked');
    }
  }

  /** Trash and move-to-space take the whole subtree, so every locked HTML page in it must be one this user may change. */
  async assertCanChangeSubtree(page: Page, user: User): Promise<void> {
    const locked = await this.db
      .withRecursive('subtree', (db) =>
        db
          .selectFrom('pages')
          .select(['id', 'spaceId'])
          .where('id', '=', page.id)
          .unionAll((exp) =>
            exp
              .selectFrom('pages as p')
              .select(['p.id', 'p.spaceId'])
              .innerJoin('subtree as s', 'p.parentPageId', 's.id')
              .where('p.deletedAt', 'is', null)
              .whereRef('p.spaceId', '=', 's.spaceId'),
          ),
      )
      .selectFrom('subtree')
      .innerJoin('pageHtml', 'pageHtml.pageId', 'subtree.id')
      .innerJoin('pages', 'pages.id', 'subtree.id')
      .select(['pages.id', 'pages.creatorId', 'pages.spaceId', 'pages.format'])
      .where('pageHtml.lockedById', 'is not', null)
      .execute();

    for (const lockedPage of locked) {
      if (!(await this.canManageLock(lockedPage as Page, user))) {
        throw new ForbiddenException(
          lockedPage.id === page.id
            ? 'This page is locked'
            : 'A locked page inside this page blocks this change',
        );
      }
    }
  }

  /** pages/update: lock check, and HTML pages only change by uploading a file, never through editor content. */
  async assertCanUpdate(
    page: Page,
    user: User,
    dto: { content?: unknown },
  ): Promise<void> {
    if (page.format === 'html' && dto.content != null) {
      throw new BadRequestException(
        'HTML pages are changed by uploading a new file',
      );
    }
    await this.assertCanModify(page, user);
  }

  async setLocked(page: Page, user: User, locked: boolean): Promise<void> {
    if (page.format !== 'html') {
      throw new BadRequestException('Not an HTML page');
    }
    if (!(await this.canManageLock(page, user))) {
      throw new ForbiddenException(
        'Only the page author or an admin can lock this page',
      );
    }
    await this.db
      .updateTable('pageHtml')
      .set(
        locked
          ? { lockedById: user.id, lockedAt: new Date() }
          : { lockedById: null, lockedAt: null },
      )
      .where('pageId', '=', page.id)
      .execute();
  }
}
