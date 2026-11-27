-- v0.6 render queue: every export job is stored, so the Render tab keeps history and progress
-- across server restarts (jobs that were running when the server stopped are marked interrupted).
create table if not exists render_jobs (
  id            text primary key,
  project_id    text,
  label         text not null default '',
  request       jsonb not null,
  status        text not null check (status in ('queued', 'rendering', 'encoding', 'done', 'error', 'cancelled')),
  frame         int not null default 0,
  total_frames  int not null default 0,
  output_path   text,
  encoder_used  text,
  error         text,
  created_at    timestamptz not null default now(),
  started_at    timestamptz,
  finished_at   timestamptz
);
create index if not exists render_jobs_created_idx on render_jobs (created_at desc);
