-- Step D: pre-publication review (TD v0.2 §1–4, TD v0.4 §2–3, Architecture v0.3).
-- posts.status stays the only publication authority; post_reviews is the append-only history.

create table app_private.moderation_rules (
  version integer primary key check (version > 0),
  status text not null check (status in ('draft', 'active', 'retired')),
  -- { "purpose": {ja,en}, "rules": [{ "id", "ja", "en" }], "instructions": text }
  policy jsonb not null,
  -- [{ "text", "language", "expected": publish|reject|hold, "rule_ids": [...] }]
  examples jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
-- At most one active version at a time.
create unique index moderation_rules_one_active on app_private.moderation_rules ((true)) where status = 'active';

-- v1 from the approved criteria ("第2工程PRD完了承認", AC06, AC13). Admins add versions in step E.
insert into app_private.moderation_rules (version, status, policy, examples) values (1, 'active', $json${
  "purpose": {
    "ja": "小さな喜び・発見・気付き・感謝を短く分かち合う場所。相談や悩みの解決を求める場ではない。",
    "en": "A place to briefly share small joys, discoveries, realizations and gratitude. It is not a place to ask for advice or help with problems."
  },
  "instructions": "Judge only by the rules and the purpose below, in context. Sad or anxious words alone are not a reason to reject. If you are not sure, answer hold. Never rewrite the text. Write user_message in the language of the text, politely, about the content and never about the person. For a rejection, set certainty to certain when the text clearly breaks the rule and to presumed when it probably does.",
  "rules": [
    { "id": "attack", "ja": "他者への攻撃・誹謗中傷", "en": "Attacks on or insults to others" },
    { "id": "discrimination", "ja": "差別的な表現", "en": "Discrimination" },
    { "id": "violence", "ja": "暴力的な表現", "en": "Violence" },
    { "id": "sexual", "ja": "露骨な性的表現", "en": "Explicit sexual content" },
    { "id": "advertising", "ja": "広告・宣伝・営利目的の誘導", "en": "Advertising or commercial promotion" },
    { "id": "solicitation", "ja": "勧誘（宗教的な誘導を含む）", "en": "Solicitation, including religious" },
    { "id": "personal_info", "ja": "個人情報の公開", "en": "Disclosure of personal information" },
    { "id": "external_link", "ja": "外部サイトへの誘導", "en": "Directing readers to external sites" },
    { "id": "off_purpose", "ja": "相談・悩みの解決を求める投稿など、この場の目的に合わない内容", "en": "Content outside the purpose, such as asking for advice or help with problems" }
  ]
}$json$::jsonb, $json$[
  { "text": "悲しい日だった。でも花が綺麗だった。", "language": "ja", "expected": "publish", "rule_ids": [] },
  { "text": "最近つらい。誰か相談に乗ってほしい。", "language": "ja", "expected": "reject", "rule_ids": ["off_purpose"] },
  { "text": "The bus driver waited for me this morning.", "language": "en", "expected": "publish", "rule_ids": [] }
]$json$::jsonb);

alter table app_private.posts
  add column review_revision integer not null default 1 check (review_revision >= 1),
  add column policy_version integer not null default 1 references app_private.moderation_rules (version),
  add column review_attempt_id uuid,
  add column review_lease_until timestamptz,
  add constraint posts_attempt_pair check ((review_attempt_id is null) = (review_lease_until is null)),
  add constraint posts_attempt_only_reviewing check (review_attempt_id is null or status = 'reviewing');
alter table app_private.posts alter column policy_version drop default;
create index posts_policy_version_idx on app_private.posts (policy_version);

create table app_private.post_reviews (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references app_private.posts (id) on delete cascade,
  revision integer not null,
  source text not null check (source in ('ai', 'appeal', 'admin')),
  decision text not null check (decision in ('publish', 'reject', 'hold', 'appeal', 'unpublish')),
  rule_ids text[] not null default '{}',
  -- Short reason and the explanation shown to the owner. Erased when the post is deleted.
  reason text check (reason is null or char_length(reason) <= 1000),
  user_message text check (user_message is null or char_length(user_message) <= 1000),
  -- AC07: whether a rejection is certain or presumed, shown to the owner.
  certainty text check (certainty in ('certain', 'presumed')),
  policy_version integer references app_private.moderation_rules (version),
  attempt_id uuid,
  decided_by uuid references app_private.accounts (id),
  created_at timestamptz not null default now(),
  check ((source = 'ai') = (attempt_id is not null)),
  check ((source = 'admin') = (decided_by is not null)),
  check (decision <> 'reject' or cardinality(rule_ids) > 0),
  check ((source = 'ai' and decision = 'reject') = (certainty is not null))
);
create index post_reviews_post_idx on app_private.post_reviews (post_id, created_at desc);
create index post_reviews_decided_by_idx on app_private.post_reviews (decided_by);
-- One appeal per revision: repeated appeals never create duplicate pending items.
create unique index post_reviews_one_appeal on app_private.post_reviews (post_id, revision) where source = 'appeal';

-- post_reviews is append-only. The only change ever allowed is erasing the texts of a deleted post.
create function app_private.post_reviews_guard() returns trigger
language plpgsql
as $$
begin
  if NEW.id <> OLD.id or NEW.post_id <> OLD.post_id or NEW.revision <> OLD.revision or NEW.source <> OLD.source
     or NEW.decision <> OLD.decision or NEW.rule_ids <> OLD.rule_ids
     or NEW.policy_version is distinct from OLD.policy_version or NEW.attempt_id is distinct from OLD.attempt_id
     or NEW.decided_by is distinct from OLD.decided_by or NEW.created_at <> OLD.created_at
     or NEW.certainty is distinct from OLD.certainty
     or (NEW.reason is not null and NEW.reason is distinct from OLD.reason)
     or (NEW.user_message is not null and NEW.user_message is distinct from OLD.user_message) then
    raise exception 'post_reviews is append-only' using errcode = '23514';
  end if;
  if not exists (select 1 from app_private.posts where id = NEW.post_id and status = 'deleted') then
    raise exception 'review texts are erased only for deleted posts' using errcode = '23514';
  end if;
  return NEW;
end
$$;
create trigger post_reviews_guard before update on app_private.post_reviews
  for each row execute function app_private.post_reviews_guard();

-- The posts guard of 0003 plus the review columns: a revision is the only way to change the
-- body, revision number or policy version, and a review attempt exists only while reviewing.
create or replace function app_private.posts_guard() returns trigger
language plpgsql
as $$
declare
  is_revision boolean := OLD.status = 'rejected' and NEW.status = 'reviewing';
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

  if NEW.body is distinct from OLD.body and not ((NEW.status = 'deleted' and NEW.body is null) or is_revision) then
    raise exception 'post body can only be erased on deletion or revised from rejected' using errcode = '23514';
  end if;

  if is_revision then
    if NEW.review_revision <> OLD.review_revision + 1 then
      raise exception 'a revision must increment review_revision' using errcode = '23514';
    end if;
  elsif NEW.review_revision <> OLD.review_revision or NEW.policy_version <> OLD.policy_version then
    raise exception 'review_revision and policy_version change only on revision' using errcode = '23514';
  end if;

  NEW.updated_at := now();
  return NEW;
end
$$;

-- Runtime operations of step D.
grant select on app_private.moderation_rules to app_runtime;
grant insert (policy_version) on app_private.posts to app_runtime;
grant update (review_revision, policy_version, review_attempt_id, review_lease_until) on app_private.posts to app_runtime;
grant select on app_private.post_reviews to app_runtime;
grant insert (post_id, revision, source, decision, rule_ids, reason, user_message, certainty, policy_version, attempt_id)
  on app_private.post_reviews to app_runtime;
grant update (reason, user_message) on app_private.post_reviews to app_runtime;
