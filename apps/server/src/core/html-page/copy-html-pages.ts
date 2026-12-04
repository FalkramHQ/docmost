import { KyselyTransaction } from '@docmost/db/types/kysely.types';

/**
 * Called from PageService.duplicatePage (duplicate and copy-to-space): gives each copied HTML page
 * its own page_html row and marks it format='html', so a copy is never an empty editor page.
 * Locks are not copied.
 */
export async function copyHtmlPages(
  trx: KyselyTransaction,
  newIdByOldId: Map<string, string>,
  userId: string,
): Promise<void> {
  if (newIdByOldId.size === 0) return;

  const sources = await trx
    .selectFrom('pageHtml')
    .innerJoin('pages', 'pages.id', 'pageHtml.pageId')
    .select([
      'pageHtml.pageId',
      'pageHtml.html',
      'pageHtml.sizeBytes',
      'pages.textContent',
    ])
    .where('pageHtml.pageId', 'in', [...newIdByOldId.keys()])
    .execute();
  if (sources.length === 0) return;

  await trx
    .insertInto('pageHtml')
    .values(
      sources.map((s) => ({
        pageId: newIdByOldId.get(s.pageId),
        html: s.html,
        sizeBytes: s.sizeBytes,
        updatedById: userId,
      })),
    )
    .execute();

  for (const s of sources) {
    await trx
      .updateTable('pages')
      .set({
        format: 'html',
        content: null,
        ydoc: null,
        textContent: s.textContent,
      })
      .where('id', '=', newIdByOldId.get(s.pageId))
      .execute();
  }
}
