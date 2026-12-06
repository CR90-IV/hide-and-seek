import { questionsData, renamedQuestions } from '../questions-data.js';

/* ---------- Data ---------- */
const CATS = Object.entries(questionsData).map(([key, c]) => ({ key, ...c, name: cap(c.title) }));
/* {thing} in a fill line is the thing the question names, so the label and the message use the same words */
const THING = {
  matching: q => (q.question.match(/^Is your (.+) the same as mine\?$/) || [])[1],
  measuring: q => { const m = q.question.match(/further from (an? |the )?(.+)\?$/); return m && ((m[1] || '').trim() === 'the' ? 'the ' : 'the nearest ') + m[2]; },
  tentacle: q => { const m = q.question.match(/^Of all the (.+?) of me,/); return m && `${m[1]} of me`; }
};
const Q = new Map();
for (const c of CATS) for (const g of c.questions) for (const it of g.items) {
  const q = { key: `${c.key}:${it.title}`, cat: c, group: g.subcategory || '', ...it, hints: { ...c.hints, ...it.hints },
    answer: it.answer || c.answer, fill: it.fill ?? c.fill ?? '', rules: c.rules || [],
    minutes: parseInt(c.time, 10) };
  const thing = THING[c.key]?.(q) || 'answer';
  q.fill = q.fill.replace('{thing}', thing).replace('{Thing}', upper1(thing));
  Q.set(q.key, q);
}
const ANSWERS = {
  matching: ['Yes', 'No'], radar: ['Yes', 'No'], measuring: ['Closer', 'Further'],
  thermometer: ['Hotter', 'Colder'], photo: ['Photo received', 'Cannot answer'], tentacle: ['Out of range']
};
/* What each kind of gap needs: hint text and keyboard. Items can override the hint. */
const GAP = {
  number: { mode: 'decimal' },
  distance: { hint: 'For example, 450m or 1.2km.' },
  place: { hint: 'Use where you are now, or type a station, street or postcode.' },
  list: { hint: 'Separate each place with a comma.' }
};

/* ---------- State ---------- */
const STORE = 'hs-game';
const blank = () => ({ asked: {}, log: [], waiting: null, thermo: null });
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
/* Old keys are "MATCHING:Title". New keys are "matching:Title". Titles that changed are mapped. */
function newKey(oldKey) {
  const k = renamedQuestions[oldKey] || oldKey;
  const i = k.indexOf(':');
  const key = `${k.slice(0, i).toLowerCase()}:${k.slice(i + 1)}`;
  return Q.has(key) ? key : null;
}
/* Saved games from the old app (before this design) move across once */
function fromOldApp() {
  const used = read('usedQuestions'), hist = read('questionHistory');
  if (!Array.isArray(used) && !Array.isArray(hist)) return null;
  const s = blank();
  (used || []).forEach(k => { const n = newKey(k); if (n) s.asked[n] = true; });
  (hist || []).forEach(h => { const n = newKey(`${h.category}:${h.title}`);
    if (n) s.log.push({ key: n, title: Q.get(n).title, values: {}, sentAt: Date.parse(h.timestamp) || Date.now(), answer: null }); });
  return s;
}
let S = { ...blank(), ...(read(STORE) || fromOldApp() || {}) };
/* Keep saved games working when a question title changes */
for (const [k, v] of Object.entries(S.asked)) { const n = newKey(k.replace(/^[a-z]+/, m => m.toUpperCase())); if (n && n !== k) { delete S.asked[k]; S.asked[n] = v; } }
S.log.forEach(e => { const n = newKey(e.key.replace(/^[a-z]+/, m => m.toUpperCase())); if (n) { e.key = n; e.title = Q.get(n).title; } });
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) {} };
save();
const DRAFT = {}; // what you typed, kept while you move around the app

