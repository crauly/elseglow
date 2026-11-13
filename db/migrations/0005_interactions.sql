-- Step E: thank-yous, reports and moderator decisions (TD v0.1 §1, TD v0.4 §2, TD v0.5 §1).

create table app_private.appreciations (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references app_private.posts (id) on delete cascade,
  sender_id uuid not null references app_private.accounts (id) on delete cascade,
  reaction_code text not null check (reaction_code in ('thanks', 'memorable', 'warm', 'reached')),
  created_at timestamptz not null default now()
);
create index appreciations_post_sender_idx on app_private.appreciations (post_id, sender_id);
create index appreciations_sender_idx on app_private.appreciations (sender_id);

create table app_private.reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references app_private.posts (id) on delete cascade,
  reporter_id uuid not null references app_private.accounts (id) on delete cascade,
  reason_code text not null check (reason_code in ('inappropriate', 'personal_info', 'advertising', 'off_purpose', 'other')),
  status text not null default 'pending' check (status in ('pending', 'resolved')),
  resolution text check (resolution in ('kept', 'unpublished', 'post_gone')),
  resolved_by uuid references app_private.accounts (id),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  check ((status = 'resolved') = (resolution is not null)),
  check ((status = 'resolved') = (resolved_at is not null)),
  check (resolution is null or resolution = 'post_gone' or resolved_by is not null)
);
-- One open report per reporter and post.
create unique index reports_one_open on app_private.reports (post_id, reporter_id) where status = 'pending';
create index reports_pending_idx on app_private.reports (created_at) where status = 'pending';
create index reports_reporter_idx on app_private.reports (reporter_id);
create index reports_resolved_by_idx on app_private.reports (resolved_by);
-- Moderator queue: held posts, oldest first.
create index posts_held_idx on app_private.posts (updated_at) where status = 'held';

-- A resolved report is final.
create function app_private.reports_guard() returns trigger
language plpgsql
as $$
begin
  if OLD.status = 'resolved' or NEW.post_id <> OLD.post_id or NEW.reporter_id <> OLD.reporter_id
     or NEW.reason_code <> OLD.reason_code or NEW.created_at <> OLD.created_at then
    raise exception 'reports change only from pending to resolved' using errcode = '23514';
  end if;
  return NEW;
end
$$;
create trigger reports_guard before update on app_private.reports
  for each row execute function app_private.reports_guard();

-- Rule versions: an admin adds a version; activation retires the previous one (TD v0.2 §1).
create function app_private.moderation_rules_guard() returns trigger
language plpgsql
as $$
begin
  if NEW.version <> OLD.version or NEW.policy <> OLD.policy or NEW.examples <> OLD.examples or NEW.created_at <> OLD.created_at then
    raise exception 'a rule version is never rewritten; add a new one' using errcode = '23514';
  end if;
  if OLD.status = 'retired' and NEW.status <> 'retired' then
    raise exception 'a retired rule version stays retired' using errcode = '23514';
  end if;
  return NEW;
end
$$;
create trigger moderation_rules_guard before update on app_private.moderation_rules
  for each row execute function app_private.moderation_rules_guard();

-- Runtime operations of step E. Admin authority is checked in the admin service (DB role per
-- request); the database records who decided.
grant select on app_private.appreciations to app_runtime;
grant insert (post_id, sender_id, reaction_code) on app_private.appreciations to app_runtime;
grant select on app_private.reports to app_runtime;
grant insert (post_id, reporter_id, reason_code) on app_private.reports to app_runtime;
grant update (status, resolution, resolved_by, resolved_at) on app_private.reports to app_runtime;
grant insert (decided_by) on app_private.post_reviews to app_runtime;
grant update (value, updated_at) on app_private.app_settings to app_runtime;
grant insert (version, status, policy, examples) on app_private.moderation_rules to app_runtime;
grant update (status) on app_private.moderation_rules to app_runtime;
