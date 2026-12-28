'use strict';

/* The Fortnite Hideout: page logic.
   1. Load data/players.json
   2. Check every value (never trust the file blindly)
   3. Work out the rankings and build the page
   All text is added with textContent, never as HTML, so nothing in the
   file can inject code into the page. */

const DATA_URL = 'data/players.json';

/* Player stats come from your published Google Sheet (CSV). Paste the link between the quotes:
   Google Sheet > File > Share > Publish to web > pick the stats tab > "Comma-separated values (.csv)".
   Leave it empty ('') to use the players listed in data/players.json instead. */
const SHEET_CSV_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vSiMVhJ8EtT83tRz7W4hFpRnuDyYtCwgDHCTz3clds7DvFBKKXzB1Zo7rjr2Mu940Dc2JgUGSJaJiiC/pub?gid=1583885272&single=true&output=csv';
const MAX_PLAYERS = 100;
const MAX_EVENTS = 12;
const MAX_ROWS = 5000;
const DEFAULT_COLOUR = '#4d6d8c';

/* ---------- What the community goal can count (set "metric" in the JSON) ---------- */

const GOAL_METRICS = {
  wins:    { field: 'wins',    unit: 'Victory Royales', note: "Counts all players' combined Victory Royales" },
  elims:   { field: 'elims',   unit: 'eliminations',    note: "Counts all players' combined eliminations" },
  matches: { field: 'matches', unit: 'matches',         note: "Counts all players' combined matches played" }
};

/* ---------- What each award and record measures ---------- */

/* A stat with no data is null. It is left out, never shown as a fake 0. */
function percent(part, whole) {
  if (part === null || whole === null || whole === 0) return null;
  return Math.min(100, round1((part / whole) * 100));
}

/* ---------- What a player has to do to take the lead ---------- */

function plural(count, one, many) {
  return count + ' ' + (count === 1 ? one : many);
}

/* Extra results in a row (each adds 1 to both numbers, like a win that is also a Top 10)
   needed to push a percentage past the leader. Returns null if it can never happen. */
function streakNeeded(part, whole, leaderValue) {
  if (part === null || whole === null) return null;
  for (let extra = 1; extra <= 500; extra++) {
    if (percent(part + extra, whole + extra) > leaderValue) return extra;
  }
  return null;
}

/* Extra games that do NOT add to the top number, needed to push a percentage below the leader */
function gamesNeededBelow(part, whole, leaderValue) {
  if (part === null || whole === null) return null;
  for (let extra = 1; extra <= 500; extra++) {
    if (percent(part, whole + extra) < leaderValue) return extra;
  }
  return null;
}

/* Whole-number stats: just the difference, plus 1 to move past the leader */
function moreNeeded(player, leaderValue, value, one, many) {
  return plural(leaderValue - value + 1, one, many);
}

/* Each "need" says what is required, to finish the sentence "needs ___ to take the lead" */
const AWARDS = [
  { title: 'Victory Hog',   label: 'Win %',           best: 'high', value: (p) => percent(p.wins, p.matches),   show: (v) => v + '%',
    need: (p, lead) => { const n = streakNeeded(p.wins, p.matches, lead); return n && plural(n, 'more win', 'more wins') + ' in a row'; } },
  { title: 'Survivor',      label: 'Top 10 %',        best: 'high', value: (p) => percent(p.top10, p.matches),  show: (v) => v + '%',
    need: (p, lead) => { const n = streakNeeded(p.top10, p.matches, lead); return n && plural(n, 'more Top 10 finish', 'more Top 10 finishes') + ' in a row'; } },
  { title: 'Menace',        label: 'Avg elims',       best: 'high', value: (p) => p.avgElims,                    show: (v) => String(v),
    need: (p, lead) => {
      if (p.matches === null) return null;
      const perGame = Math.ceil(((lead * (p.matches + 10) - p.avgElims * p.matches) / 10) * 10) / 10;
      return perGame > 0 ? 'an average of ' + perGame + ' elims a game over their next 10 games' : null;
    } },
  { title: 'Closer',        label: 'Wins ÷ Top 10',   best: 'high', value: (p) => percent(p.wins, p.top10),     show: (v) => v + '%',
    need: (p, lead) => { const n = streakNeeded(p.wins, p.top10, lead); return n && plural(n, 'more win', 'more wins') + ' in a row'; } },
  { title: 'Lobby Greeter', label: 'Lowest Top 25 %', best: 'low',  value: (p) => percent(p.top25, p.matches),  show: (v) => v + '%',
    need: (p, lead) => { const n = gamesNeededBelow(p.top25, p.matches, lead); return n && plural(n, 'more game', 'more games') + ' outside the Top 25'; } }
];

