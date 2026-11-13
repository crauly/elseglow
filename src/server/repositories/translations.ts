import "server-only";
import type { ISql, Sql } from "postgres";
import type { Language } from "@/shared/posts/api";

export type TranslatableOriginal = { body: string; language: Language; revision: number };

/** The original of a published post, or nothing: only published posts are ever translated. */
export async function publishedOriginal(sql: ISql, postId: string): Promise<TranslatableOriginal | undefined> {
  const [row] = await sql<[TranslatableOriginal?]>`
    select body, language, review_revision as revision from app_private.posts
    where id = ${postId} and status = 'published'
  `;
  return row;
}

export type TranslationKey = { postId: string; revision: number; target: Language; engine: string };

/** A stored translation, served only while the post is still published at that revision. */
export async function cachedTranslation(sql: ISql, key: TranslationKey): Promise<string | undefined> {
  const [row] = await sql<[{ body: string }?]>`
    select t.body from app_private.post_translations t
    join app_private.posts p on p.id = t.post_id
    where t.post_id = ${key.postId} and t.revision = ${key.revision} and t.target_language = ${key.target}
      and t.engine = ${key.engine} and p.status = 'published' and p.review_revision = ${key.revision}
  `;
  return row?.body;
}

/**
 * Stores a translation if the post is still published at that revision. The share lock on the
 * post makes a concurrent deletion wait until this commits, so the deletion then erases this row
 * too and no copy of a deleted text can remain (TD v0.6 C).
 */
export async function storeTranslation(sql: Sql, key: TranslationKey, body: string): Promise<void> {
  await sql.begin(async (tx) => {
    const [post] = await tx`
      select id from app_private.posts
      where id = ${key.postId} and status = 'published' and review_revision = ${key.revision}
      for share
    `;
    if (!post) return;
    await tx`
      insert into app_private.post_translations (post_id, revision, target_language, engine, body)
      values (${key.postId}, ${key.revision}, ${key.target}, ${key.engine}, ${body})
      on conflict do nothing
    `;
  });
}
