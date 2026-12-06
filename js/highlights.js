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

// "a 6–1 win", "a 4–3 loss", "a 2–2 tie", "a 3–2 overtime win"
function gameLine(r) {
  const extra = r.outcome?.startsWith('OT') ? 'overtime ' : r.outcome?.startsWith('SO') ? 'shootout ' : '';
  const word = WIN.has(r.outcome) ? 'win' : LOSS.has(r.outcome) ? 'loss' : 'tie';
  if (r.team_score == null || r.opponent_score == null) return `${/^[aeiou]/.test(extra || word) ? 'an' : 'a'} ${extra}${word}`;
  const hi = Math.max(r.team_score, r.opponent_score);
  const lo = Math.min(r.team_score, r.opponent_score);
  return `a ${hi}–${lo} ${extra}${word}`;
}

// games: [{ id, start (Date), opponent, home_away, results: [...] }]
// Returns cards newest game first: { game, date, kind, headline, line }
export function autoHighlights(games, rules = {}, teamName = 'The team') {
  const R = { ...DEFAULT_RULES, ...rules };
  const cards = [];
  let wonYet = false;
  for (const g of [...games].sort((a, b) => a.start - b.start)) {
    const r = (g.results || []).find((x) => x.version === 'official');
    if (!r?.outcome) continue;
    const game = gameLine(r);
    const add = (kind, headline, line) => cards.push({ game: g, date: g.start, kind, headline, line });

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

    if (WIN.has(r.outcome) && !wonYet) {
      wonYet = true;
      const scorers = new Set(goals.map((x) => x.scorer?.trim()).filter(Boolean)).size;
      const spread = scorers >= 3 ? `, with goals from ${scorers} different players` : '';
      const score = r.team_score != null && r.opponent_score != null ? ` ${r.team_score}–${r.opponent_score}` : '';
      const how = { OTW: ' in overtime', SOW: ' in a shootout' }[r.outcome] || '';
      if (R.first_win) add('first_win', 'First win', `${teamName} won${score}${how}${spread}.`);
    }

    if (R.multi_goal) {
      players.filter((p) => p.g >= R.multi_goal).sort((a, b) => b.g - a.g).forEach((p) => {
        const ast = p.a ? ` and added ${p.a === 1 ? 'an assist' : plural(p.a, 'assist')}` : '';
        add('goals', p.g === 3 ? 'Hat trick' : `${p.g} goals`, `${p.name} scored ${times(p.g)}${ast} in ${game}.`);
      });
    }
    if (R.points) {
      players
        .filter((p) => p.g + p.a >= R.points && !(R.multi_goal && p.g >= R.multi_goal))
        .sort((a, b) => (b.g + b.a) - (a.g + a.a))
        .forEach((p) => {
          const parts = [p.g && plural(p.g, 'goal'), p.a && plural(p.a, 'assist')].filter(Boolean).join(' and ');
          add('points', `${p.g + p.a} points`, `${p.name} had ${parts} in ${game}.`);
        });
    }

    const keeper = r.goalie?.trim() || '';
    const shutout = R.shutout && WIN.has(r.outcome) && r.opponent_score === 0;
    if (shutout) {
      const who = keeper || teamName;
      const how = keeper && r.saves != null ? `stopped all ${plural(r.saves, 'shot')}` : `kept ${g.opponent} off the board`;
      add('shutout', 'Shutout', `${who} ${how} in ${game}.`);
    } else if (R.saves && keeper && r.saves != null && r.saves >= R.saves) {
      add('saves', `${r.saves} saves`, `${keeper} made ${r.saves} saves in ${game}.`);
    }
  }
  // Newest game first; within a game, the order above.
  return cards
    .map((c, i) => ({ c, i }))
    .sort((a, b) => (b.c.date - a.c.date) || (a.i - b.i))
    .map(({ c }) => c);
}
