// Check The Tape — renders the page from config/team.json, data/standings.json
// and (when reachable) the database. Nothing team-specific is hard-coded here.
import { loadConfig, loadStandings, loadSeasonData } from './data.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mapsUrl = (addr) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(addr)}`;
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '#');

const WIN = new Set(['W', 'OTW', 'SOW']);
const LOSS = new Set(['L', 'OTL', 'SOL']);
const OUTCOME_LABEL = { W: 'W', L: 'L', T: 'T', OTW: 'W (OT)', OTL: 'L (OT)', SOW: 'W (SO)', SOL: 'L (SO)' };

function makeFormatters(tz) {
  const f = (opts) => new Intl.DateTimeFormat('en-US', { timeZone: tz, ...opts });
  const day = f({ month: 'short', day: 'numeric' });
  const wd = f({ weekday: 'short' });
  const time = f({ hour: 'numeric', minute: '2-digit' });
  const ymd = f({ year: 'numeric', month: '2-digit', day: '2-digit' });
  const key = (d) => ymd.format(d); // e.g. 12/05/2026, used to compare calendar days in the team's time zone
  return { day: (d) => day.format(d), wd: (d) => wd.format(d), time: (d) => time.format(d), key };
}

// A plain date like 2027-02-03 (no time) — shown as written, no time-zone shift.
const plainDate = (s, opts) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('en-US', { timeZone: 'UTC', ...opts });
};

function pickResult(results) {
  if (!results || !results.length) return null;
  const official = results.find((r) => r.version === 'official');
  const fan = results.find((r) => r.version === 'fan');
  const shown = official || fan;
  // Scorers: the official list wins when it has names; otherwise the fan list shows.
  const goals = (official?.goals?.length ? official.goals : fan?.goals) || [];
  return { ...shown, goals: [...goals].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)), isFan: !official };
}

