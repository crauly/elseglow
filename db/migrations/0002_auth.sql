-- Step B: challenge-response authentication (TD v0.3 §2, §4; TD v0.4 §1).
-- Grants are column-limited: app_runtime can create accounts only with a public key (never a
-- role), create sessions with at most 7 days of life, and can only set revoked_at / consumed_at,
-- never clear them.

-- Rejects an UPDATE that sets a timestamp column back to NULL once it was set.
create function app_private.forbid_clearing() returns trigger
language plpgsql
as $$
declare
  col text := TG_ARGV[0];
begin
  if to_jsonb(OLD) ->> col is not null and to_jsonb(NEW) ->> col is null then
    raise exception 'column % cannot be cleared once set', col using errcode = '23514';
  end if;
  return NEW;
end
$$;

create table app_private.auth_challenges (
  id uuid primary key default gen_random_uuid(),
  -- SHA-256 of the compressed public key the challenge was issued for.
  public_key_fingerprint bytea not null check (octet_length(public_key_fingerprint) = 32),
  -- SHA-256 of the 32-byte nonce; the nonce itself is returned to the client and never stored.
  nonce_hash bytea not null check (octet_length(nonce_hash) = 32),
  purpose text not null check (purpose in ('register', 'login')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  check (expires_at > created_at and expires_at <= created_at + interval '5 minutes')
);
create index auth_challenges_open_idx
  on app_private.auth_challenges (public_key_fingerprint, expires_at) where consumed_at is null;
create index auth_challenges_expires_idx on app_private.auth_challenges (expires_at);

create trigger auth_challenges_keep_consumed
  before update on app_private.auth_challenges
  for each row execute function app_private.forbid_clearing('consumed_at');

alter table app_private.sessions
  -- 168 hours, not '7 days': day intervals follow the session time zone and shift by an hour across DST.
  add constraint sessions_max_age check (expires_at <= created_at + interval '168 hours');

create trigger sessions_keep_revoked
  before update on app_private.sessions
  for each row execute function app_private.forbid_clearing('revoked_at');

-- Runtime operations of step B.
grant select on app_private.auth_challenges to app_runtime;
grant insert (public_key_fingerprint, nonce_hash, purpose, expires_at) on app_private.auth_challenges to app_runtime;
grant update (consumed_at) on app_private.auth_challenges to app_runtime;
grant delete on app_private.auth_challenges to app_runtime;

grant insert (public_key) on app_private.accounts to app_runtime;

grant insert (account_id, token_hash, expires_at) on app_private.sessions to app_runtime;
grant update (revoked_at) on app_private.sessions to app_runtime;