/* ---------- Helpers ---------- */
function cap(t) { return t.charAt(0) + t.slice(1).toLowerCase(); }
function upper1(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
/* GOV.UK style: 9:05am, 2:30pm */
const clock = t => { const d = new Date(t), h = d.getHours(); return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}${h < 12 ? 'am' : 'pm'}`; };
const mmss = ms => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const plain = html => { const d = document.createElement('div'); d.innerHTML = html; d.querySelectorAll('a').forEach(a => a.replaceWith(`${a.textContent}: ${a.href}`)); return d.textContent; };
const $ = s => document.querySelector(s);
const SVG = {
  arrow_back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  content_copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  send: '<path d="M4 12l16-8-6 16-3-7z"/><path d="M11 13l9-9"/>',
  location_on: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  my_location: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'
};
const icon = (name, cls = '') => SVG[name]
  ? `<svg class="sv ${cls}" viewBox="0 0 24 24" aria-hidden="true">${SVG[name]}</svg>`
  : `<span class="ic ${cls}" aria-hidden="true">${name}</span>`;
const catVars = c => `--cat:${c.color};--cat-on:${c.textColor}`;
const lastEntry = key => [...S.log].reverse().find(e => e.key === key);

/* ---------- The message ---------- */
/* The lines with gaps. Each [word] is one gap. The text before the colon is the field label. */
const gapLines = (q, mode) => mode === 'start' ? ['Our start point: [place]'] : [q.question, ...(q.fill ? q.fill.split('\n') : [])];
function gaps(q, lines) {
  const out = [];
  lines.forEach((line, li) => {
    const found = [...line.matchAll(/\[([^\]]+)\]/g)];
    const prefix = (line.match(/^([^:\[]+):/) || [])[1];
    found.forEach((m, k) => { const word = m[1].replace(/\?$/, ''); out.push({ id: `${li}-${k}`, li, word,
      optional: m[1].endsWith('?'), label: prefix ? prefix.trim() : `The ${word}`,
      hint: q.hints?.[word] ?? GAP[word]?.hint ?? '', mode: GAP[word]?.mode || 'text' }); });
  });
  return out;
}
/* "Enter your nearest bus stop", from the label "My nearest bus stop" */
function errorText(f) {
  let p = f.label.replace(/^(My|Our) /, 'your ').replace(/\bmy\b/g, 'your').replace(/ of me$/, ' of you');
  if (!/^your /.test(p)) p = 'the ' + p.replace(/^The /, '').replace(/^./, ch => ch.toLowerCase());
  return `Enter ${p}`;
}
/* The message as parts: title, the lines you fill in, then the fixed lines (notes, rules, time) */
function model(q, mode) {
  const lines = gapLines(q, mode);
  if (mode === 'start') return { title: `${q.cat.name}: ${q.title} (start)`,
    body: [{ text: `We are starting a ${q.title} thermometer.` }, { text: lines[0], li: 0 }],
    extra: ['', '_You do not need to answer yet._'] };
  const notes = [q.note, ...q.rules].filter(Boolean).map(n => `_${plain(n)}_`);
  return { title: `${q.cat.name}: ${q.title}`, body: lines.map((text, li) => ({ text, li })),
    extra: [...(notes.length ? ['', ...notes] : []), '', `Answer within ${q.cat.time}: ${q.answer}.`, q.cat.reward] };
}
const val = (values, li, k) => (values[`${li}-${k}`] || '').trim();
/* A location from the phone is kept as "lat,lng ±metres". In the message it becomes a map link that opens in a map app. */
const COORDS = /^(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)(?:\s*±(\d+)m)?$/;
const asLoc = v => { const m = String(v).match(COORDS); return m && { lat: m[1], lng: m[2], acc: m[3], url: `https://maps.google.com/?q=${m[1]},${m[2]}` }; };
const sendVal = v => { const l = asLoc(v); return l ? `${l.url}${l.acc ? ` (within ${l.acc}m)` : ''}` : v; };
const showVal = v => asLoc(v) ? 'Shared location' : v;
/* A line whose gaps are all optional and empty is left out */
const skipLine = (l, values) => { if (l.li === undefined) return false;
  const gs = [...l.text.matchAll(/\[([^\]]+)\]/g)]; return gs.length > 0 && gs.every((m, k) => m[1].endsWith('?') && !val(values, l.li, k)); };
