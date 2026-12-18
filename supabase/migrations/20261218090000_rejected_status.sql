-- A "no" from a company is told apart from other replies, so the reply rate shows what kind of answer came.
alter table public.applications drop constraint applications_status_check;
alter table public.applications add constraint applications_status_check
  check (status in ('preparing', 'ready', 'blocked', 'failed', 'sent', 'skipped', 'replied', 'interview', 'rejected'));