const RECORDS = [
  { title: 'Victory Royales',    label: 'Total wins',    best: 'high', value: (p) => p.wins,    show: formatNumber,
    need: (p, lead) => moreNeeded(p, lead, p.wins, 'more win', 'more wins') },
  { title: 'Total eliminations', label: 'Total elims',   best: 'high', value: (p) => p.elims,   show: formatNumber,
    need: (p, lead) => moreNeeded(p, lead, p.elims, 'more elimination', 'more eliminations') },
  { title: 'Matches played',     label: 'Total matches', best: 'high', value: (p) => p.matches, show: formatNumber,
    need: (p, lead) => moreNeeded(p, lead, p.matches, 'more game', 'more games') },
  { title: 'Season level',       label: 'Season level',  best: 'high', value: (p) => p.level,   show: formatNumber,
    need: (p, lead) => moreNeeded(p, lead, p.level, 'more level', 'more levels') }
];

/* Infinite Run stats, kept apart from the normal stats */
const INFINITE = [
  { title: 'Infinite streak',    label: 'Best win streak', best: 'high', value: (p) => p.streak, show: formatNumber,
    need: (p, lead) => moreNeeded(p, lead, p.streak, 'more win in a row', 'more wins in a row') },
  { title: 'Streak Breaker', label: 'Infinites eliminated', best: 'high', value: (p) => p.infiniteElims, show: formatNumber,
    need: (p, lead) => moreNeeded(p, lead, p.infiniteElims, 'more Infinite', 'more Infinites') }
];

/* ---------- Small helpers ---------- */

function round1(number) {
  return Math.round(number * 10) / 10;
}

function formatNumber(number) {
  return number.toLocaleString('en-GB');
}

function byId(id) {
  return document.getElementById(id);
}

function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/* Adds up a stat for the players who have it. No player has it: null. */
function totalOf(players, field) {
  const have = players.filter((player) => player[field] !== null);
  return have.length ? have.reduce((total, player) => total + player[field], 0) : null;
}

/* The highest value among players who have it. No player has it: null. */
function maxOf(players, field) {
  const have = players.filter((player) => player[field] !== null);
  return have.length ? Math.max(...have.map((player) => player[field])) : null;
}

/* ---------- Checking the data ---------- */

