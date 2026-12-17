-- An apply run: the owner presses Go (requested), the runner on the owner's Mac picks it up (running),
-- and the apply bot finishes it with a summary of what it did.
alter table public.runs drop constraint runs_kind_check;
alter table public.runs add constraint runs_kind_check check (kind in ('daily', 'capture', 'eval', 'apply'));

alter table public.runs drop constraint runs_status_check;
alter table public.runs add constraint runs_status_check check (status in ('requested', 'running', 'succeeded', 'failed'));

alter table public.runs add column summary text;

-- A second Go while one run waits or works would apply to the same jobs twice.
create unique index runs_one_open_apply on public.runs (kind) where kind = 'apply' and status in ('requested', 'running');

-- What the apply bot said about the owner beyond the stored profile, so the owner can prepare for an interview.
alter table public.applications add column claims text;
