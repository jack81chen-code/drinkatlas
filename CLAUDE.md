# DrinkAtlas

Model use, to save usage: use Sonnet to build, Haiku (the `researcher` subagent) for research, and switch to Opus only when stuck, asking the user first.

## How we work with Claude

Adopted 25 Dec 2026 from Boris Cherny's 12 Claude Code tips (his thread of 23 Dec 2026), at Jack's request.
Jack's own rules come first. Where a tip and Jack's rules disagree, Jack's rules win.

### Jack's rules (these win over everything below)

- **Models:** use Sonnet to build, Haiku for research, and Opus only when stuck, and only after asking Jack.
- **No push, merge or deploy without Jack's word** for that change. Work on a branch, commit, and report what changed.
- **Auto mode and automated review are for checking only.** A second model may review steps, run checks and
  suggest fixes, but it never pushes, merges, deploys or approves anything on Jack's behalf.

### Working rules

1. **Start from the goal and the quality bar.** Before building, write down in one or two lines what done looks
   like and how it will be checked. If a request gives only steps, work out the goal; ask Jack only when a wrong
   guess would change what gets built.
2. **Check your own work before calling it done.** In this repo that means: `npm run test:bank`, `npm run validate:data` and `npm run build`, plus a Playwright run of the changed screens in a phone-sized window (the Playwright plugin is enabled in `.claude/settings.json`).
   Say what you ran and what passed. If something can only be checked on Jack's phone, say so plainly.
3. **Principles live in this repo.** Read `docs/product-principles.md`, `docs/design-principles.md` and
   `docs/security-principles.md` before changing those areas. When Jack decides something new, add it there
   (as a branch commit, under the rules above).
   These files are drafts until Jack confirms them: treat each line as guidance, and check it against the code
   before relying on it. The targets below are proposals, not measured facts.
4. **Work against measurable targets where they help.** Proposed targets (not yet measured; Jack to confirm):
   - `npm run test:bank`, `npm run validate:data` and `npm run build` stay green on every commit.
   - First round playable within about 3 seconds on a phone-sized, throttled Playwright run.
   - Built JavaScript bundle size reported on every change that adds a dependency.
   When a change could affect one, measure before and after and report both numbers.
5. **Explain unfamiliar code before changing it.** For example the Daily Flight pick in `src/lib/flight.js` or the scoring curve in `src/lib/geo.js`. Offer a short diagram (Mermaid) or a plain
   walk-through. Add it to `docs/` only if Jack asks.
6. **Try the ambitious version.** When Jack asks for something that looks hard, attempt it. If it falls short,
   say what is missing instead of quietly building a smaller thing.