function cleanText(value, maxLength) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function cleanNumber(value) {
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function cleanPlayer(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = cleanText(raw.name, 30);
  if (!name) return null;
  return {
    name: name,
    colour: /^#[0-9a-fA-F]{6}$/.test(raw.colour) ? raw.colour : DEFAULT_COLOUR,
    wins: cleanNumber(raw.wins),
    top10: cleanNumber(raw.top10),
    top25: cleanNumber(raw.top25),
    matches: cleanNumber(raw.matches),
    avgElims: cleanNumber(raw.avgElims),
    elims: cleanNumber(raw.elims),
    level: cleanNumber(raw.seasonLevel),
    streak: cleanNumber(raw.infiniteStreak),
    infiniteElims: cleanNumber(raw.infinitesEliminated)
  };
}

function cleanEvent(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const title = cleanText(raw.title, 60);
  if (!title) return null;
  return { date: cleanText(raw.date, 40), title: title, info: cleanText(raw.info, 200) };
}

function cleanGoal(raw) {
  const goal = raw && typeof raw === 'object' ? raw : {};
  return {
    title: cleanText(goal.title, 60) || 'Community goal',
    metric: Object.prototype.hasOwnProperty.call(GOAL_METRICS, goal.metric) ? goal.metric : 'wins',
    target: cleanNumber(goal.target) || 100
  };
}

function cleanData(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Unexpected data');
  const players = (Array.isArray(raw.players) ? raw.players : []).slice(0, MAX_PLAYERS).map(cleanPlayer).filter(Boolean);
  const events = (Array.isArray(raw.events) ? raw.events : []).slice(0, MAX_EVENTS).map(cleanEvent).filter(Boolean);
  return {
    players: players,
    events: events,
    goal: cleanGoal(raw.communityGoal),
    updated: /^\d{4}-\d{2}-\d{2}$/.test(raw.updated) ? raw.updated : '',
    season: cleanText(raw.seasonTitle, 40)
  };
}

/* ---------- Reading the Google Sheet (CSV) ---------- */

/* Column titles the sheet may use. Capitals, spaces and symbols do not matter. */
const COLUMNS = {
  time:    ['timestamp'],
  name:    ['playername', 'player', 'name', 'gamertag'],
  colour:  ['colour', 'color', 'playercolour', 'playercolor'],
  wins:    ['victoryroyales', 'victoryroyale', 'wins'],
  top10:   ['top10', 'top10finishes'],
  top25:   ['top25', 'top25finishes'],
  matches: ['matchesplayed', 'matches'],
  avgElims: ['averageeliminations', 'avgeliminations', 'avgelims'],
  elims:   ['totaleliminations', 'eliminations', 'elims'],
  seasonLevel: ['seasonlevel', 'level'],
  infiniteStreak: ['infinitestreak', 'bestinfinitestreak', 'bestwinstreak'],
  infinitesEliminated: ['infiniteseliminated', 'infinitesslain']
};

/* Player colours when the sheet has no Colour column. Each player gets a different one. */
const COLOUR_CHOICES = ['#6b5ba6', '#3f8a76', '#b4574a', '#4a74b0', '#a37a3a', '#a0507f', '#4d8f9c', '#7a8a3c',
  '#8a5fc0', '#c0603a', '#3a7d9e', '#5e8c4a', '#b0486a', '#6a6fb8', '#9a7b2e', '#2f8f83'];

function colourStart(name) {
  let hash = 0;
  Array.from(name).forEach((letter) => { hash = (hash * 31 + letter.codePointAt(0)) % 100000; });
  return hash % COLOUR_CHOICES.length;
}

/* Players are taken in name order. Each picks the first colour from their own starting spot that nobody has.
   (After 16 players the colours start to repeat.) */
function giveColours(players) {
  const used = new Set(players.filter((player) => !player.autoColour).map((player) => player.colour));
  players.filter((player) => player.autoColour)
    .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
    .forEach((player) => {
      const start = colourStart(player.name);
      let pick = COLOUR_CHOICES[start];
      for (let step = 0; step < COLOUR_CHOICES.length; step++) {
        const option = COLOUR_CHOICES[(start + step) % COLOUR_CHOICES.length];
        if (!used.has(option)) { pick = option; break; }
      }
      player.colour = pick;
      used.add(pick);
    });
}

/* Splits CSV text into rows of cells (handles quotes, commas and line breaks inside quotes) */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const input = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { row.push(cell); cell = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      rows.push(row);
      row = [];
    } else cell += char;
  }
  row.push(cell);
  rows.push(row);
  return rows.filter((cells) => cells.some((value) => value.trim() !== ''));
}

/* "1 234" or "1,234" -> 1234. Empty or not a number -> null */
function toCount(text) {
  const digits = String(text).replace(/[\s\u00a0,]/g, '');
  return /^\d+$/.test(digits) ? Number(digits) : null;
}

/* "2.9" or "2,9" -> 2.9 */
function toDecimal(text) {
  const clean = String(text).replace(/[\s\u00a0]/g, '').replace(',', '.');
  return /^\d+(\.\d+)?$/.test(clean) ? Number(clean) : null;
}

