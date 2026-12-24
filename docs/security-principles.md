# Security principles

**Draft for Jack to review** (25 Dec 2026). Each line says where it came from: the README or docs in this repo, or
Jack's own words in chat. Lines with no source are proposals. Change or delete anything that is wrong; these
become the rules Claude follows here once Jack confirms them.

- No API keys in code; the default map needs none (README).
- `.env` files and secrets stay out of git (`.gitignore`).
- This repository is public: never commit anything private, and check CARTO's terms before any commercial use (README).
- Player feedback in `STATS_KV` stores no names, emails or IPs (`functions/api/feedback.js`); adding anything personal needs Jack's decision first.
