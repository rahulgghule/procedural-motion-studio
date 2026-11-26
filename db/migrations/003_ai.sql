-- v0.4 model router: model registry, encrypted API keys, settings, and a log of every AI call.

create table if not exists ai_models (
  id          text primary key,
  name        text not null,
  provider    text not null,
  model_id    text not null,
  base_url    text not null default '',
  price_in    numeric not null default 0,
  price_out   numeric not null default 0,
  rpm         int,
  rpd         int,
  private     boolean not null default false,
  enabled     boolean not null default true,
  caps        jsonb not null default '{}',
  status      jsonb not null default '{"state":"unknown"}',
  bench       jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- API keys: AES-256-GCM ciphertext. The key file lives in studio-data/secrets (never in Git or the DB).
create table if not exists ai_secrets (
  model_id    text primary key references ai_models(id) on delete cascade,
  ciphertext  text not null,
  iv          text not null,
  tag         text not null,
  updated_at  timestamptz not null default now()
);

create table if not exists ai_settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now()
);

create table if not exists ai_usage (
  id             bigserial primary key,
  created_at     timestamptz not null default now(),
  project_id     text,
  scene_id       text,
  agent          text not null default 'master',
  task           text not null,
  provider       text not null,
  model_id       text not null,
  model          text not null,
  input_tokens   int not null default 0,
  output_tokens  int not null default 0,
  cached_tokens  int not null default 0,
  cost_usd       numeric not null default 0,
  -- false = subscription/free: cost_usd is the API-equivalent estimate, not money spent
  billed         boolean not null default true,
  latency_ms     int not null default 0,
  status         text not null check (status in ('ok', 'error', 'stopped')),
  error          text,
  retries        int not null default 0
);
create index if not exists ai_usage_created_idx on ai_usage (created_at);
create index if not exists ai_usage_model_idx on ai_usage (model_id, created_at);
