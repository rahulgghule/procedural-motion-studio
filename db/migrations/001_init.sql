-- v0.1 base schema. Users/workspaces exist from day one so multi-user and
-- remote access (v1.1+) need no redesign. Locally there is one default owner.

create table if not exists users (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  created_at  timestamptz not null default now()
);

create table if not exists workspaces (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  owner_id    uuid not null references users(id),
  created_at  timestamptz not null default now()
);

create table if not exists projects (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id),
  name          text not null,
  data_path     text not null,            -- folder under studio-data/projects
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

insert into users (name)
select 'Owner' where not exists (select 1 from users);

insert into workspaces (name, owner_id)
select 'Main', (select id from users order by created_at limit 1)
where not exists (select 1 from workspaces);
