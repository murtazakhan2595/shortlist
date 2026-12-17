# To do

What we are working on now. Every session reads this first and ticks items as they land. Details are in [docs/PLAN.md](docs/PLAN.md), sprint 9.

On the Jobs page, **Apply** means the owner already applied and **Skip** means never. The apply bot applies to the jobs not marked yet.

## Sprint 9: apply bot

- [x] Rules changed so an apply run the owner starts may submit forms and send email (PR #15)
- [x] `pnpm apply`, the `apply-run` skill, the launchd runner and the apply-runs migration (PR #16)
- [x] Go and Cancel on Home (PR #17)
- [x] Queue: unmarked jobs scoring 75+, newest first; the bot marks a job Apply once applied; a nightly draft already sent by hand is recorded, not sent again; hybrid and on-site jobs elsewhere are skipped (PR #18)
- [x] Install the runner on the owner's Mac: `pnpm --dir frontend apply install-runner`
- [x] First live runs, watched: fixed profile size, CV upload and time-zone mentions (9.7)
- [x] Hacker News filter: a first line naming hybrid, on-site or office days, and not remote, is dropped (seen: SalesJack, Toronto)
- [x] LinkedIn search: each run starts with a search session of about 30 minutes that saves jobs scoring 75+ as source `linkedin` (`apply save-job`); Easy Apply at most 15 a day (9.8)
- [ ] Watch the first runs with LinkedIn search: pace, what it saves, Easy Apply results
- [x] Jobs page: a LinkedIn tab shows the jobs the bot saved, each night from its start to the next night
- [x] Company boards (Greenhouse, Lever, Ashby) read again each night; the bot applies to them well
- [ ] Sources back: Himalayas (needs an account the owner makes), Wellfound, RemoteOK and Jobicy (9.10)
- [ ] Gmail reply tracking: read-only Gmail access (the owner reconnects Gmail once), replies matched to applications (thread for emails, company and domain for forms), statuses replied, interview or rejected, and the reply rate per channel on Home (9.9)

## Later

- [ ] The owner refreshes the profile and answer bank with the work done since October
