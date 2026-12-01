# Kiroween submission checklist (due 4 Dec 2:00 pm PT = 5 Dec 3:30 am IST)

From the organisers' "stand out from the graveyard" update and the rules.

## What judges said they want
- A real problem, and "I wouldn't have imagined building this before Kiro."
- "Scare me, then make it easy": mischief in the interface, a ghost that guides, errors that make you laugh, and you
  still know what to tap next. (See `.kiro/steering/voice-and-mischief.md`.)
- Things that outlive the hackathon: open source, useful to a specific community.

## Kiro must be impossible to miss
- [ ] Description names the Kiro features used: specs, steering (4 docs, one fileMatch), hooks (3), property-based tests,
      Kiro CLI headless runs. Mention the spec review loop (first draft → review → revision, in git history).
- [ ] "Built With" includes Kiro.
- [ ] Video shows a spec, a hook and a steering doc on screen.
- [ ] `/.kiro` at repo root, not in `.gitignore`.

## Repo
- [ ] Public on GitHub, open-source license visible in About.
- [ ] No keys in code: Firebase config only in `.env.local` (git-ignored); `.env.example` committed. Scan history before
      making it public.
- [ ] README: what it is in one line, live link, how to run (`npm i && npm run dev`, docker compose), how Kiro was used.

## Video (< 3 min, public on YouTube)
- [ ] Short script written first.
- [ ] Working app in the first 10–15 seconds.
- [ ] No sign-up or setup, no loading, no live typing; jump cuts.
- [ ] One strong example per tool (a real humming charger, a real drip, a real flickering bulb).
- [ ] On-screen text for points; no music or trademarks we don't have rights to.

## 30-second test
- [ ] A stranger reading the project page knows what it does, who it's for and why it matters in 30 seconds.
