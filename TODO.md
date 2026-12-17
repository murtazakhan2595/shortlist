# To do

What we are working on now. Every session reads this first and ticks items as they land. Details are in [docs/PLAN.md](docs/PLAN.md), sprint 9.

On the Jobs page, **Apply** means the owner already applied and **Skip** means never. The apply bot applies to the jobs not marked yet.

## Sprint 9: apply bot

- [x] Rules changed so an apply run the owner starts may submit forms and send email (PR #15)
- [x] `pnpm apply`, the `apply-run` skill, the launchd runner and the apply-runs migration (PR #16)
- [x] Go and Cancel on Home (PR #17)
- [x] Queue: unmarked jobs scoring 75+, newest first; the bot marks a job Apply once applied; a nightly draft already sent by hand is recorded, not sent again; hybrid and on-site jobs elsewhere are skipped (PR #18)
- [ ] Install the runner on the owner's Mac: `pnpm --dir frontend apply install-runner`
- [ ] First live run, watched: the owner presses Go, and the skill is fixed wherever it breaks (9.7)
- [ ] Hacker News filter: a post that says hybrid or office days in a city is kept as "remote, from where?" (seen: SalesJack, Toronto)
- [ ] LinkedIn search sessions: three of about 30 minutes a day that save matching jobs as source `linkedin`; Easy Apply at most 15 a day (9.8)
- [ ] Sources back: Himalayas and the company boards read again; Wellfound, RemoteOK and Jobicy added (9.10)
- [ ] Gmail reply tracking: read-only Gmail access (the owner reconnects Gmail once), replies matched to applications (thread for emails, company and domain for forms), statuses replied, interview or rejected, and the reply rate per channel on Home (9.9)

## Later

- [ ] The owner refreshes the profile and answer bank with the work done since October