function fillLine(l, values) { if (l.li === undefined) return l.text; let k = 0; return l.text.replace(/\[([^\]]+)\]/g, m => sendVal(val(values, l.li, k++)) || m); }
function message(q, values, mode) {
  const m = model(q, mode);
  return [`*${m.title}*`, ...m.body.filter(l => !skipLine(l, values)).map(l => fillLine(l, values)), ...m.extra].join('\n');
}
/* The same message as HTML for the bubble: gaps show as slots */
function lineHTML(l, values) {
  if (l.li === undefined) return esc(l.text);
  let k = 0, out = '', last = 0;
  for (const m of l.text.matchAll(/\[([^\]]+)\]/g)) {
    const v = val(values, l.li, k);
    out += esc(l.text.slice(last, m.index)) + (v ? `<mark class="slot" data-slot="${l.li}-${k}">${esc(sendVal(v))}</mark>` : `<span class="slot slot--empty" data-slot="${l.li}-${k}">${esc(m[1].replace(/\?$/, ''))}</span>`);
    last = m.index + m[0].length; k++;
  }
  return out + esc(l.text.slice(last));
}
const extraHTML = t => t === '' ? '<span class="bubble__gap"></span>' : /^_.*_$/.test(t) ? `<i>${esc(t.slice(1, -1))}</i>` : esc(t);

/* ---------- Top bar (the one sticky bar) ---------- */
function renderBar(route) {
  /* Header: provider in bold, service name in regular. It scrolls with the page. */
  $('#bar').innerHTML = `<a class="brand" href="#"><b>Hide and seek</b> <span>Questions</span></a>
    ${route.name !== 'log' ? `<a class="pill" href="#log">${icon('history')}<span class="pill__t">Log</span>${S.log.length ? ` <span class="pill__n">${S.log.length}</span>` : ''}</a>` : ''}`;
  /* Phase banner: the only thing that stays on screen, and only while you wait */
  const w = S.waiting && Q.get(S.waiting.key);
  $('#phase-shell').hidden = !w;
  if (!w) { $('#phase').innerHTML = ''; return; }
  const left = S.waiting.dueAt - Date.now();
  $('#phase').innerHTML = `<div class="phase phase--bar" role="status">
      <strong class="tag tag--coral">Waiting</strong>
      <span class="phase__text"><b>${esc(w.cat.name)} ${esc(w.title)}</b>
      <span class="num" id="due">Due ${clock(S.waiting.dueAt)} · ${left >= 0 ? `${mmss(left)} left` : `${mmss(-left)} late`}</span></span>
      <button class="btn btn--main btn--s" id="answer-btn" type="button">Answer</button></div>`;
}
const backLink = (href = '#', to = 'all question types') => `<a class="back" href="${href}">Back<span class="govuk-visually-hidden"> to ${esc(to)}</span></a>`;

/* ---------- Home: the six question types ---------- */
function renderHome() {
  const t = S.thermo && Q.get(S.thermo.key);
  const answered = S.log.filter(e => e.answer).slice(-3).reverse();
  return `
  <h1 class="h1">Ask a question</h1>
  <p class="lead">Choose a type of question. Fill in the gaps, then copy the message into your group chat.</p>
  ${t ? thermoBanner(t) : ''}
  <ul class="types">${CATS.map(c => {
    const items = [...Q.values()].filter(q => q.cat.key === c.key);
    const n = items.filter(q => S.asked[q.key]).length;
    return `<li><a class="type" href="#${c.key}" style="${catVars(c)}">
      <span class="type__top">${icon(c.icon, 'ic--l')}<span class="type__count num">${n}/${items.length}</span></span>
      <b class="type__name">${esc(c.name)}</b>
      <span class="type__pattern">${esc(c.description)}</span>
      <span class="type__meta">${esc(c.badges[1])} · ${esc(c.badges[2])}</span></a></li>`;
  }).join('')}</ul>
  <h2 class="h2">Latest answers</h2>
  ${answered.length ? `<ul class="list">${answered.map(logRow).join('')}</ul>
    <p><a class="textlink" href="#log">View all questions and answers</a></p>`
    : `<p class="empty">You do not have any answers yet.</p>`}`;
}

