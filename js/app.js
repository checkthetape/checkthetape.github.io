// Check The Tape — renders the page from config/team.json, data/standings.json
// and (when reachable) the database. Nothing team-specific is hard-coded here.
import { loadConfig, loadStandings, loadSeasonData, sendRemovalRequest } from './data.js?v=20261206c';
import { autoHighlights } from './highlights.js?v=20261206c';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mapsUrl = (addr) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(addr)}`;
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '#');
const icon = (name) => `<svg class="i" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const ext = (href, html, cls = 'btn btn-primary btn-block', label = '') =>
  `<a class="${cls}" href="${esc(safeUrl(href))}" target="_blank" rel="noopener"${label ? ` aria-label="${esc(label)}"` : ''}>${html}</a>`;
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const WIN = new Set(['W', 'OTW', 'SOW']);
const LOSS = new Set(['L', 'OTL', 'SOL']);
const EXTRA = { OTW: 'Overtime', OTL: 'Overtime', SOW: 'Shootout', SOL: 'Shootout' };

function makeFormatters(tz) {
  const f = (opts) => new Intl.DateTimeFormat('en-US', { timeZone: tz, ...opts });
  const day = f({ month: 'short', day: 'numeric' });
  const wd = f({ weekday: 'short' });
  const time = f({ hour: 'numeric', minute: '2-digit' });
  const ymd = f({ year: 'numeric', month: '2-digit', day: '2-digit' });
  return { day: (d) => day.format(d), wd: (d) => wd.format(d), time: (d) => time.format(d), key: (d) => ymd.format(d) };
}

