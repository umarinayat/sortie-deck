// Little animated scenes for a working agent's card: what that kind of agent looks like at work.
// A tester clicks through a web page and catches a bug, a data agent scans rows beside a database,
// a writer fills a page, an ops agent watches logs scroll by, anyone else reads code.
// Markup only: every bit of motion is CSS in deck.css. The lines under a scene are the character's
// own commentary, not a status: the real step is shown under the scene, from the agent itself.

import { topicOf } from '/hooks/roster.js'

const esc = text =>
  String(text ?? '').replace(/[&<>"']/g, letter => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[letter])

const frame = (inner, isDark = false) => `<svg class="art${isDark ? ' dark' : ''}" viewBox="0 0 230 110" aria-hidden="true">
<rect class="win" x="1" y="1" width="228" height="108" rx="10"/>
<path class="winbar" d="M1 11a10 10 0 0 1 10-10h208a10 10 0 0 1 10 10v7H1z"/>
<circle cx="12" cy="9.5" r="2.6" fill="#ff6b6b"/><circle cx="21" cy="9.5" r="2.6" fill="#ffd43b"/><circle cx="30" cy="9.5" r="2.6" fill="#69db7c"/>
${inner}
</svg>`

const lens = (x, y) => `<g class="lens"><circle class="glass" cx="${x}" cy="${y}" r="11"/><path class="handle" d="M${x + 8} ${y + 8}l8 8"/></g>`

const ART = {
  // A web page: a button gets clicked, a field gets typed into, a bug gets caught, the checklist fills.
  testing: frame(`
<rect class="ink" x="12" y="27" width="70" height="7" rx="3.5"/>
<rect class="soft" x="12" y="41" width="118" height="5" rx="2.5"/>
<rect class="soft" x="12" y="51" width="96" height="5" rx="2.5"/>
<rect class="soft" x="12" y="61" width="108" height="5" rx="2.5"/>
<rect class="btn" x="12" y="78" width="44" height="16" rx="8"/>
<rect class="field" x="62" y="78" width="78" height="16" rx="5"/>
<rect class="typed" x="67" y="84" width="60" height="4" rx="2"/>
<rect class="box" x="158" y="28" width="11" height="11" rx="3"/><rect class="soft" x="175" y="31" width="42" height="5" rx="2.5"/>
<rect class="box" x="158" y="48" width="11" height="11" rx="3"/><rect class="soft" x="175" y="51" width="36" height="5" rx="2.5"/>
<rect class="box" x="158" y="68" width="11" height="11" rx="3"/><rect class="soft" x="175" y="71" width="40" height="5" rx="2.5"/>
<path class="tick t1" d="M160.5 33.5l2.5 2.5 4.5-5"/>
<path class="tick t2" d="M160.5 53.5l2.5 2.5 4.5-5"/>
<path class="tick t3" d="M160.5 73.5l2.5 2.5 4.5-5"/>
<g class="bug"><path d="M106 53l-3-2.5M106 61l-3 2.5M116 53l3-2.5M116 61l3 2.5M108 52l-1-3M114 52l1-3"/><ellipse cx="111" cy="57" rx="5.5" ry="4.2"/></g>
<circle class="catch" cx="111" cy="57" r="11"/>
${lens(30, 50)}
<path class="cursor" d="M0 0v13l3.6-3.3 2.7 5.8 2.3-1.1-2.7-5.6 5-.3z"/>`),

  // A table: a highlight walks down the rows while little queries hop over to the database.
  data: frame(`
<rect class="ink" x="12" y="26" width="140" height="8" rx="3"/>
<rect class="soft" x="12" y="40" width="140" height="7" rx="3"/>
<rect class="soft" x="12" y="52" width="140" height="7" rx="3"/>
<rect class="soft" x="12" y="64" width="140" height="7" rx="3"/>
<rect class="soft" x="12" y="76" width="140" height="7" rx="3"/>
<rect class="soft" x="12" y="88" width="140" height="7" rx="3"/>
<path class="sep" d="M58 26v69M104 26v69"/>
<rect class="scanrow" x="9" y="37" width="146" height="13" rx="4"/>
<g class="db"><path class="db-body" d="M172 34v44a22 7 0 0 0 44 0V34"/><ellipse class="db-top" cx="194" cy="34" rx="22" ry="7"/><path class="db-band" d="M172 49a22 7 0 0 0 44 0M172 63a22 7 0 0 0 44 0"/></g>
<circle class="packet p1" cx="156" cy="56" r="2.6"/><circle class="packet p2" cx="156" cy="56" r="2.6"/><circle class="packet p3" cx="156" cy="56" r="2.6"/>
${lens(34, 58)}`),

  // A page fills line by line behind a pencil, then joins the finished pile with a tick.
  docs: frame(`
<rect class="paper" x="14" y="25" width="128" height="78" rx="4"/>
<rect class="line l1" x="24" y="35" width="96" height="4" rx="2"/>
<rect class="line l2" x="24" y="45" width="104" height="4" rx="2"/>
<rect class="line l3" x="24" y="55" width="88" height="4" rx="2"/>
<rect class="line l4" x="24" y="65" width="100" height="4" rx="2"/>
<rect class="line l5" x="24" y="75" width="70" height="4" rx="2"/>
<rect class="line l6" x="24" y="85" width="92" height="4" rx="2"/>
<rect class="paper back" x="162" y="38" width="52" height="62" rx="3"/>
<rect class="paper" x="157" y="33" width="52" height="62" rx="3"/>
<path class="stamp" d="M170 63l7 7 14-15"/>
<g class="pencil"><path class="pencil-body" d="M0 0l3-9 13-13 6 6-13 13z"/><path class="pencil-tip" d="M0 0l3-9 6 6z"/></g>`),

  // A terminal: log lines scroll past, one turns red and gets flagged, a heartbeat keeps going.
  ops: frame(
    `
<svg x="8" y="22" width="214" height="62">
<g class="logs">
${[78, 120, 96, 140, 64, 110, 78, 120, 96, 140, 64, 110]
  .map((width, row) => `<rect class="${row % 6 === 3 ? 'err' : row % 3 === 0 ? 'warn' : 'ok'}" x="4" y="${4 + row * 10}" width="${width}" height="4" rx="2"/>`)
  .join('')}
</g>
</svg>
<polyline class="beat" points="8,98 40,98 48,90 56,104 64,94 72,98 120,98 128,88 136,106 144,96 152,98 222,98"/>
<g class="alert"><circle cx="206" cy="36" r="8"/><path d="M206 31v6M206 40v.5"/></g>`,
    true,
  ),

  // Code: a highlight steps through the lines while a question mark turns into an exclamation mark.
  code: frame(`
<rect class="kw" x="12" y="28" width="26" height="5" rx="2.5"/><rect class="soft" x="42" y="28" width="60" height="5" rx="2.5"/>
<rect class="soft" x="24" y="40" width="40" height="5" rx="2.5"/><rect class="str" x="68" y="40" width="50" height="5" rx="2.5"/>
<rect class="kw" x="24" y="52" width="18" height="5" rx="2.5"/><rect class="soft" x="46" y="52" width="80" height="5" rx="2.5"/>
<rect class="soft" x="36" y="64" width="56" height="5" rx="2.5"/><rect class="str" x="96" y="64" width="34" height="5" rx="2.5"/>
<rect class="kw" x="24" y="76" width="30" height="5" rx="2.5"/><rect class="soft" x="58" y="76" width="44" height="5" rx="2.5"/>
<rect class="soft" x="12" y="88" width="20" height="5" rx="2.5"/>
<rect class="hl" x="8" y="24" width="140" height="13" rx="4"/>
<g class="think"><circle cx="192" cy="54" r="16"/><path class="q" d="M187 49a5 5 0 1 1 7 4.5c-1.5.8-2 1.7-2 3.3M192 61v.5"/><path class="bang" d="M192 46v10M192 61v.5"/></g>
${lens(40, 54)}`),
}

// What the character mutters while it works. Flavour only.
const CAPTIONS = {
  testing: ['Poking every button', 'Typing odd things into forms', 'Squinting at the pixels', 'Comparing with production', 'Hunting for bugs'],
  data: ['Reading the query plan', 'Counting rows. Again.', 'Checking the joins', 'Eyeing the indexes', 'Comparing the totals'],
  docs: ['Picking the right words', 'Cutting the third adjective', 'Making it shorter', 'Checking the facts', 'Adding a tidy list'],
  ops: ['Scrolling through logs', 'Following the error trail', 'Watching the graphs', 'Checking the cron jobs', 'Sniffing out the cause'],
  code: ['Reading the code', 'Following the clues', 'Connecting the dots', 'Thinking really hard', 'Taking notes'],
}

const KIND = { testing: 'testing', data: 'data', docs: 'docs', ops: 'ops' }

const INK = '#1b1b1f'

// What the character holds: a magnifier, a clipboard, a pencil, a mug of coffee, a light bulb.
const TOOLS = {
  testing: `<svg class="tool tool-lens" viewBox="0 0 40 40" aria-hidden="true"><path d="M23 23l12 12" stroke="${INK}" stroke-width="7" stroke-linecap="round"/><path d="M23 23l12 12" stroke="#a47148" stroke-width="3.5" stroke-linecap="round"/><circle cx="15" cy="15" r="11" fill="#e7f5ff" fill-opacity="0.7" stroke="${INK}" stroke-width="3"/><path d="M9 11a7 7 0 0 1 6-4" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" fill="none"/></svg>`,
  data: `<svg class="tool tool-board" viewBox="0 0 40 40" aria-hidden="true"><rect x="7" y="5" width="26" height="32" rx="3" fill="#c08552" stroke="${INK}" stroke-width="2.5"/><rect x="11" y="10" width="18" height="23" rx="1.5" fill="#ffffff" stroke="${INK}" stroke-width="1.5"/><rect x="14" y="2.5" width="12" height="6" rx="2" fill="#adb5bd" stroke="${INK}" stroke-width="2"/><path d="M14 16h12M14 21h9M14 26h11" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  docs: `<svg class="tool tool-pencil" viewBox="0 0 40 40" aria-hidden="true"><path d="M6 34l4-10L30 4l6 6-20 20z" fill="#ffd43b" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/><path d="M6 34l4-10 6 6z" fill="#f5d0a9" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><path d="M6 34l1.6-4 2.4 2.4z" fill="${INK}"/><path d="M26 8l6 6" stroke="#ff8fab" stroke-width="4"/></svg>`,
  ops: `<svg class="tool tool-mug" viewBox="0 0 40 40" aria-hidden="true"><path class="steam" d="M13 10q-3-4 0-7M20 10q-3-4 0-7M27 10q-3-4 0-7" stroke="${INK}" stroke-width="1.8" fill="none" stroke-linecap="round" opacity="0.55"/><path d="M28 18h3a5 5 0 0 1 0 10h-3" fill="none" stroke="${INK}" stroke-width="3"/><path d="M7 14h22v16a6 6 0 0 1-6 6H13a6 6 0 0 1-6-6z" fill="#ffffff" stroke="${INK}" stroke-width="2.6"/><ellipse cx="18" cy="14.5" rx="10.5" ry="2.6" fill="#8b5a2b"/><path d="M12 24h12" stroke="#ff6b6b" stroke-width="3" stroke-linecap="round"/></svg>`,
  code: `<svg class="tool tool-bulb" viewBox="0 0 40 40" aria-hidden="true"><path class="rays" d="M20 1v4M6 8l3 3M34 8l-3 3M2 20h4M38 20h-4" stroke="#f59f00" stroke-width="2.6" stroke-linecap="round"/><path class="glass" d="M20 7a11 11 0 0 0-6 20v4h12v-4a11 11 0 0 0-6-20z" fill="#fff9db" stroke="${INK}" stroke-width="2.5"/><rect x="14.5" y="31" width="11" height="6" rx="2" fill="#adb5bd" stroke="${INK}" stroke-width="2"/></svg>`,
}

// A little extra on the character: a bead of sweat, sparkles of joy.
const FX = {
  testing: '<i class="fx sweat"></i>',
  data: '<i class="fx spark s1"></i><i class="fx spark s2"></i>',
  docs: '<i class="fx spark s1"></i><i class="fx spark s2"></i>',
  ops: '<i class="fx sweat"></i>',
  code: '<i class="fx spark s1"></i><i class="fx spark s2"></i>',
}

// Comic sound words: [word, left %, top %, second of the loop it pops at, tilt, color].
const POWS = {
  testing: [
    ['CLICK!', 40, 50, 1.6, -8, '#ffd43b'],
    ['TAP TAP', 60, 52, 4.3, 6, '#99e9f2'],
    ['GOTCHA!', 66, 16, 7.5, -6, '#ff8fab'],
    ['PASS!', 88, 20, 10.5, 8, '#8ce99a'],
  ],
  data: [
    ['WHIRR', 82, 12, 0.6, 6, '#99e9f2'],
    ['SELECT!', 46, 16, 2.6, -6, '#ffd43b'],
    ['BEEP!', 88, 58, 4.8, 8, '#ff8fab'],
    ['FOUND IT!', 58, 60, 6.9, -4, '#8ce99a'],
  ],
  docs: [
    ['SCRIBBLE', 52, 14, 1.4, -6, '#ffd43b'],
    ['SCRATCH', 58, 62, 4.6, 6, '#99e9f2'],
    ['DONE!', 86, 18, 8.5, -8, '#8ce99a'],
  ],
  ops: [
    ['BEEP', 52, 14, 0.8, -6, '#99e9f2'],
    ['UH-OH!', 86, 16, 3.1, 8, '#ff8fab'],
    ['PHEW', 60, 64, 4.9, -4, '#8ce99a'],
  ],
  code: [
    ['HMM...', 60, 14, 1.4, -6, '#ffd43b'],
    ['CLICK', 46, 62, 3.9, 6, '#99e9f2'],
    ['AHA!', 86, 18, 6.7, -10, '#8ce99a'],
  ],
}

// The scene for a working agent: a comic panel with the agent at work, its tool in hand, the
// screen it works on, sound words popping, and a rolling mutter. `faces.busy` is its working
// face, `faces.happy` the grin it flashes at the high points.
export const scene = (agent, faces) => {
  const kind = KIND[topicOf(agent)] ?? 'code'
  const captions = CAPTIONS[kind].map((text, index) => `<span style="animation-delay:${index * 3}s">${esc(text)}…</span>`).join('')
  const pows = POWS[kind]
    .map(([word, left, top, at, tilt, color]) => `<span class="pow" style="left:${left}%;top:${top}%;--r:${tilt}deg;--c:${color};animation-delay:${at}s"><b>${esc(word)}</b></span>`)
    .join('')

  return `<div class="scene comic scene-${kind}"><div class="stage"><div class="actor"><div class="f f-busy">${faces.busy}</div><div class="f f-happy">${faces.happy}</div>${TOOLS[kind]}${FX[kind]}</div><div class="screen">${ART[kind]}</div>${pows}</div><div class="caps">${captions}</div></div>`
}
