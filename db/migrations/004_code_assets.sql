-- v0.5 code assets (made by the Creative agent): the implementation code, its definition
-- (name, category, space, params schema), a perceptual hash of the thumbnail, and the
-- similarity check result (closest library assets, shown side by side in Asset Review).
alter table assets add column if not exists code text;
alter table assets add column if not exists def jsonb;
alter table assets add column if not exists phash text;
alter table assets add column if not exists similar_assets jsonb not null default '[]';
