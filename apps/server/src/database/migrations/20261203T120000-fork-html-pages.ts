import { type Kysely, sql } from 'kysely';

// Fork-only migration: HTML document pages. Additive only, so upstream merges stay clean.
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('pages')
    .addColumn('format', 'text', (col) =>
      col
        .notNull()
        .defaultTo('doc')
        .check(sql`format IN ('doc', 'html')`),
    )
    .execute();

  await db.schema
    .createTable('page_html')
    .addColumn('page_id', 'uuid', (col) =>
      col.primaryKey().references('pages.id').onDelete('cascade'),
    )
    .addColumn('html', 'text', (col) => col.notNull())
    .addColumn('size_bytes', 'integer', (col) => col.notNull())
    .addColumn('locked_by_id', 'uuid', (col) =>
      col.references('users.id').onDelete('set null'),
    )
    .addColumn('locked_at', 'timestamptz')
    .addColumn('updated_by_id', 'uuid', (col) =>
      col.references('users.id').onDelete('set null'),
    )
    .addColumn('created_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn('updated_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .execute();

  await db.schema
    .createTable('page_html_versions')
    .addColumn('id', 'uuid', (col) =>
      col.primaryKey().defaultTo(sql`gen_uuid_v7()`),
    )
    .addColumn('page_id', 'uuid', (col) =>
      col.notNull().references('pages.id').onDelete('cascade'),
    )
    .addColumn('html', 'text', (col) => col.notNull())
    .addColumn('created_by_id', 'uuid', (col) =>
      col.references('users.id').onDelete('set null'),
    )
    .addColumn('created_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .execute();

  await db.schema
    .createIndex('page_html_versions_page_id_created_at_idx')
    .on('page_html_versions')
    .columns(['page_id', 'created_at desc'])
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('page_html_versions').ifExists().execute();
  await db.schema.dropTable('page_html').ifExists().execute();
  await db.schema.alterTable('pages').dropColumn('format').execute();
}
