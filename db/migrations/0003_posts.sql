-- Step C: posts, the public random feed and owner history (TD v0.1 §1–2, Architecture v0.2,
-- TD v0.6 C). posts.status is the only publication authority.

create table app_private.posts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references app_private.accounts (id) on delete cascade,
  -- Original text in the author's language. NULL only after the owner deleted the post.
  body text check (body is null or char_length(body) between 1 and 1000),
  language text not null check (language in ('ja', 'en')),
  -- Must match kiroween_kiro_handoff_v1/asset-manifest.json (checked by a unit test).
  background_id text not null check (
    background_id in ('bg-sakura', 'bg-morning', 'bg-sunlight', 'bg-fresh-green', 'bg-blue-sky', 'bg-evening')
  ),
  status text not null default 'reviewing' check (
    status in ('reviewing', 'published', 'rejected', 'held', 'unpublished', 'deleted')
  ),
  request_key uuid not null,
  -- Random position for bounded random selection of published posts.
  random_key double precision not null default random(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, request_key),
  check ((status = 'deleted') = (body is null))
);

create index posts_published_random_idx on app_private.posts (random_key) where status = 'published';
create index posts_owner_history_idx on app_private.posts (owner_id, created_at desc, id desc) where status <> 'deleted';

-- Defense in depth for the state machine in .kiro/steering/architecture.md: whatever the caller,
-- only these transitions are possible, a deleted post is final, and a body changes only when it
-- is erased on deletion or when a rejected draft is revised for a new review.
create function app_private.posts_guard() returns trigger
language plpgsql
as $$
begin
  if NEW.id <> OLD.id or NEW.owner_id <> OLD.owner_id or NEW.request_key <> OLD.request_key
     or NEW.created_at <> OLD.created_at or NEW.random_key <> OLD.random_key then
    raise exception 'immutable post column changed' using errcode = '23514';
  end if;

  if NEW.status <> OLD.status and not (
    (OLD.status = 'reviewing' and NEW.status in ('published', 'rejected', 'held', 'deleted')) or
    (OLD.status = 'rejected' and NEW.status in ('reviewing', 'held', 'deleted')) or
    (OLD.status = 'held' and NEW.status in ('published', 'rejected', 'deleted')) or
    (OLD.status = 'published' and NEW.status in ('unpublished', 'deleted')) or
    (OLD.status = 'unpublished' and NEW.status = 'deleted')
  ) then
    raise exception 'post status % -> % is not allowed', OLD.status, NEW.status using errcode = '23514';
  end if;

  if NEW.body is distinct from OLD.body and not (
    (NEW.status = 'deleted' and NEW.body is null) or
    (OLD.status = 'rejected' and NEW.status = 'reviewing')
  ) then
    raise exception 'post body can only be erased on deletion or revised from rejected' using errcode = '23514';
  end if;

  NEW.updated_at := now();
  return NEW;
end
$$;

create trigger posts_guard before update on app_private.posts
  for each row execute function app_private.posts_guard();

-- Runtime operations of step C.
grant select on app_private.posts to app_runtime;
grant insert (owner_id, body, language, background_id, request_key) on app_private.posts to app_runtime;
grant update (status, body) on app_private.posts to app_runtime;
grant select on app_private.app_settings to app_runtime;
