-- Persist the settings editor's scheduled breaks / prayer times.
-- Each element: { id, name, start ("HH:MM"), end ("HH:MM"), category in (prayer|lunch|focus|other) }.
alter table if exists public.locations
  add column if not exists scheduled_breaks jsonb not null default '[]'::jsonb;
