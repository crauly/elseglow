-- Step F: display translations of published posts (START HERE v2.0, "多言語初期対象の確定・翻訳品質方針").
-- A translation is a cached rendering of one original version for one target language and engine.
-- It has no status of its own: the post's status decides whether it may be shown, and deleting
-- the post erases its translations (TD v0.6 C).
create table app_private.post_translations (
  post_id uuid not null references app_private.posts (id) on delete cascade,
  revision integer not null check (revision >= 1),
  target_language text not null check (target_language in ('ja', 'en')),
  engine text not null check (char_length(engine) between 1 and 100),
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now(),
  primary key (post_id, revision, target_language, engine)
);

-- Read and reuse, add once per key, erase on deletion. Never rewritten in place.
grant select, insert, delete on app_private.post_translations to app_runtime;
