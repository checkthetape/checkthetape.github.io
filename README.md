# Check The Tape

An unofficial fan page for a high school team: standings, schedule, results, highlights and news in one link. Live at https://checkthetape.github.io.

- `index.html`, `css/`, `js/app.js`: the page.
- `js/data.js`: every database call. Reads use the public (publishable) key only.
- `js/highlights.js`: makes highlight cards from official results (rules and thresholds in `config/team.json` → `highlights`).
- `tools/check-colors.mjs`: checks team colours against the contrast targets (`node tools/check-colors.mjs`).
- `config/team.json`: everything team-specific (name, colours, schools, coaches, schedule, MPA ids). Change this to follow a different team or season.
- `img/ice/`: rink-ice images with the team colour baked in (header, highlight cards, page ground). Rebuild with `python3 tools/tint-ice.py <folder of plain photos>`; plain photos never go in the repo.
- `data/standings.json`: MPA Heal Point standings snapshot (to be refreshed by a scheduled job).
- `supabase/migrations/`: database tables and row-level security.
- `.github/workflows/nudge.yml`: twice a day, opens a GitHub issue with the count of waiting removal and scorekeeper requests (counts only). Set the repo variable `OWNER_LOGIN` to get it assigned to you.

When you change CSS or JS, bump the `?v=` value in `index.html` and the imports at the top of `js/app.js`, or phones keep the old files for a while.

Not run by any school or by the Maine Principals’ Association.