// A plain date like 2027-02-03 (no time), shown as written with no time-zone shift.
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
  const byOrder = (list) => [...(list || [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  // When both exist, the official result shows and the fan report folds underneath it.
  return { ...shown, goals: byOrder(goals), isFan: !official, fan: official && fan ? fan : null };
}

// ---------- Carousel ----------
// Native horizontal scroll with snap points. Arrows, a "2 of 9" counter and a
// list-view toggle sit under it. The track is a focusable region, so arrow keys
// scroll it, and every card's links stay in the normal tab order.
let carouselCount = 0;
function carousel(label, cards, emptyText) {
  if (!cards.length) return `<p class="empty">${esc(emptyText)}</p>`;
  const id = `trk-${++carouselCount}`;
  return `<div class="carousel" data-carousel>
    <div class="track-wrap" id="${id}" role="region" aria-label="${esc(label)}" tabindex="0">
      <ul class="track">${cards.map((c) => `<li class="slide">${c}</li>`).join('')}</ul>
    </div>
    <div class="cbar">
      <button type="button" class="cbtn" data-dir="-1" aria-controls="${id}" aria-label="Previous: ${esc(label)}">${icon('prev')}</button>
      <span class="count" aria-hidden="true"><b>1</b> of ${cards.length}</span>
      <button type="button" class="cbtn" data-dir="1" aria-controls="${id}" aria-label="Next: ${esc(label)}">${icon('next')}</button>
      <button type="button" class="cbtn mode" aria-pressed="false" aria-controls="${id}">${icon('list')}List view</button>
    </div>
  </div>`;
}

function wireCarousels(root = document) {
  root.querySelectorAll('[data-carousel]').forEach((c) => {
    const wrap = c.querySelector('.track-wrap');
    const slides = [...c.querySelectorAll('.slide')];
    const [prev, next] = c.querySelectorAll('.cbtn[data-dir]');
    const countEl = c.querySelector('.count b');
    const step = () => (slides[1] ? slides[1].offsetLeft - slides[0].offsetLeft : wrap.clientWidth);
    const update = () => {
      const max = wrap.scrollWidth - wrap.clientWidth - 2;
      const atEnd = wrap.scrollLeft >= max;
      const idx = atEnd ? slides.length : Math.min(slides.length, Math.round(wrap.scrollLeft / step()) + 1);
      countEl.textContent = idx;
      prev.disabled = wrap.scrollLeft <= 2;
      next.disabled = atEnd;
    };
    let ticking = false;
    wrap.addEventListener('scroll', () => {
      if (!ticking) { ticking = true; requestAnimationFrame(() => { ticking = false; update(); }); }
    }, { passive: true });
    c.querySelectorAll('.cbtn[data-dir]').forEach((b) => b.addEventListener('click', () => {
      wrap.scrollBy({ left: Number(b.dataset.dir) * step(), behavior: reduceMotion() ? 'auto' : 'smooth' });
    }));
    // Keyboard: with the track focused, arrows move one card, Home/End jump to the ends.
    wrap.addEventListener('keydown', (e) => {
      if (e.target !== wrap || c.classList.contains('is-list')) return;
      const behavior = reduceMotion() ? 'auto' : 'smooth';
      const moves = { ArrowRight: 1, ArrowLeft: -1 };
      if (e.key in moves) wrap.scrollBy({ left: moves[e.key] * step(), behavior });
      else if (e.key === 'Home') wrap.scrollTo({ left: 0, behavior });
      else if (e.key === 'End') wrap.scrollTo({ left: wrap.scrollWidth, behavior });
      else return;
      e.preventDefault();
    });
    c.querySelector('.cbtn.mode').addEventListener('click', (e) => {
      const on = c.classList.toggle('is-list');
      e.currentTarget.setAttribute('aria-pressed', String(on));
      if (on) wrap.removeAttribute('tabindex'); else wrap.setAttribute('tabindex', '0');
      update();
    });
    window.addEventListener('resize', update, { passive: true });
    update();
  });
}

// ---------- Cards ----------
function dateBlock(fmt, start) {
  return `<span class="date"><span class="wd">${esc(fmt.wd(start))}</span>${esc(fmt.day(start))}</span>`;
}
function haChip(isHome) {
  return isHome
    ? `<span class="chip chip-home">${icon('home')}Home</span>`
    : `<span class="chip chip-away">${icon('bus')}Away</span>`;
}

function upcomingCard(fmt, g, isToday) {
  const isHome = g.home_away === 'home';
  const rink = g.rink_name || 'Rink not listed yet';
  return `<article class="card game${isToday ? ' is-today' : ''}">
    <div class="game-top">${dateBlock(fmt, g.start)}<span>${isToday ? '<span class="chip chip-today">Today</span> ' : ''}${haChip(isHome)}</span></div>
    <h3 class="opp"><span class="vs">${isHome ? 'vs' : 'at'}</span> ${esc(g.opponent)}</h3>
    <ul class="rows">
      <li>${icon('clock')}<b>${esc(fmt.time(g.start))}</b></li>
      <li>${icon('rink')}<span>${esc(rink)}</span></li>
    </ul>
    ${g.rink_address ? ext(mapsUrl(g.rink_address), `${icon('directions')}Directions`, 'btn btn-primary btn-block', `Directions to ${rink}`) : ''}
  </article>`;
}

function outcomeBlock(r) {
  const letter = WIN.has(r.outcome) ? 'W' : LOSS.has(r.outcome) ? 'L' : 'T';
  const word = { W: 'Win', L: 'Loss', T: 'Tie' }[letter];
  const hasScore = r.team_score != null && r.opponent_score != null;
  return `<div class="result">
      <span class="outcome ${letter}" role="img" aria-label="${word}">${letter}</span>
      ${hasScore ? `<span class="score" aria-label="${esc(r.team_score)} to ${esc(r.opponent_score)}">${esc(r.team_score)}<span class="dash" aria-hidden="true">–</span>${esc(r.opponent_score)}</span>` : ''}
      ${EXTRA[r.outcome] ? `<span class="ot">${EXTRA[r.outcome]}</span>` : ''}
    </div>`;
}

function resultCard(fmt, g, hasDb) {
  const isHome = g.home_away === 'home';
  const r = g.result;
  let body;
  if (r?.outcome) {
    body = outcomeBlock(r);
    if (r.isFan) body += `<span><span class="chip chip-fan">Fan report</span></span>`;
    else if (r.source) {
      const src = r.source_url && safeUrl(r.source_url) !== '#'
        ? `<a href="${esc(safeUrl(r.source_url))}" target="_blank" rel="noopener">${esc(r.source)}${icon('external')}</a>`
        : esc(r.source);
      body += `<p class="source">Official · ${src}</p>`;
    }
    if (r.goals?.length) {
      body += `<h4 class="sub-h">${icon('goal')}Goals</h4><ul class="goals">${r.goals.map((x) => {
        const assists = [x.assist_1, x.assist_2].filter(Boolean).map(esc);
        return `<li><span class="per">${x.period ? (/^\d+$/.test(String(x.period)) ? `P${esc(x.period)}` : esc(x.period)) : ''}</span><span><span class="who">${esc(x.scorer)}</span>${assists.length ? `<span class="ast">Assists: ${assists.join(', ')}</span>` : '<span class="ast">Unassisted</span>'}</span></li>`;
      }).join('')}</ul>`;
    }
    if (r.goalie) {
      body += `<ul class="rows"><li>${icon('goalie')}<span><b>${esc(r.goalie)}</b>${r.saves != null ? `, ${esc(r.saves)} saves` : ''}</span></li></ul>`;
    }
    if (r.note) body += `<p class="muted">${esc(r.note)}</p>`;
    if (r.fan?.outcome) {
      const when = r.fan.entered_at ? `Entered ${fmt.wd(new Date(r.fan.entered_at))} ${fmt.day(new Date(r.fan.entered_at))}` : '';
      body += `<details class="alt"><summary>Fan report</summary><div class="alt-body">${outcomeBlock(r.fan)}${when ? `<p class="muted">${esc(when)}</p>` : ''}</div></details>`;
    }
  } else {
    body = `<span><span class="chip">${hasDb ? 'Score coming' : 'Score unavailable'}</span></span>`;
  }
  return `<article class="card game">
    <div class="game-top">${dateBlock(fmt, g.start)}${haChip(isHome)}</div>
    <h3 class="opp"><span class="vs">${isHome ? 'vs' : 'at'}</span> ${esc(g.opponent)}</h3>
    ${body}
  </article>`;
}

// ---------- Page ----------
function render(cfg, standings, db) {
  const fmt = makeFormatters(cfg.timezone || 'America/New_York');
  const now = new Date();
  const todayKey = fmt.key(now);

  // Colours from settings
  const root = document.documentElement.style;
  const c = cfg.colors || {};
  if (c.primary) root.setProperty('--team-blue', c.primary);
  if (c.deep) root.setProperty('--team-navy', c.deep);
  if (c.silver) root.setProperty('--team-silver', c.silver);
  if (c.deep) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', c.deep);

  document.title = `${cfg.display_name} · Check The Tape`;
  $('team-name').textContent = cfg.display_name;
  $('tagline').textContent = cfg.tagline || '';

  // Standings
  const rows = standings?.rows || [];
  const us = rows.find((r) => r.team === cfg.mpa?.team_name);
  const maxTi = Math.max(...rows.map((r) => r.ti), 0) || 1;
  const region = cfg.mpa?.region || standings?.region || '';
  $('tbl').innerHTML = rows.length
    ? rows.map((r) => `<tr class="${r === us ? 'us' : ''}"><td class="rank">${esc(r.rank)}</td><td>${esc(r.team)}${r === us ? '<span class="you">Our team</span>' : ''}<div class="bar" aria-hidden="true"><i style="width:${Math.max((r.ti / maxTi) * 100, 2)}%"></i></div></td><td class="r">${esc(r.record)}</td><td class="r">${Number(r.ti).toFixed(2)}</td></tr>`).join('')
    : `<tr><td colspan="4" class="empty">Standings aren't available right now.</td></tr>`;
  $('standings-cap').textContent = `${region} region, Heal Points. Seeding goes by tournament index (TI).`;
  const asOf = standings?.fetched_at ? new Date(standings.fetched_at).toLocaleDateString('en-US', { timeZone: cfg.timezone, month: 'short', day: 'numeric', year: 'numeric' }) : null;
  $('standings-asof').textContent = asOf ? `As of ${asOf}` : '';
  $('standings-link').href = safeUrl(cfg.mpa?.standings_url);
  $('rank-label').textContent = `Rank, ${region}`;
  $('rank').innerHTML = us ? `${esc(us.rank)}<small>/${rows.length}</small>` : '–';
  $('ti').textContent = us ? Number(us.ti).toFixed(2) : '–';

  // Games: from the database when reachable, else from settings
  const games = (db?.games?.length ? db.games : cfg.schedule).map((g) => ({
    ...g,
    start: new Date(g.starts_at),
    result: pickResult(g.results),
  }));
  $('offline').hidden = !!db;

  // A game is "past" once it has a result, or once its day is over.
  const isToday = (g) => fmt.key(g.start) === todayKey;
  const past = games.filter((g) => g.result?.outcome || (g.start <= now && !isToday(g)));
  const upcoming = games.filter((g) => !past.includes(g));

  $('upcoming').innerHTML = carousel('Upcoming games', upcoming.map((g) => upcomingCard(fmt, g, isToday(g))), 'No games left this regular season.');
  $('past').innerHTML = carousel('Results', [...past].reverse().map((g) => resultCard(fmt, g, !!db)), 'No games played yet.');

  const home = cfg.home_rink;
  $('home-rink').innerHTML = home?.name
    ? `<div>${icon('home')}<dt>Home rink</dt><dd>${esc(home.name)}${home.address ? `<br><a href="${esc(mapsUrl(home.address))}" target="_blank" rel="noopener">${esc(home.address)}</a>` : ''}</dd></div>
       <div>${icon('info')}<dt>Good to know</dt><dd>Times can change. Check before you drive.</dd></div>`
    : '';

  $('post').innerHTML = (cfg.playoffs || []).map((p) => `<li>
      <span class="date"><span class="wd">${esc(plainDate(p.date, { weekday: 'short' }))}</span>${esc(plainDate(p.date, { month: 'short', day: 'numeric' }))}</span>
      <div><div class="round"><h3>${esc(p.round)}</h3>${p.qualified ? '' : '<span class="chip chip-if">If qualified</span>'}</div><p class="muted">${esc(p.detail)}</p>
      ${p.rink_address ? ext(mapsUrl(p.rink_address), `${icon('directions')}Directions`, 'btn btn-primary', `Directions for the ${p.round}`) : ''}</div>
    </li>`).join('');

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

  // Next game card in the header
  const nextUp = upcoming.filter((g) => g.game_type !== 'playoff');
  const left = games.filter((g) => g.start > now && g.game_type !== 'playoff').length;
  if (nextUp.length) {
    const n = nextUp[0];
    const isHome = n.home_away === 'home';
    const rink = n.rink_name || 'Rink not listed yet';
    $('next-body').innerHTML = `
      <div class="game-top">${dateBlock(fmt, n.start)}<span>${isToday(n) ? '<span class="chip chip-today">Today</span> ' : ''}${haChip(isHome)}</span></div>
      <p class="opp" style="margin:var(--s2) 0 var(--s3)"><span class="vs">${isHome ? 'vs' : 'at'}</span> ${esc(n.opponent)}</p>
      <ul class="rows">
        <li>${icon('clock')}<b>${esc(fmt.time(n.start))}</b></li>
        <li>${icon('rink')}<span>${esc(rink)}</span></li>
        <li>${icon('calendar')}<span>${left} regular-season game${left === 1 ? '' : 's'} left</span></li>
      </ul>
      <div class="actions" style="margin:var(--s4) 0 0;grid-template-columns:1fr 1fr">
        ${n.rink_address ? ext(mapsUrl(n.rink_address), `${icon('directions')}Directions`, 'btn btn-primary', `Directions to ${rink}`) : ''}
        <button type="button" class="btn btn-ghost" id="share-next">${icon('share')}<span>Share</span></button>
      </div>`;
    const text = `${cfg.short_name || cfg.display_name}: ${fmt.wd(n.start)} ${fmt.day(n.start)}, ${fmt.time(n.start)}, ${isHome ? 'vs' : 'at'} ${n.opponent}, ${rink}`;
    $('share-next').addEventListener('click', () => share(text, $('share-next')));
  } else {
    $('next-body').innerHTML = '<p class="muted">No regular-season games left.</p>';
  }

  // Watch and tickets
  const links = cfg.links || {};
  $('watch-links').innerHTML = [
    links.stream && ext(links.stream, `${icon('stream')}Watch on NFHS Network`),
    links.tickets && ext(links.tickets, `${icon('ticket')}Tickets on GoFan`, 'btn btn-ghost btn-block'),
  ].filter(Boolean).join('');
  $('stream-note').textContent = links.stream_note || '';

  // The team: label/value rows instead of a sentence
  const list = (a) => a.join(', ');
  $('team-facts').innerHTML = [
    cfg.coop_schools?.length && `<div>${icon('team')}<dt>Co-op schools</dt><dd>${esc(list(cfg.coop_schools))}</dd></div>`,
    cfg.head_coach && `<div>${icon('whistle')}<dt>Head coach</dt><dd>${esc(cfg.head_coach)}</dd></div>`,
    cfg.coaches?.length && `<div>${icon('whistle')}<dt>Assistant coaches</dt><dd>${esc(list(cfg.coaches))}</dd></div>`,
  ].filter(Boolean).join('');

  // Highlights and news
  const WINS = new Set(['W', 'OTW', 'SOW']), LOSSES = new Set(['L', 'OTL', 'SOL']);
  const plural = (n, one) => `${n} ${n === 1 ? one : one + 's'}`;
  const gameById = new Map(games.filter((g) => g.id).map((g) => [g.id, g]));
  // Cards made from official results, plus any entered by hand (for things a
  // score sheet can't show, like a "Player to watch" note). Newest first.
  const when = (g) => `${g.home_away === 'home' ? 'vs' : 'at'} ${g.opponent} · ${fmt.day(g.start)}`;
  const auto = db ? autoHighlights(games, cfg.highlights, cfg.short_name || cfg.display_name) : [];
  const manual = (db?.highlights || []).map((h) => {
    const g = h.game_id && gameById.get(h.game_id);
    return {
      headline: h.headline,
      line: h.line,
      when: g ? when(g) : (h.happened_on ? plainDate(h.happened_on, { month: 'short', day: 'numeric' }) : ''),
      date: g ? g.start : (h.happened_on ? new Date(`${h.happened_on}T12:00:00Z`) : new Date(0)),
    };
  });
  const hl = [...auto.map((c) => ({ ...c, when: when(c.game) })), ...manual].sort((a, b) => b.date - a.date);
  // Score-sheet rows under each auto card: the final, every scorer, every
  // assist and the goalie, with the card's own player in bold.
  const hlRows = (h) => {
    const s = h.sheet;
    if (!s) return '';
    const mark = (name, text = name) => (name === h.who ? `<b>${esc(text)}</b>` : esc(text));
    const names = (list) => list.map(({ name, n }) => `<span>${mark(name, n > 1 ? `${name} ${n}` : name)}</span>`).join('');
    const net = s.goalie && `${mark(s.goalie)}${s.saves != null ? ` · ${plural(s.saves, 'save')}` : ''}`;
    return `<dl class="hl-rows">${[
      ['Final', `<span class="res-${WINS.has(s.outcome) ? 'w' : LOSSES.has(s.outcome) ? 'l' : 't'}">${esc(s.final)}</span>`],
      ['Goals', s.goals.length ? names(s.goals) : 'None'],
      s.assists.length && ['Assists', names(s.assists)],
      net && ['In net', net],
    ].filter(Boolean).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
  };
  $('hl').innerHTML = carousel('Highlights', hl.map((h) =>
    `<article class="card hl-card ice"><div class="hl-head">${icon('highlight')}<h3 class="big">${esc(h.headline)}</h3></div>${h.when ? `<span class="when">${esc(h.when)}</span>` : ''}<p class="hl-line">${esc(h.line)}</p>${hlRows(h)}</article>`,
  ), db ? 'Highlights show up here after games, from the official score sheet.' : 'Highlights will be back shortly.');

  const news = db?.news || [];
  $('news-cards').innerHTML = carousel('News articles', news.map((n) => `<article class="card news-card">
      <span class="src">${icon('news')}${esc(n.outlet)}${n.published_on ? ' · ' + esc(plainDate(n.published_on, { month: 'short', day: 'numeric' })) : ''}</span>
      <h3>${esc(n.headline)}</h3>
      ${ext(n.url, `Read on ${esc(n.outlet)}${icon('external')}`, 'btn btn-ghost btn-block')}
    </article>`), db ? 'No articles yet.' : 'News links will be back shortly.');

  wireCarousels();

  // Footer
  const ad = cfg.athletic_director;
  // The project email is stored base64-encoded and only revealed on tap, so
  // address-harvesting bots that read the page or the config don't pick it up.
  const contact = cfg.contact_email_b64
    ? `, or email us (<button type="button" class="linkish" id="show-email">show email</button>)`
    : '';
  $('takedown').innerHTML = `Families: to remove a player's name or anything else, <a href="#remove" id="takedown-link">send a removal request</a>${contact}. It goes only to the person who runs this page, and it will come down.`;
  $('takedown-link').addEventListener('click', () => { $('remove-details').open = true; });
  $('show-email')?.addEventListener('click', (e) => {
    const addr = atob(cfg.contact_email_b64);
    const a = document.createElement('a');
    a.href = `mailto:${addr}`;
    a.textContent = addr;
    e.currentTarget.replaceWith(a);
    a.focus();
  });
  if (ad) $('ad').innerHTML = `School athletics (not this page): athletic director ${esc(ad.name)}, <a href="mailto:${esc(ad.email)}">${esc(ad.email)}</a>, ${esc(ad.phone)}${ad.social ? ` · ${esc(ad.social)}` : ''}`;
  $('updated').textContent = asOf ? `Standings last updated ${asOf}.` : '';
}

function wireRemovalForm(cfg) {
  const form = $('remove-form');
  const status = $('remove-status');
  if (location.hash === '#remove') $('remove-details').open = true;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(form));
    status.className = 'form-status';
    if (v.website) return; // filled only by bots
    const what = (v.what || '').trim();
    const contactInfo = (v.contact || '').trim();
    if (!what || contactInfo.length < 3) {
      status.classList.add('err');
      status.textContent = 'Please say what should come down and how to reach you.';
      return;
    }
    const btn = form.querySelector('button');
    btn.disabled = true;
    status.textContent = 'Sending…';
    try {
      await sendRemovalRequest(cfg, {
        what,
        contact: contactInfo,
        where_seen: (v.where_seen || '').trim() || null,
        name: (v.name || '').trim() || null,
        connection: v.connection || null,
      });
      form.reset();
      status.textContent = 'Sent. Thank you. You’ll hear back at the contact you gave.';
    } catch {
      status.classList.add('err');
      status.textContent = cfg.contact_email_b64
        ? 'That didn’t send. Please try again, or use “show email” at the bottom of the page.'
        : 'That didn’t send. Please try again in a few minutes.';
    } finally {
      btn.disabled = false;
    }
  });
}

