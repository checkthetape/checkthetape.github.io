# Check The Tape

An unofficial fan page for a high school team: standings, schedule, results, highlights and news in one link. Live at https://checkthetape.github.io.

- `index.html`, `css/`, `js/app.js`: the page.
- `js/data.js`: every database call. Reads use the public (publishable) key only.
- `tools/check-colors.mjs`: checks team colours against the contrast targets (`node tools/check-colors.mjs`).
- `config/team.json`: everything team-specific (name, colours, schools, coaches, schedule, MPA ids). Change this to follow a different team or season.
- `img/ice/`: rink-ice photos used under the team colour (header, highlight cards).
- `data/standings.json`: MPA Heal Point standings snapshot (to be refreshed by a scheduled job).
- `supabase/migrations/`: database tables and row-level security.
- `.github/workflows/nudge.yml`: twice a day, opens a GitHub issue with the count of waiting removal and scorekeeper requests (counts only). Set the repo variable `OWNER_LOGIN` to get it assigned to you.

Not run by any school or by the Maine Principals’ Association.