function render(cfg, standings, db) {
  const fmt = makeFormatters(cfg.timezone || 'America/New_York');
  const now = new Date();
  const todayKey = fmt.key(now);

  // Colours from settings
  const root = document.documentElement.style;
  if (cfg.colors?.primary) root.setProperty('--blue', cfg.colors.primary);
  if (cfg.colors?.deep) root.setProperty('--deep', cfg.colors.deep);
  if (cfg.colors?.accent) root.setProperty('--cyan', cfg.colors.accent);

  document.title = `${cfg.display_name} · Check The Tape`;
  $('team-name').textContent = cfg.display_name;
  $('tagline').textContent = cfg.tagline || '';
  const list = (a) => a.join(', ').replace(/, ([^,]*)$/, ' and $1');
  const coaches = cfg.head_coach
    ? ` Head coach ${cfg.head_coach}${cfg.coaches?.length ? `, with assistant coaches ${list(cfg.coaches)}` : ''}.`
    : (cfg.coaches?.length ? ` Coaches: ${list(cfg.coaches)}.` : '');
  $('coop').textContent = cfg.coop_schools?.length
    ? `The co-op team brings together players from ${cfg.coop_schools.join(', ').replace(/, ([^,]*)$/, ' and $1')}.${coaches}`
    : coaches.trim();

  // Standings
  const rows = standings?.rows || [];
  const us = rows.find((r) => r.team === cfg.mpa?.team_name);
  const maxTi = Math.max(...rows.map((r) => r.ti), 0) || 1;
  $('tbl').innerHTML = rows.length
    ? rows.map((r) => `<tr class="${r === us ? 'us' : ''}"><td>${esc(r.rank)}</td><td>${esc(r.team)}<div class="bar"><i style="width:${Math.max((r.ti / maxTi) * 100, 1.5)}%"></i></div></td><td class="r">${esc(r.record)}</td><td class="r">${Number(r.ti).toFixed(2)}</td></tr>`).join('')
    : `<tr><td colspan="4" class="empty">Standings aren't available right now.</td></tr>`;
  const region = cfg.mpa?.region || standings?.region || '';
  $('standings-lede').textContent = `Heal Point standings, ${region} region, as posted by the Maine Principals’ Association. Playoff seeding goes by tournament index (TI).`;
  const asOf = standings?.fetched_at ? new Date(standings.fetched_at).toLocaleDateString('en-US', { timeZone: cfg.timezone, month: 'short', day: 'numeric', year: 'numeric' }) : null;
  $('standings-note').innerHTML = `${asOf ? `MPA standings as of ${esc(asOf)}. ` : ''}Early-season numbers jump around a lot after just a few games. <a href="${esc(safeUrl(cfg.mpa?.standings_url))}" target="_blank" rel="noopener">See the official standings</a>.`;
  $('rank-label').textContent = `Heal rank, ${region}`;
  $('rank').innerHTML = us ? `${esc(us.rank)}<small>/${rows.length}</small>` : '–';
  $('ti').textContent = us ? Number(us.ti).toFixed(2) : '–';

  // Games: from the database when reachable, else from settings
  const games = (db?.games?.length ? db.games : cfg.schedule).map((g) => ({
    ...g,
    start: new Date(g.starts_at),
    result: pickResult(g.results),
  }));
  $('offline').hidden = !!db;

  const home = cfg.home_rink;
  $('schedule-lede').innerHTML = `Varsity games with times and rinks from the team calendar. Home games are at ${esc(home?.name)}, ${home?.address ? `<a href="${esc(mapsUrl(home.address))}" target="_blank" rel="noopener">${esc(home.address)}</a>` : ''}. Times can change, so check before you drive.`;

  $('games').innerHTML = games.map((g) => {
    const isHome = g.home_away === 'home';
    const isToday = fmt.key(g.start) === todayKey;
    const started = g.start <= now;
    const r = g.result;
    let right;
    if (r && r.outcome) {
      const score = r.team_score != null && r.opponent_score != null ? ` ${r.team_score}-${r.opponent_score}` : '';
      right = `<span class="res ${esc(r.outcome)}">${esc(OUTCOME_LABEL[r.outcome] || r.outcome)}${esc(score)}${r.isFan ? '<small>Fan report</small>' : ''}</span>`;
    } else if (started) {
      right = `<span class="tag">${db ? 'Score coming' : 'Score unavailable'}</span>`;
    } else {
      right = `<span class="tag">${isToday ? 'Today' : esc(fmt.time(g.start))}</span>`;
    }
    const rink = g.rink_name || 'Rink not listed';
    const address = g.rink_address;
    const rinkHtml = address
      ? `<a href="${esc(mapsUrl(address))}" target="_blank" rel="noopener">${esc(rink)}</a>`
      : esc(rink);
    // Upcoming games get a big tap-and-go directions button.
    const goBtn = address && !r?.outcome && (!started || isToday)
      ? `<a class="go" href="${esc(mapsUrl(address))}" target="_blank" rel="noopener" aria-label="Directions to ${esc(rink)}">Directions</a>`
      : '';
    const extra = [];
    if (r?.goals?.length) {
      extra.push(`Goals: ${r.goals.map((x) => {
        const assists = [x.assist_1, x.assist_2].filter(Boolean).map(esc);
        return esc(x.scorer) + (assists.length ? ` (${assists.join(', ')})` : '');
      }).join(', ')}`);
    }
    if (r?.goalie) extra.push(`Goalie: ${esc(r.goalie)}${r.saves != null ? `, ${esc(r.saves)} saves` : ''}`);
    if (r?.note) extra.push(esc(r.note));
    return `<li class="${isToday && !r ? 'today' : ''}"><span class="d"><span class="wd">${esc(fmt.wd(g.start))}</span>${esc(fmt.day(g.start))}</span><span><span class="ha">${isHome ? 'HOME' : 'AWAY'}</span>${isHome ? 'vs' : 'at'} ${esc(g.opponent)}<span class="sub">${esc(fmt.time(g.start))} · ${rinkHtml}${extra.length ? ' · ' + extra.join(' · ') : ''}</span>${goBtn}</span>${right}</li>`;
  }).join('');

  $('post').innerHTML = (cfg.playoffs || []).map((p) => `<li><span class="d"><span class="wd">${esc(plainDate(p.date, { weekday: 'short' }))}</span>${esc(plainDate(p.date, { month: 'short', day: 'numeric' }))}</span><span>${esc(p.round)}<span class="sub">${esc(p.detail)}</span>${p.rink_address ? `<a class="go" href="${esc(mapsUrl(p.rink_address))}" target="_blank" rel="noopener">Directions</a>` : ''}</span><span class="tag">If qualified</span></li>`).join('');

  // Record: from results when the database is reachable, else from standings
  if (db) {
    let w = 0, l = 0, t = 0;
    for (const g of games) {
      const o = g.result?.outcome;
      if (WIN.has(o)) w++; else if (LOSS.has(o)) l++; else if (o === 'T') t++;
    }
    $('record').textContent = t ? `${w}-${l}-${t}` : `${w}-${l}`;
  } else {
    $('record').textContent = us ? us.record.replace(/-0$/, '') : '–';
  }

  // Next game
  const upcoming = games.filter((g) => g.start > now && g.game_type !== 'playoff');
  if (upcoming.length) {
    const n = upcoming[0];
    $('nx').textContent = `${fmt.wd(n.start)}, ${fmt.day(n.start)} ${n.home_away === 'home' ? 'vs' : 'at'} ${n.opponent}`;
    $('nx2').textContent = `${fmt.time(n.start)} · ${n.rink_name || 'Rink not listed'}`;
  }
  $('nleft').textContent = `${upcoming.length} regular-season game${upcoming.length === 1 ? '' : 's'} left`;

  // Watch and tickets
  const links = cfg.links || {};
  $('watch').innerHTML = [
    links.stream && `<a href="${esc(safeUrl(links.stream))}" target="_blank" rel="noopener">Watch live on the NFHS Network</a>`,
    links.tickets && `<a href="${esc(safeUrl(links.tickets))}" target="_blank" rel="noopener">Buy tickets on GoFan</a>`,
  ].filter(Boolean).join('');
  $('stream-note').textContent = links.stream_note || '';

  // Highlights and news
  const gameById = new Map(games.filter((g) => g.id).map((g) => [g.id, g]));
  const hl = db?.highlights || [];
  $('hl').innerHTML = hl.length
    ? hl.map((h) => {
        const g = h.game_id && gameById.get(h.game_id);
        const when = g ? `${g.home_away === 'home' ? 'vs.' : 'at'} ${g.opponent}, ${fmt.day(g.start)}` : (h.happened_on ? plainDate(h.happened_on, { month: 'short', day: 'numeric' }) : '');
        return `<div class="card"><div class="big">${esc(h.headline)}</div>${when ? `<b>${esc(when)}</b>` : ''}<span class="src">${esc(h.line)}</span></div>`;
      }).join('')
    : `<p class="empty">${db ? 'No highlights yet.' : 'Highlights will be back shortly.'}</p>`;

  const news = db?.news || [];
  $('news-cards').innerHTML = news.length
    ? news.map((n) => `<div class="card"><b>${esc(n.headline)}</b><span class="src">${esc(n.outlet)}${n.published_on ? ' · ' + esc(plainDate(n.published_on, { month: 'short', day: 'numeric', year: 'numeric' })) : ''}</span><a href="${esc(safeUrl(n.url))}" target="_blank" rel="noopener">Read →</a></div>`).join('')
    : `<p class="empty">${db ? 'No articles yet.' : 'News links will be back shortly.'}</p>`;

  // Footer
  const ad = cfg.athletic_director;
  const contact = cfg.contact_email
    ? `<a href="mailto:${esc(cfg.contact_email)}">${esc(cfg.contact_email)}</a>`
    : (ad ? `the athletic director (below)` : 'the team');
  $('takedown').innerHTML = `Families: if you'd like a player's name or photo removed from this page, contact ${contact} and it will come down.`;
  if (ad) $('ad').innerHTML = `Questions about the team? Athletic director ${esc(ad.name)}: <a href="mailto:${esc(ad.email)}">${esc(ad.email)}</a>, ${esc(ad.phone)}.${ad.social ? ` Athletics posts as ${esc(ad.social)}.` : ''}`;
  $('updated').textContent = asOf ? `Standings last updated ${asOf}.` : '';
}

(async () => {
  try {
    const cfg = await loadConfig();
    const [standings, db] = await Promise.all([loadStandings(), loadSeasonData(cfg)]);
    render(cfg, standings, db);
  } catch (err) {
    console.error(err);
    $('team-name').textContent = 'Check The Tape';
    $('tagline').textContent = 'This page could not load. Please try again in a minute.';
  }
})();
