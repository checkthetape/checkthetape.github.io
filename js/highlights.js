// Highlight cards made automatically from official results.
//
// Only official results count (never a fan report), and the only names used
// are the ones already on that result's score sheet: scorers, assists, goalie.
// Nothing here writes to the database; the cards are rebuilt on every visit,
// so fixing a result fixes its cards.
//
// Thresholds come from config/team.json "highlights" so another team or sport
// can turn a rule off (set it to 0 or false) or change where it starts.

export const DEFAULT_RULES = {
  multi_goal: 2,   // one player scores this many or more ("2 goals", "Hat trick")
  points: 3,       // goals + assists by one player, when that player has no goals card already
  saves: 30,       // goalie makes this many saves or more
  shutout: true,   // a win where the other team doesn't score
  first_win: true, // the season's first win
};

const WIN = new Set(['W', 'OTW', 'SOW']);
const LOSS = new Set(['L', 'OTL', 'SOL']);

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const times = (n) => (n === 2 ? 'twice' : `${n} times`);

const WORDS = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
const num = (n) => WORDS[n] || String(n);
const goalsHeadline = (n) => (n === 3 ? 'Hat trick' : `${num(n)}-goal game`);

// Our score first, the way families say it: "Lost 3–4", "Won 6–1 in overtime".
function finalLine(r) {
  const word = WIN.has(r.outcome) ? 'Won' : LOSS.has(r.outcome) ? 'Lost' : 'Tied';
  const how = r.outcome?.startsWith('OT') ? ' in overtime' : r.outcome?.startsWith('SO') ? ' in a shootout' : '';
  const score = r.team_score != null && r.opponent_score != null ? ` ${r.team_score}–${r.opponent_score}` : '';
  return `${word}${score}${how}`;
}

// The whole score sheet for one game, so a card shows who else scored,
// assisted and played in net, not just the one player it's about.
// Names in score-sheet order, with a count when someone has more than one.
function sheetFor(r, goals) {
  const count = (names) => {
    const m = new Map();
    for (const n of names) if (n) m.set(n.trim(), (m.get(n.trim()) || 0) + 1);
    return [...m].map(([name, n]) => ({ name, n }));
  };
  return {
    final: finalLine(r),
    outcome: r.outcome,
    goals: count(goals.map((x) => x.scorer)),
    assists: count(goals.flatMap((x) => [x.assist_1, x.assist_2])),
    goalie: r.goalie?.trim() || '',
    saves: r.saves,
  };
}

// games: [{ id, start (Date), opponent, home_away, results: [...] }]
// Returns cards newest game first: { game, date, kind, headline, line, who, sheet }
export function autoHighlights(games, rules = {}, teamName = 'The team') {
  const R = { ...DEFAULT_RULES, ...rules };
  const cards = [];
  let wonYet = false;
  for (const g of [...games].sort((a, b) => a.start - b.start)) {
    const r = (g.results || []).find((x) => x.version === 'official');
    if (!r?.outcome) continue;
    const add = (kind, headline, line, who = '') => cards.push({ game: g, date: g.start, kind, headline, line, who, sheet });

    // Tally goals and assists per name, in score-sheet order.
    const tally = new Map();
    const get = (name) => {
      if (!tally.has(name)) tally.set(name, { name, g: 0, a: 0 });
      return tally.get(name);
    };
    const goals = [...(r.goals || [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    for (const x of goals) {
      if (x.scorer) get(x.scorer.trim()).g++;
      for (const a of [x.assist_1, x.assist_2]) if (a) get(a.trim()).a++;
    }
    const players = [...tally.values()];
    const sheet = sheetFor(r, goals);

    if (WIN.has(r.outcome) && !wonYet) {
      wonYet = true;
      const scorers = new Set(goals.map((x) => x.scorer?.trim()).filter(Boolean)).size;
      const spread = scorers >= 3 ? `, with goals from ${scorers} different players` : '';
      if (R.first_win) add('first_win', 'First win', `${teamName}' first win of the season${spread}.`);
    }

    if (R.multi_goal) {
      players.filter((p) => p.g >= R.multi_goal).sort((a, b) => b.g - a.g).forEach((p) => {
        const ast = p.a ? ` and added ${p.a === 1 ? 'an assist' : plural(p.a, 'assist')}` : '';
        add('goals', goalsHeadline(p.g), `${p.name} scored ${times(p.g)}${ast}.`, p.name);
      });
    }
    if (R.points) {
      players
        .filter((p) => p.g + p.a >= R.points && !(R.multi_goal && p.g >= R.multi_goal))
        .sort((a, b) => (b.g + b.a) - (a.g + a.a))
        .forEach((p) => {
          const parts = [p.g && plural(p.g, 'goal'), p.a && plural(p.a, 'assist')].filter(Boolean).join(' and ');
          add('points', `${num(p.g + p.a)}-point game`, `${p.name} had ${parts}.`, p.name);
        });
    }

    const keeper = r.goalie?.trim() || '';
    const shutout = R.shutout && WIN.has(r.outcome) && r.opponent_score === 0;
    if (shutout) {
      const who = keeper || teamName;
      const how = keeper && r.saves != null ? `stopped all ${plural(r.saves, 'shot')}` : `kept ${g.opponent} off the board`;
      add('shutout', 'Shutout', `${who} ${how}.`, keeper);
    } else if (R.saves && keeper && r.saves != null && r.saves >= R.saves) {
      add('saves', `${r.saves}-save game`, `${keeper} made ${r.saves} saves.`, keeper);
    }
  }
  // Newest game first; within a game, the order above.
  return cards
    .map((c, i) => ({ c, i }))
    .sort((a, b) => (b.c.date - a.c.date) || (a.i - b.i))
    .map(({ c }) => c);
}
