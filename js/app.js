'use strict';

/* The Fortnite Hideout: page logic.
   1. Load data/players.json
   2. Check every value (never trust the file blindly)
   3. Work out the rankings and build the page
   All text is added with textContent, never as HTML, so nothing in the
   file can inject code into the page. */

const DATA_URL = 'data/players.json';
const MAX_PLAYERS = 100;
const MAX_EVENTS = 12;
const DEFAULT_COLOUR = '#4d6d8c';

/* ---------- What the community goal can count (set "metric" in the JSON) ---------- */

const GOAL_METRICS = {
  crownWins: { field: 'crownWins', unit: 'Crown Wins', note: "Counts all players' combined Crown Wins (wins while holding the Crown)" },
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

const AWARDS = [
  { title: 'Crown Hog',     label: 'Win %',           unit: 'pts',   best: 'high', value: (p) => percent(p.wins, p.matches),   show: (v) => v + '%' },
  { title: 'Survivor',      label: 'Top 10 %',        unit: 'pts',   best: 'high', value: (p) => percent(p.top10, p.matches),  show: (v) => v + '%' },
  { title: 'Menace',        label: 'Avg elims',       unit: 'elims', best: 'high', value: (p) => p.avgElims,                    show: (v) => String(v) },
  { title: 'Closer',        label: 'Wins ÷ Top 10',   unit: 'pts',   best: 'high', value: (p) => percent(p.wins, p.top10),     show: (v) => v + '%' },
  { title: 'Lobby Greeter', label: 'Lowest Top 25 %', unit: 'pts',   best: 'low',  value: (p) => percent(p.top25, p.matches),  show: (v) => v + '%' }
];

const RECORDS = [
  { title: 'Crown Wins',         label: 'Wins with the Crown', unit: 'wins', best: 'high', value: (p) => p.crownWins, show: formatNumber },
  { title: 'Victory Royales',    label: 'Total wins',    unit: 'wins',    best: 'high', value: (p) => p.wins,    show: formatNumber },
  { title: 'Total eliminations', label: 'Total elims',   unit: 'elims',   best: 'high', value: (p) => p.elims,   show: formatNumber },
  { title: 'Matches played',     label: 'Total matches', unit: 'matches', best: 'high', value: (p) => p.matches, show: formatNumber },
  { title: 'Season level',       label: 'Season level',  unit: 'levels',  best: 'high', value: (p) => p.level,   show: formatNumber }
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
    crownWins: cleanNumber(raw.crownWins),
    top10: cleanNumber(raw.top10),
    top25: cleanNumber(raw.top25),
    matches: cleanNumber(raw.matches),
    avgElims: cleanNumber(raw.avgElims),
    elims: cleanNumber(raw.elims),
    level: cleanNumber(raw.seasonLevel)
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
    metric: Object.prototype.hasOwnProperty.call(GOAL_METRICS, goal.metric) ? goal.metric : 'crownWins',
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
    updated: /^\d{4}-\d{2}-\d{2}$/.test(raw.updated) ? raw.updated : ''
  };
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

function gapText(leaderValue, value, def) {
  return round1(Math.abs(leaderValue - value)) + ' ' + def.unit;
}

/* ---------- Building pieces of the page ---------- */

function avatar(player, size) {
  const icon = make('span', 'hx-avatar ' + size, Array.from(player.name)[0].toUpperCase());
  icon.style.backgroundColor = player.colour;
  icon.setAttribute('aria-hidden', 'true');
  return icon;
}

function leaderRow(row, valueText, size) {
  const wrap = make('div', 'd-flex align-items-center gap-3 mt-3');
  wrap.append(avatar(row.player, size));
  const text = make('div');
  text.append(make('div', 'h4 mb-0 text-break', row.player.name));
  text.append(make('div', 'fs-5 fw-semibold hx-value', valueText));
  wrap.append(text);
  return wrap;
}

function catchingUp(rows, def) {
  const line = make('div', 'd-flex align-items-center gap-2 mt-3 small text-secondary');
  line.append(avatar(rows[1].player, 'sm'));
  const text = make('span');
  text.append(make('strong', 'text-body', rows[1].player.name));
  text.append(' is catching up, ');
  text.append(make('span', 'fw-semibold hx-gold', gapText(rows[0].value, rows[1].value, def)));
  text.append(' behind');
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
    const behind = index === 0 ? 'Leading' : gapText(rows[0].value, row.value, def) + ' behind';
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

/* ---------- Page sections ---------- */

function renderTotals(players, goal) {
  /* Each total shows only if at least one player has that stat */
  let anyTotal = false;
  ['crownWins', 'wins', 'elims', 'matches'].forEach((field) => {
    const total = totalOf(players, field);
    byId('stat-' + field).hidden = total === null;
    if (total !== null) {
      byId('total-' + field).textContent = formatNumber(total);
      anyTotal = true;
    }
  });
  byId('totals-row').hidden = !anyTotal;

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

function renderRankings(awards, records) {
  const none = 'No stats have been submitted yet.';
  fillGrid('leads-grid', awards.slice(0, 4).map((item) => leadCard(item.def, item.rows)), none);
  fillGrid('awards-grid', awards.map((item) => rankCard(item.def, item.rows)), none);
  fillGrid('records-grid', records.map((item) => rankCard(item.def, item.rows)), none);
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
    renderUpdated(data.updated);
    const awards = rankedList(data.players, AWARDS);
    const records = rankedList(data.players, RECORDS);
    renderTotals(data.players, data.goal);
    renderSpotlight(awards);
    renderEvents(data.events);
    renderRankings(awards, records);
  } catch (error) {
    byId('data-error').hidden = false;
  }
}

start();
