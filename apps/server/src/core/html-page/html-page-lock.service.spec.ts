import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { HtmlPageLockService } from './html-page-lock.service';

const CREATOR = 'creator';
const page = { id: 'p1', spaceId: 's1', creatorId: CREATOR, format: 'html' } as any;
const user = (id: string, role = 'member') => ({ id, role }) as any;

function makeService(opts: { lockedById: string | null; spaceAdmin?: boolean }) {
  const chain: any = {
    select: () => chain,
    where: () => chain,
    executeTakeFirst: jest.fn(async () => ({ lockedById: opts.lockedById })),
  };
  const db = { selectFrom: jest.fn(() => chain) } as any;
  const spaceAbility = {
    createForUser: jest.fn(async () => ({ can: () => !!opts.spaceAdmin })),
  } as any;
  return { service: new HtmlPageLockService(db, spaceAbility), db };
}

describe('HtmlPageLockService', () => {
  it('lets the creator, workspace admins/owners and space admins manage the lock', async () => {
    const { service } = makeService({ lockedById: null });
    expect(await service.canManageLock(page, user(CREATOR))).toBe(true);
    expect(await service.canManageLock(page, user('x', 'admin'))).toBe(true);
    expect(await service.canManageLock(page, user('x', 'owner'))).toBe(true);
    expect(await service.canManageLock(page, user('x'))).toBe(false);

    const spaceAdmin = makeService({ lockedById: null, spaceAdmin: true });
    expect(await spaceAdmin.service.canManageLock(page, user('x'))).toBe(true);
  });

  it('blocks other editors on a locked page only', async () => {
    const locked = makeService({ lockedById: CREATOR }).service;
    await expect(locked.assertCanModify(page, user('x'))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(locked.assertCanModify(page, user(CREATOR))).resolves.toBeUndefined();

    const unlocked = makeService({ lockedById: null }).service;
    await expect(unlocked.assertCanModify(page, user('x'))).resolves.toBeUndefined();
  });

  it('does not touch the database for normal pages', async () => {
    const { service, db } = makeService({ lockedById: CREATOR });
    await service.assertCanModify({ ...page, format: 'doc' }, user('x'));
    expect(db.selectFrom).not.toHaveBeenCalled();
  });

  it('refuses editor content on HTML pages, even from the creator', async () => {
    const { service } = makeService({ lockedById: null });
    await expect(
      service.assertCanUpdate(page, user(CREATOR), { content: { type: 'doc' } }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.assertCanUpdate(page, user(CREATOR), { content: undefined }),
    ).resolves.toBeUndefined();
    await expect(
      service.assertCanUpdate({ ...page, format: 'doc' }, user('x'), { content: {} }),
    ).resolves.toBeUndefined();
  });

  it('refuses lock changes from other editors', async () => {
    const { service } = makeService({ lockedById: null });
    await expect(service.setLocked(page, user('x'), true)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
