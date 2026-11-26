-- v0.3 asset library. A library asset = code implementation (`base`) + parameter
-- preset + metadata. Every review decision and edit is logged in asset_events
-- (training data for future fine-tuning).

create table if not exists assets (
  id                text primary key,
  name              text not null,
  description       text not null default '',
  category          text not null,
  subcategory       text not null default '',
  tags              text[] not null default '{}',
  base              text not null,
  params            jsonb not null default '{}',
  version           text not null default '1.0.0',
  parent_id         text references assets(id) on delete set null,
  source            text not null check (source in ('builtin', 'user', 'promoted', 'ai')),
  status            text not null check (status in ('review', 'approved', 'rejected')),
  rating            int check (rating between 1 and 10),
  review_notes      text not null default '',
  rejection_reason  text not null default '',
  thumbnail         boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists assets_status_idx on assets (status);
create index if not exists assets_category_idx on assets (category);

create table if not exists asset_events (
  id          bigserial primary key,
  asset_id    text not null references assets(id) on delete cascade,
  action      text not null,
  data        jsonb not null default '{}',
  created_at  timestamptz not null default now()
);
create index if not exists asset_events_asset_idx on asset_events (asset_id);
