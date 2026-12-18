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
  Checked 2026-12-18: RemoteOK lists about 100 jobs over five days, 61 of them US only; Jobicy has 33 open anywhere in seven days, 6 in software. Low yield, so LinkedIn volume comes first.
- [x] Replies: each run ends by reading the owner's Gmail in the browser (read-only) and recording replied or interview with `apply reply`; Reports shows the reply rate per source. No new Gmail permission needed (9.9)
- [x] No double contact: before each job the bot searches Gmail for earlier mail with the company and skips it if the owner was already in touch (run 2 emailed two companies the owner had talked to, one of which had declined)
- [x] CAPTCHA hand-off: the bot fills the form, stops before submitting, and lists it on Home as Needs you; the next run records it sent from the receipt in Gmail
- [x] Pay floor 350k PKR a month (1,250 USD), in rupees or dollars (owner, 2026-12-18)

## To discuss with the owner (18 Dec)

- [x] The bot's minimum score is 65 (was 75; owner, 18 Dec)
- [x] A `rejected` status: the bot records a company's no as rejected; Reports show replies, interviews and rejections per source (migration approved by the owner, 18 Dec)
- [x] Signed-in sites: the owner signs in to LinkedIn, Himalayas, Wellfound and Work at a Startup before runs; Himalayas is read at night again; the bot searches Wellfound and Work at a Startup like LinkedIn, 15 applications a day on LinkedIn and Wellfound, 5 a week on Work at a Startup (its own limit) (owner, 18 Dec)
- [x] "Keep going": while jobs wait, a run that ends starts the next one, up to 4 runs for one Go; only the first one searches for jobs
- [x] LinkedIn yields only 0-2 new jobs a run: searches look back a month with short, broad keywords
- [ ] The owner's follow-ups from the night's runs (replies, jobs to apply to by hand, answers to check, Gmail drafts to clean up) are in the git-ignored `private/owner-todo.md`

## Later

- [ ] The owner refreshes the profile and answer bank with the work done since October