async function share(text, btn) {
  const url = location.href.split('#')[0];
  try {
    if (navigator.share) { await navigator.share({ title: document.title, text, url }); return; }
    await navigator.clipboard.writeText(`${text}\n${url}`);
    const label = btn.querySelector('span');
    label.textContent = 'Copied';
    setTimeout(() => { label.textContent = 'Share'; }, 2000);
  } catch { /* the person closed the share sheet */ }
}

// Light / dark / auto. Auto follows the device. The choice is kept on this
// device only (localStorage), never sent anywhere.
function wireTheme() {
  const btn = $('theme-btn');
  if (!btn) return;
  const order = ['auto', 'light', 'dark'];
  const names = { auto: 'Auto', light: 'Light', dark: 'Dark' };
  const icons = { auto: 'auto', light: 'sun', dark: 'moon' };
  const show = (t) => {
    btn.querySelector('use').setAttribute('href', `#i-${icons[t]}`);
    btn.querySelector('span').textContent = names[t];
    const nextT = order[(order.indexOf(t) + 1) % order.length];
    btn.setAttribute('aria-label', `Colour theme: ${names[t].toLowerCase()}. Switch to ${names[nextT].toLowerCase()}`);
  };
  let theme = document.documentElement.dataset.theme || 'auto';
  show(theme);
  btn.addEventListener('click', () => {
    theme = order[(order.indexOf(theme) + 1) % order.length];
    if (theme === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
    try { if (theme === 'auto') localStorage.removeItem('ctt-theme'); else localStorage.setItem('ctt-theme', theme); } catch { /* private mode */ }
    show(theme);
  });
}
wireTheme();

// The section menu is see-through over the ice; frost it only once it sticks over content.
const jump = document.querySelector('.jump');
if (jump) {
  const hero = document.querySelector('.hero');
  new IntersectionObserver(([e]) => jump.classList.toggle('stuck', !e.isIntersecting), { threshold: 0 }).observe(hero);
}

(async () => {
  try {
    const cfg = await loadConfig();
    const [standings, db] = await Promise.all([loadStandings(), loadSeasonData(cfg)]);
    render(cfg, standings, db);
    // Content arrives after load, so a link to a section (#standings) can't land
    // on its own; jump there once the page is filled. Otherwise stay at the top.
    const target = location.hash.length > 1 && document.getElementById(location.hash.slice(1));
    if (target) target.scrollIntoView({ block: 'start' });
    wireRemovalForm(cfg);
  } catch (err) {
    console.error(err);
    $('team-name').textContent = 'Check The Tape';
    $('tagline').textContent = 'This page could not load. Please try again in a minute.';
  }
})();
