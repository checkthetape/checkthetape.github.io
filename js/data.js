// Every call to the database lives in this file.
// To move to another database later, rewrite this file and keep the same exports.
//
// Reads use Supabase's REST API with the publishable (public) key, which can
// only read what row-level security allows. No private key is ever used here.

const TIMEOUT_MS = 6000;

export async function loadConfig() {
  const res = await fetch('config/team.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error('Could not load config/team.json');
  return res.json();
}

export async function loadStandings() {
  try {
    const res = await fetch('data/standings.json', { cache: 'no-cache' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function rest(cfg, path) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${cfg.supabase.url}/rest/v1/${path}`, {
      headers: { apikey: cfg.supabase.publishable_key, Accept: 'application/json' },
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`Supabase ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

const eq = (v) => `eq.${encodeURIComponent(v)}`;

// Returns { games, news, highlights }, or null if the database can't be reached
// (for example while a free project is paused). The page then falls back to
// the schedule in config/team.json.
export async function loadSeasonData(cfg) {
  const scope = `season=${eq(cfg.season)}&team_key=${eq(cfg.team_key)}`;
  try {
    const [games, news, highlights] = await Promise.all([
      rest(cfg, `games?select=id,starts_at,opponent,home_away,rink_name,rink_address,game_type,` +
        `results(version,team_score,opponent_score,outcome,goalie,saves,note,source,source_url,entered_at,` +
        `goals(period,scorer,assist_1,assist_2,sort_order))&${scope}&order=starts_at`),
      rest(cfg, `news?select=headline,outlet,published_on,url&${scope}&order=published_on.desc.nullslast`),
      rest(cfg, `highlights?select=headline,line,happened_on,game_id&${scope}&order=happened_on.desc.nullslast`),
    ]);
    return { games, news, highlights };
  } catch (err) {
    console.warn('Database unavailable, showing schedule only.', err);
    return null;
  }
}

// Sends a removal request. Anyone can send one; row-level security means
// only the owner can ever read it back, so we ask for no row in return.
export async function sendRemovalRequest(cfg, req) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${cfg.supabase.url}/rest/v1/removal_requests`, {
      method: 'POST',
      headers: {
        apikey: cfg.supabase.publishable_key,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(req),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`Supabase ${res.status}`);
  } finally {
    clearTimeout(timer);
  }
}