function thermoBanner(t) {
  return `<div class="phase" role="status"><strong class="tag tag--sky">Started</strong>
    <p class="phase__text">You started a ${esc(t.title)} thermometer at ${clock(S.thermo.startAt)}${asLoc(S.thermo.start) ? '' : ` from ${esc(S.thermo.start)}`}.
    <button class="textlink" type="button" data-open="${esc(t.key)}">Ask the question</button></p></div>`;
}

/* ---------- One question type ---------- */
function renderCat(c) {
  const groups = c.questions.map(g => {
    const rows = g.items.map(it => {
      const q = Q.get(`${c.key}:${it.title}`);
      const e = lastEntry(q.key);
      const waiting = S.waiting?.key === q.key;
      const running = S.thermo?.key === q.key;
      const status = waiting ? `<strong class="tag tag--coral">Waiting</strong>`
        : running ? `<strong class="tag tag--sky">Started</strong>`
        : S.asked[q.key] ? (e?.answer ? `<strong class="tag tag--ink">${esc(e.answer)}</strong>` : `<strong class="tag">Asked</strong>`) : '';
      return `<li><button class="row${S.asked[q.key] && !waiting ? ' is-asked' : ''}" type="button" data-open="${esc(q.key)}">
        <span class="tile">${icon(it.icon)}</span>
        <span class="grow"><b>${esc(it.title)}</b><span class="muted">${esc(it.question)}</span></span>${status}</button></li>`;
    }).join('');
    return `${g.subcategory ? `<h3 class="h3">${esc(g.subcategory)}</h3>` : ''}<ul class="list" style="${catVars(c)}">${rows}</ul>`;
  }).join('');
  return `
  ${backLink()}
  <div class="band" style="${catVars(c)}">
    <h1 class="band__title">${icon(c.icon, 'ic--l')}${esc(c.name)}</h1>
    <p class="band__pattern">${esc(c.description)}</p>
    <p class="band__meta">${c.badges.map(esc).join(' · ')}</p>
  </div>
  ${c.key === 'thermometer' && S.thermo ? thermoBanner(Q.get(S.thermo.key)) : ''}
  ${c.seekerNote ? `<div class="inset" style="${catVars(c)}">${esc(c.seekerNote)}</div>` : ''}
  ${c.rules?.length ? `<details class="details" style="${catVars(c)}"><summary class="details__summary"><span class="details__text">Rules for the hider</span></summary>
    <div class="details__body"><ul>${c.rules.map(r => `<li>${esc(r)}</li>`).join('')}</ul><p class="muted">These rules are added to every message.</p></div></details>` : ''}
  ${groups}`;
}

/* ---------- Log ---------- */
function logRow(e) {
  const q = Q.get(e.key);
  const vals = Object.values(e.values || {}).filter(Boolean);
  return `<li class="logrow" style="${q ? catVars(q.cat) : ''}">
    <time class="num">${clock(e.sentAt)}</time>
    <span class="tile tile--s">${icon(q?.icon || 'help')}</span>
    <span class="grow"><b>${esc(q ? q.cat.name : '')} ${esc(e.title)}</b>
      ${vals.length ? `<span class="muted">You sent: ${vals.map(v => esc(showVal(v))).join(' · ')}</span>` : ''}</span>
    <span class="answer${e.answer ? '' : ' answer--none'}">${e.answer ? esc(e.answer) : 'No answer yet'}</span></li>`;
}
function renderLog() {
  return `${backLink()}<h1 class="h1">Log</h1>
  <p class="lead">Questions you have sent, newest first.</p>
  ${S.log.length ? `<ul class="list">${[...S.log].reverse().map(logRow).join('')}</ul>` : `<p class="empty">You have not sent any questions yet.</p>`}
  <h2 class="h2">Start a new game</h2>
  <div class="warning"><span class="warning__icon" aria-hidden="true">!</span>
    <strong class="warning__text"><span class="govuk-visually-hidden">Warning: </span>This deletes the log and marks every question as not asked.</strong></div>
  <div id="reset-area"><button class="btn btn--danger" type="button" id="reset">Reset game</button></div>`;
}