/* Form timestamps like 2026/12/27 14:35:10, 27/12/2026 14:35:10 or 2026-12-27T14:35. Unreadable -> NaN */
function parseStamp(text) {
  const match = /^(\d{1,4})[/.-](\d{1,2})[/.-](\d{1,4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(String(text).trim());
  if (!match) return NaN;
  const first = Number(match[1]);
  const second = Number(match[2]);
  const third = Number(match[3]);
  let year, month, day;
  if (match[1].length === 4) { year = first; month = second; day = third; }
  else if (second > 12) { year = third; month = first; day = second; }   /* 12/27/2026 */
  else { year = third; month = second; day = first; }                    /* 27/12/2026 (day first) */
  if (month < 1 || month > 12 || day < 1 || day > 31) return NaN;
  return Date.UTC(year, month - 1, day, Number(match[4] || 0), Number(match[5] || 0), Number(match[6] || 0));
}

/* Turns the sheet into players. Each player appears once, using their NEWEST submission. */
function playersFromCsv(text) {
  const rows = parseCsv(text);
  if (rows.length < 2) return { players: [], newest: NaN };
  const titles = rows[0].map((title) => title.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const where = {};
  Object.keys(COLUMNS).forEach((key) => { where[key] = titles.findIndex((title) => COLUMNS[key].includes(title)); });
  if (where.name < 0) throw new Error('No player name column');

  const cell = (cells, key) => (where[key] >= 0 && cells[where[key]] !== undefined ? cells[where[key]].trim() : '');
  const latest = new Map();
  let newest = NaN;
  rows.slice(1, MAX_ROWS + 1).forEach((cells, index) => {
    const name = cell(cells, 'name');
    if (!name) return;
    const time = parseStamp(cell(cells, 'time'));
    if (!Number.isNaN(time) && !(time <= newest)) newest = time;
    const key = name.toLowerCase().replace(/\s+/g, ' ');
    const old = latest.get(key);
    /* Newer timestamp wins. Same or unreadable timestamp: the lower row (added later) wins. */
    const newer = !old || (!Number.isNaN(time) && !Number.isNaN(old.time) ? time >= old.time : true);
    if (newer) latest.set(key, { cells: cells, time: time, index: index });
  });

  const players = [];
  latest.forEach((entry) => {
    const cells = entry.cells;
    const name = cell(cells, 'name');
    players.push(cleanPlayer({
      name: name,
      colour: cell(cells, 'colour'),
      wins: toCount(cell(cells, 'wins')),
      top10: toCount(cell(cells, 'top10')),
      top25: toCount(cell(cells, 'top25')),
      matches: toCount(cell(cells, 'matches')),
      avgElims: toDecimal(cell(cells, 'avgElims')),
      elims: toCount(cell(cells, 'elims')),
      seasonLevel: toCount(cell(cells, 'seasonLevel')),
      infiniteStreak: toCount(cell(cells, 'infiniteStreak')),
      infinitesEliminated: toCount(cell(cells, 'infinitesEliminated'))
    }));
  });
  const found = players.filter(Boolean).slice(0, MAX_PLAYERS);
  found.forEach((player) => { player.autoColour = player.colour === DEFAULT_COLOUR; });
  giveColours(found);
  return { players: found, newest: newest };
}

async function loadSheet() {
  if (!/^https:\/\/docs\.google\.com\//.test(SHEET_CSV_URL)) return null;
  const response = await fetch(SHEET_CSV_URL, { cache: 'no-cache', credentials: 'omit' });
  if (!response.ok) throw new Error('Sheet request failed: ' + response.status);
  return playersFromCsv(await response.text());
}

/* ---------- Rankings ---------- */

function rank(players, def) {
  const rows = [];
  players.forEach((player) => {
    const value = def.value(player);
    if (value !== null) rows.push({ player: player, value: value });
  });
  rows.sort((a, b) => (def.best === 'low' ? a.value - b.value : b.value - a.value));
  return rows;
}

/* Only the awards or records that at least one player has data for */
function rankedList(players, defs) {
  return defs.map((def) => ({ def: def, rows: rank(players, def) })).filter((item) => item.rows.length > 0);
}

/* ---------- Building pieces of the page ---------- */

function avatar(player, size) {
  const icon = make('span', 'hx-avatar ' + size, Array.from(player.name)[0].toUpperCase());
  icon.style.backgroundColor = player.colour;
  icon.setAttribute('aria-hidden', 'true');
  return icon;
}

function leaderRow(row, valueText, size) {
  const wrap = make('div', 'd-flex align-items-center gap-3 mt-3 hx-leaderrow');
  wrap.append(avatar(row.player, size));
  const text = make('div');
  text.append(make('div', 'h4 mb-0 text-break', row.player.name));
  text.append(make('div', 'fs-5 fw-semibold hx-value', valueText));
  wrap.append(text);
  return wrap;
}

function catchingUp(rows, def) {
  const line = make('div', 'd-flex align-items-center gap-2 mt-3 small text-secondary hx-catch');
  line.append(avatar(rows[1].player, 'sm'));
  const text = make('span');
  text.append(make('strong', 'text-body', rows[1].player.name));
  const need = def.need(rows[1].player, rows[0].value);
  if (need) {
    text.append(' is catching up and needs ');
    text.append(make('span', 'fw-semibold hx-gold', need));
    text.append(' to take the lead');
  } else {
    text.append(' is next in line');
  }
  line.append(text);
  return line;
}

function fullRanking(rows, def) {
  const details = make('details', 'mt-3 border-top');
  details.append(make('summary', 'hx-sum', 'Full ranking'));
  const list = make('ol', 'list-group list-group-flush');
  rows.forEach((row, index) => {
    const item = make('li', 'list-group-item bg-transparent d-flex align-items-center gap-2 px-0');
    item.append(make('span', 'fw-semibold text-secondary hx-rank', '#' + (index + 1)));
    item.append(avatar(row.player, 'sm'));
    const name = make('div', 'flex-grow-1 text-break');
    name.append(make('div', 'fw-semibold', row.player.name));
    const need = index === 0 ? null : def.need(row.player, rows[0].value);
    const behind = index === 0 ? 'Leading' : (need ? 'Needs ' + need + ' to take the lead' : 'Chasing the leader');
    name.append(make('div', 'small text-secondary', behind));
    item.append(name);
    item.append(make('span', 'fw-semibold', def.show(row.value)));
    list.append(item);
  });
  details.append(list);
  return details;
}

function cardColumn(inner) {
  const col = make('div', 'col-md-6 col-xl-4');
  const card = make('div', 'card h-100');
  const body = make('div', 'card-body');
  body.append(...inner);
  card.append(body);
  col.append(card);
  return col;
}

function rankCard(def, rows) {
  const parts = [
    make('div', 'text-uppercase small fw-semibold text-secondary', def.title + ' · ' + def.label),
    leaderRow(rows[0], def.show(rows[0].value), 'xl')
  ];
  if (rows.length > 1) parts.push(catchingUp(rows, def));
  if (rows.length > 1) parts.push(fullRanking(rows, def));
  return cardColumn(parts);
}

function leadCard(def, rows) {
  return cardColumn([
    make('div', 'text-uppercase small fw-semibold text-secondary', def.title),
    leaderRow(rows[0], def.show(rows[0].value) + ' · ' + def.label, 'xl')
  ]);
}

function emptyMessage(text) {
  const col = make('div', 'col-12');
  col.append(make('p', 'text-secondary mb-0', text));
  return col;
}

function fillGrid(id, nodes, emptyText) {
  byId(id).replaceChildren(...(nodes.length ? nodes : [emptyMessage(emptyText)]));
}

/* ---------- Count-up animation for the big numbers ---------- */

/* Ends on exactly the real number. Skipped when the visitor prefers less motion. */
function countUp(node, target) {
  const finalText = formatNumber(target);
  const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (calm || typeof requestAnimationFrame !== 'function' || target < 1) {
    node.textContent = finalText;
    return;
  }
  const begin = performance.now();
  const duration = 900;
  function step(now) {
    const t = Math.min(1, (now - begin) / duration);
    node.textContent = t < 1 ? formatNumber(Math.round(target * (1 - Math.pow(1 - t, 3)))) : finalText;
    if (t < 1) requestAnimationFrame(step);
  }
  node.textContent = formatNumber(0);
  requestAnimationFrame(step);
}

/* ---------- Page sections ---------- */

function renderTotals(players, goal) {
  /* Each total shows only if at least one player has that stat */
  let anyTotal = false;
  ['wins', 'elims', 'matches'].forEach((field) => {
    const total = totalOf(players, field);
    byId('stat-' + field).hidden = total === null;
    if (total !== null) {
      countUp(byId('total-' + field), total);
      anyTotal = true;
    }
  });
  byId('totals-row').hidden = !anyTotal;

  /* Infinite Run totals sit in their own card: longest streak, and Infinites eliminated added up */
  const streak = maxOf(players, 'streak');
  const slain = totalOf(players, 'infiniteElims');
  byId('stat-streak').hidden = streak === null;
  byId('stat-infElims').hidden = slain === null;
  if (streak !== null) countUp(byId('total-streak'), streak);
  if (slain !== null) countUp(byId('total-infElims'), slain);
  byId('infinite-block').hidden = streak === null && slain === null;

  /* The goal shows only if there is data for the stat it counts */
  const metric = GOAL_METRICS[goal.metric];
  const progress = totalOf(players, metric.field);
  byId('goal-block').hidden = progress === null;
  if (progress === null) return;
  const done = Math.min(100, round1((progress / goal.target) * 100));
  byId('goal-title').textContent = goal.title;
  byId('goal-type').textContent = metric.note;
  byId('goal-percent').textContent = formatNumber(progress) + ' of ' + formatNumber(goal.target) + ' ' + metric.unit + ' · ' + done + '%';
  byId('goal-bar').style.width = done + '%';
  byId('goal-progress').setAttribute('aria-valuenow', String(Math.round(done)));
}

/* Season label (header badge and section eyebrows). Edit "seasonTitle" in the JSON each season. */
function renderSeason(title) {
  if (!title) return;
  document.querySelectorAll('[data-season]').forEach((node) => { node.textContent = title; });
}

function renderUpdated(updated) {
  const date = new Date(updated + 'T00:00:00');
  if (!updated || Number.isNaN(date.getTime())) return;
  byId('updated').textContent = 'Stats updated ' + date.toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' });
}

function renderSpotlight(awards) {
  const box = byId('spotlight');
  if (awards.length === 0) {
    box.hidden = true;
    return;
  }
  const pick = awards[new Date().getMonth() % awards.length];
  const def = pick.def;
  const rows = pick.rows;
  const body = make('div', 'card-body d-flex flex-wrap align-items-center justify-content-between gap-3');
  const left = make('div');
  left.append(make('div', 'text-uppercase small fw-semibold', 'Category of the month'));
  left.append(make('div', 'h3 mb-0', def.title + ': ' + def.label));
  const right = make('div', 'd-flex align-items-center gap-3');
  right.append(avatar(rows[0].player, ''));
  const who = make('div');
  who.append(make('div', 'fw-semibold fs-5 text-break', rows[0].player.name));
  who.append(make('div', '', 'leads with ' + def.show(rows[0].value)));
  right.append(who);
  body.append(left, right);
  box.replaceChildren(body);
  box.hidden = false;
}

function renderEvents(events) {
  const cards = events.map((event) => {
    const col = make('div', 'col-md-6 col-xl-4');
    const card = make('div', 'card h-100');
    const body = make('div', 'card-body');
    if (event.date) body.append(make('div', 'text-uppercase small fw-semibold text-secondary', event.date));
    body.append(make('h3', 'h4 my-2', event.title));
    if (event.info) body.append(make('p', 'text-secondary mb-0', event.info));
    card.append(body);
    col.append(card);
    return col;
  });
  fillGrid('events-grid', cards, 'No events yet. Check back soon.');
}

function renderRankings(awards, records, infinite) {
  const none = 'No stats have been submitted yet.';
  fillGrid('leads-grid', awards.slice(0, 4).map((item) => leadCard(item.def, item.rows)), none);
  fillGrid('awards-grid', awards.map((item) => rankCard(item.def, item.rows)), none);
  fillGrid('records-grid', records.map((item) => rankCard(item.def, item.rows)), none);
  byId('infinite-section').hidden = infinite.length === 0;
  fillGrid('infinite-grid', infinite.map((item) => rankCard(item.def, item.rows)), none);
}

/* ---------- Highlight the nav link of the section on screen ---------- */

function watchSections() {
  if (!('IntersectionObserver' in window)) return;
  const links = document.querySelectorAll('.hx-nav .nav-link');
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      links.forEach((link) => {
        const here = link.getAttribute('href') === '#' + entry.target.id;
        link.classList.toggle('active', here);
        if (here) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
      });
    });
  }, { rootMargin: '-35% 0px -60% 0px' });
  document.querySelectorAll('main section[id]').forEach((section) => observer.observe(section));
}

/* ---------- Start ---------- */

async function start() {
  watchSections();
  try {
    const response = await fetch(DATA_URL, { cache: 'no-cache', credentials: 'omit' });
    if (!response.ok) throw new Error('Request failed: ' + response.status);
    const data = cleanData(await response.json());
    try {
      const sheet = await loadSheet();
      if (sheet) {
        data.players = sheet.players;
        if (!Number.isNaN(sheet.newest)) data.updated = new Date(sheet.newest).toISOString().slice(0, 10);
      }
    } catch (sheetError) {
      /* Sheet unreachable: keep any players listed in the JSON, otherwise say so */
      if (data.players.length === 0) byId('data-error').hidden = false;
    }
    renderSeason(data.season);
    renderUpdated(data.updated);
    const awards = rankedList(data.players, AWARDS);
    const records = rankedList(data.players, RECORDS);
    const infinite = rankedList(data.players, INFINITE);
    renderTotals(data.players, data.goal);
    renderSpotlight(awards);
    renderEvents(data.events);
    renderRankings(awards, records, infinite);
  } catch (error) {
    byId('data-error').hidden = false;
  } finally {
    const loader = byId('hx-loader');
    if (loader) loader.hidden = true;
  }
}

start();