/* ---------- Question page: fill in the gaps, then copy ---------- */
let page = null; // the question page now on screen
let showAll = false;
function renderQuestion(q) {
  const isThermo = q.cat.key === 'thermometer';
  const mode = isThermo && S.thermo?.key !== q.key ? 'start' : 'ask';
  const fields = gaps(q, gapLines(q, mode));
  const dk = `${q.key}|${mode}`;
  const values = DRAFT[dk] ||= {};
  if (isThermo && mode === 'ask' && !values['1-0']) values['1-0'] = S.thermo.start;
  const otherThermo = isThermo && mode === 'start' && S.thermo;
  const blocked = mode === 'ask' && S.waiting && S.waiting.key !== q.key;
  const locked = !!(blocked || otherThermo);
  page = { q, mode, fields, values, locked, shown: false, dk };
  const e = lastEntry(q.key);
  const m = model(q, mode);
  return `
  ${backLink(`#${q.cat.key}`, `${q.cat.name} questions`)}
  <div class="qpage" style="${catVars(q.cat)}">
    <span class="caption"><span class="caption__dot"></span>${esc(q.cat.name)} · ${esc(q.title)}${mode === 'start' ? ' · start' : ''}</span>
    <h1 class="h1 h1--q" tabindex="-1">${esc(mode === 'start' ? `Start a ${q.title} thermometer` : q.question.replace(/\[([^\]]+)\]/g, '___'))}</h1>
    ${mode === 'start' ? `<p class="lead">Send the hider your start point. They do not need to answer yet.</p>` : ''}
    ${q.note && mode === 'ask' ? `<p class="muted">${q.note}</p>` : ''}
    ${S.asked[q.key] && S.waiting?.key !== q.key ? `<p class="note note--done">You asked this ${e ? `at ${clock(e.sentAt)}` : 'earlier'}.${e?.answer ? ` The answer was: ${esc(e.answer)}.` : ''} <button class="textlink" type="button" id="unask">Mark as not asked</button></p>` : ''}
    ${blocked ? `<p class="note note--wait">You are waiting for an answer to ${esc(Q.get(S.waiting.key).cat.name)} ${esc(Q.get(S.waiting.key).title)}. You can only ask 1 question at a time.</p>` : ''}
    ${otherThermo ? `<p class="note note--wait">You have already started a ${esc(Q.get(S.thermo.key).title)} thermometer. Ask that question before you start another.</p>` : ''}
    ${locked ? '' : `
    <div class="error-summary" id="error-summary" tabindex="-1" hidden></div>
    ${fields.length ? `<div class="fields">${fields.map((f, i) => fieldHTML(f, i, fields.length, values)).join('')}</div>` : ''}
    <h2 class="h2 h2--s" id="msg-h">Your message</h2>
    <div class="bubble" aria-labelledby="msg-h">
      <p class="bubble__title">${esc(m.title)}</p>
      <div id="bubble-body"></div>
      ${m.extra.length ? `<div class="bubble__more" id="bubble-more" ${showAll ? '' : 'hidden'}>${m.extra.map(t => `<p>${extraHTML(t)}</p>`).join('')}</div>
      <button class="bubble__toggle" type="button" id="more-btn" aria-expanded="${showAll}" aria-controls="bubble-more">${showAll ? 'Show less' : `Show ${m.extra.filter(Boolean).length} more lines`}</button>` : ''}
    </div>
    <button class="btn btn--main btn--block" type="button" id="copy">${icon('content_copy')}Copy message</button>
    <p class="muted">Paste it into your group chat. ${mode === 'start' ? 'The hider does not need to answer.' : `The hider has ${esc(q.cat.time)} to answer.`}</p>`}
  </div>`;
}
function fieldHTML(f, i, n, values) {
  const v = values[f.id] || '';
  const loc = f.word === 'place' && asLoc(v);
  const input = `<input id="f-${f.id}" data-f="${f.id}" type="${loc ? 'hidden' : 'text'}" inputmode="${f.mode}" autocomplete="off" autocapitalize="${f.mode === 'text' ? 'words' : 'off'}"
          enterkeyhint="${i < n - 1 ? 'next' : 'done'}" ${f.hint ? `aria-describedby="h-${f.id}"` : ''} value="${esc(v)}">`;
  return `
      <div class="field" id="g-${f.id}">
        <label for="f-${f.id}">${esc(f.label)}${f.optional ? ' <span class="opt">(optional)</span>' : ''}</label>
        ${f.hint ? `<p class="hint" id="h-${f.id}">${esc(f.hint)}</p>` : ''}
        <p class="field__error" id="e-${f.id}" hidden></p>
        ${loc ? `<div class="loc" id="loc-${f.id}" tabindex="-1">
            ${icon('location_on')}
            <span class="grow"><b>Location from your phone</b><span class="muted">${loc.acc ? `Within ${esc(loc.acc)}m · ` : ''}<a href="${esc(loc.url)}" target="_blank" rel="noopener">View map</a></span></span>
            <button class="textlink" type="button" data-unloc="${f.id}">Remove<span class="govuk-visually-hidden"> location</span></button>
          </div>${input}`
        : f.word === 'place' ? `<button class="btn btn--loc" type="button" data-loc="${f.id}">${icon('my_location')}Use my location</button>
          <p class="hint hint--msg" id="m-${f.id}" role="status"></p>
          <span class="or">Or type a place</span>${input}`
        : input}
      </div>`;
}
/* Ask the phone where it is. The hider gets a map link. */
function useLocation(id) {
  const b = document.querySelector(`[data-loc="${id}"]`), msg = $(`#m-${id}`);
  const fail = t => { b.classList.remove('is-busy'); b.lastChild.textContent = 'Use my location'; msg.textContent = t; };
  if (!navigator.geolocation) return fail('This browser cannot find your location. Type a place instead.');
  b.classList.add('is-busy'); b.lastChild.textContent = 'Finding your location…'; msg.textContent = '';
  navigator.geolocation.getCurrentPosition(p => {
    if (!page) return;
    page.values[id] = `${p.coords.latitude.toFixed(5)},${p.coords.longitude.toFixed(5)} ±${Math.max(1, Math.round(p.coords.accuracy))}m`;
    render(); $(`#loc-${id}`)?.focus({ preventScroll: true });
  }, e => fail(e.code === 1 ? 'Location is turned off for this page. Type a place instead.' : 'We could not find your location. Type a place instead.'),
  { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
}
function updateQuestion() {
  const c = page; if (!c || c.locked) return;
  document.querySelectorAll('[data-f]').forEach(i => { c.values[i.dataset.f] = i.value; });
  $('#bubble-body').innerHTML = model(c.q, c.mode).body.filter(l => !skipLine(l, c.values)).map(l => `<p>${lineHTML(l, c.values)}</p>`).join('');
  if (c.shown) showErrors(false);
}
/* GOV.UK error pattern: a summary at the top, a message on each field. Returns true if all gaps are filled. */
function showErrors(move = true) {
  const c = page;
  const missing = c.fields.filter(f => !f.optional && !(c.values[f.id] || '').trim());
  c.shown = missing.length > 0 || c.shown;
  c.fields.forEach(f => {
    const bad = missing.includes(f);
    $(`#g-${f.id}`).classList.toggle('field--error', bad);
    const m = $(`#e-${f.id}`); m.hidden = !bad;
    m.innerHTML = bad ? `<span class="govuk-visually-hidden">Error: </span>${esc(errorText(f))}` : '';
    $(`#f-${f.id}`).setAttribute('aria-describedby', [f.hint && `h-${f.id}`, bad && `e-${f.id}`].filter(Boolean).join(' '));
  });
  const box = $('#error-summary');
  box.hidden = !missing.length;
  box.innerHTML = missing.length ? `<h2 class="error-summary__title">There is a problem</h2>
    <ul>${missing.map(f => `<li><a href="#f-${f.id}" data-focus="f-${f.id}">${esc(errorText(f))}</a></li>`).join('')}</ul>` : '';
  if (missing.length && move) { box.scrollIntoView({ block: 'start' }); box.focus({ preventScroll: true }); }
  return !missing.length;
}
function copyMessage() {
  const c = page; if (!c || c.locked) return;
  updateQuestion();
  if (!showErrors()) return;
  navigator.clipboard.writeText(message(c.q, c.values, c.mode)).then(copied, () => flash('The message did not copy. Try again.'));
}
function copied() {
  const c = page; if (!c) return;
  const now = Date.now();
  if (c.mode === 'start') {
    S.thermo = { key: c.q.key, start: c.values['0-0'].trim(), startAt: now };
  } else {
    const values = Object.fromEntries(c.fields.map(f => [f.label, (c.values[f.id] || '').trim()]));
    S.waiting = { key: c.q.key, sentAt: now, dueAt: now + c.q.minutes * 60000 };
    S.asked[c.q.key] = true;
    S.log.push({ key: c.q.key, title: c.q.title, values, sentAt: now, answer: null });
    if (S.thermo?.key === c.q.key) S.thermo = null;
  }
  delete DRAFT[c.dk];
  save();
  goBack(`#${c.q.cat.key}`);
  flash('Copied. Paste it into your group chat.');
}

/* ---------- Answer sheet (the only bottom sheet) ---------- */
function closeSheet() {
  const d = $('#sheet'); d.classList.remove('open'); document.body.classList.remove('locked');
  setTimeout(() => { d.hidden = true; }, 180);
}
function openAnswer() {
  const q = Q.get(S.waiting.key);
  const opts = [...ANSWERS[q.cat.key]];
  if (q.title === 'Sea level') opts.push('Too close to tell');
  $('#sheet-body').innerHTML = `
    <div class="sheet__head" style="${catVars(q.cat)}">
      <span class="tile">${icon(q.icon)}</span>
      <div class="grow"><span class="kicker">Log the answer</span><h2 class="h2 m0">${esc(q.cat.name)} ${esc(q.title)}</h2></div>
      <button class="x" type="button" data-close aria-label="Close">${icon('close')}</button>
    </div>
    <p class="sheet__q">${esc(q.question)}</p>
    ${q.cat.key === 'tentacle' ? `<div class="fields"><label class="field"><span>Place the hider named</span><input id="place" type="text" autocomplete="off"></label></div>
      <button class="btn btn--main btn--block" type="button" id="place-save">Save answer</button>` : ''}
    <div class="answers">${opts.map(a => `<button class="ans" type="button" data-answer="${esc(a)}">${esc(a)}</button>`).join('')}</div>
    <p class="muted">The hider can now ${esc(q.cat.reward.replace(/^Then /, ''))}</p>
    <div class="sheet__foot"><button class="textlink" type="button" id="cancel-q">Cancel this question</button><span class="muted">Use this if you did not send the message.</span></div>`;
  const d = $('#sheet'); d.hidden = false; document.body.classList.add('locked');
  requestAnimationFrame(() => d.classList.add('open'));
  d.querySelector('.ans, input').focus({ preventScroll: true });
}
function answer(a) {
  const e = [...S.log].reverse().find(x => x.key === S.waiting.key && !x.answer);
  if (e) { e.answer = a; e.answeredAt = Date.now(); }
  S.waiting = null; save(); closeSheet(); render(); flash(`Answer saved: ${a}`);
}

/* ---------- Short message (only for confirmations) ---------- */
let flashT;
function flash(t) { const f = $('#flash'); f.textContent = t; f.hidden = false; clearTimeout(flashT); flashT = setTimeout(() => { f.hidden = true; }, 2200); }

/* ---------- Router and events ---------- */
function route() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (h === 'log') return { name: 'log' };
  if (h.startsWith('q/') && Q.get(h.slice(2))) return { name: 'q', q: Q.get(h.slice(2)) };
  const cat = CATS.find(c => c.key === h);
  return cat ? { name: 'cat', cat } : { name: 'home' };
}
let lastRoute = '', moves = 0;
function render() {
  const r = route();
  renderBar(r);
  if (r.name !== 'q') page = null;
  $('#main').innerHTML = r.name === 'q' ? renderQuestion(r.q) : r.name === 'cat' ? renderCat(r.cat) : r.name === 'log' ? renderLog() : renderHome();
  if (r.name === 'q') updateQuestion();
  const id = r.name + (r.cat?.key || r.q?.key || '');
  if (id !== lastRoute) {
    const first = !lastRoute;
    window.scrollTo(0, 0); lastRoute = id;
    $('#main').classList.toggle('slide-in', r.name === 'q' && !first);
    /* Move focus to the heading for screen readers. A heading does not open the keyboard. */
    if (!first) $('#main h1')?.focus({ preventScroll: true });
  }
}
const goBack = fallback => { if (moves > 0) history.back(); else location.hash = fallback; };
addEventListener('hashchange', () => { moves++; render(); });
document.addEventListener('click', ev => {
  const t = ev.target;
  const open = t.closest('[data-open]'); if (open) { location.hash = `q/${encodeURIComponent(open.dataset.open)}`; return; }
  const back = t.closest('.back'); if (back) { ev.preventDefault(); goBack(back.getAttribute('href')); return; }
  if (t.closest('[data-close]') || t.id === 'sheet') { closeSheet(); return; }
  if (t.closest('#answer-btn')) { openAnswer(); return; }
  const ans = t.closest('[data-answer]'); if (ans) { answer(ans.dataset.answer); return; }
  if (t.closest('#place-save')) { const v = $('#place').value.trim(); if (v) answer(v); else $('#place').focus(); return; }
  if (t.closest('#cancel-q')) {
    const k = S.waiting.key; const i = S.log.findLastIndex(x => x.key === k && !x.answer);
    if (i > -1) S.log.splice(i, 1); delete S.asked[k]; S.waiting = null; save(); closeSheet(); render(); flash('Question cancelled'); return;
  }
  if (t.closest('#unask')) { delete S.asked[page.q.key]; save(); render(); return; }
  if (t.closest('#more-btn')) {
    showAll = !showAll; $('#bubble-more').hidden = !showAll;
    const b = $('#more-btn'); b.setAttribute('aria-expanded', showAll);
    b.textContent = showAll ? 'Show less' : `Show ${model(page.q, page.mode).extra.filter(Boolean).length} more lines`; return;
  }
  const jump = t.closest('[data-focus]'); if (jump) { ev.preventDefault(); $('#' + jump.dataset.focus).focus(); return; }
  const slot = t.closest('[data-slot]'); if (slot) { $(`#f-${slot.dataset.slot}`)?.focus(); return; }
  if (t.closest('#copy')) { copyMessage(); return; }
  const loc = t.closest('[data-loc]'); if (loc) { if (!loc.classList.contains('is-busy')) useLocation(loc.dataset.loc); return; }
  const unloc = t.closest('[data-unloc]'); if (unloc) { const id = unloc.dataset.unloc; page.values[id] = ''; render(); $(`[data-loc="${id}"]`)?.focus(); return; }
  if (t.closest('#reset')) {
    $('#reset-area').innerHTML = `<div class="confirm"><p><b>Are you sure you want to reset the game?</b> You cannot undo this.</p>
      <button class="btn btn--ink" type="button" id="reset-yes">Yes, reset the game</button> <button class="btn" type="button" id="reset-no">Cancel</button></div>`;
    $('#reset-no').focus(); return;
  }
  if (t.closest('#reset-yes')) { S = blank(); save(); render(); flash('New game started'); return; }
  if (t.closest('#reset-no')) { render(); return; }
});
document.addEventListener('input', ev => { if (ev.target.matches('[data-f]')) updateQuestion(); });
/* Enter on the keyboard: go to the next gap, or copy from the last one */
document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape' && !$('#sheet').hidden) { closeSheet(); return; }
  if (ev.key === 'Enter' && ev.target.matches('[data-f]') && !ev.isComposing) {
    ev.preventDefault();
    const all = [...document.querySelectorAll('[data-f]')]; const i = all.indexOf(ev.target);
    if (i < all.length - 1) all[i + 1].focus(); else { ev.target.blur(); copyMessage(); }
  }
});
setInterval(() => { if (S.waiting) { const el = $('#due'); if (el) { const left = S.waiting.dueAt - Date.now(); el.textContent = `Due ${clock(S.waiting.dueAt)} · ${left >= 0 ? `${mmss(left)} left` : `${mmss(-left)} late`}`; } } }, 1000);
render();
