// Sortie's characters. Every agent gets a character of its own, drawn from its name: the
// same name always gives the same body, eyes, mouth and cheeks, and its kind of work gives it an
// accessory (glasses for a tester, a headset for ops, a beanie for a coder...). A roster of fifty
// still tells apart at a glance. Each face is one small SVG, pure vector, with no ids and no links,
// so the panel in the Claude app can draw it as well as the browser page.

import { topicOf } from './roster.js'

const HEX = new RegExp('^#[0-9a-fA-F]{6}$')
const INK = '#1b1b1f'
const BLUSH = '#ff8fab'

// Friendly body colors for agents whose file names none.
export const PALETTE = [
  '#ff6b6b',
  '#ffa94d',
  '#ffd43b',
  '#69db7c',
  '#38d9a9',
  '#4dabf7',
  '#748ffc',
  '#b197fc',
  '#f783ac',
  '#63e6be',
]

// A steady number from a name (FNV-1a), so the same agent always looks the same.
export const hashOf = name => {
  let hash = 2166136261

  for (const letter of String(name)) {
    hash ^= letter.codePointAt(0) ?? 0
    hash = Math.imul(hash, 16777619)
  }

  return hash >>> 0
}

// The agent's body color: its own when it is a plain hex, else one picked by its name.
export const tint = (name, color) =>
  HEX.test(String(color ?? '')) ? String(color) : (PALETTE[hashOf(name) % PALETTE.length] ?? '#4dabf7')

const KINDS = ['round', 'robot', 'cat', 'ghost', 'egg']

const BODY = {
  round: '<circle cx="50" cy="57" r="32"/>',
  robot: '<rect x="11" y="49" width="9" height="16" rx="3"/><rect x="80" y="49" width="9" height="16" rx="3"/><rect x="18" y="26" width="64" height="60" rx="18"/>',
  cat: '<path d="M21 46L23 17L40 31Q50 28 60 31L77 17L79 46Q85 60 79 74Q70 89 50 89Q30 89 21 74Q15 60 21 46Z"/>',
  ghost: '<path d="M19 86V55C19 36 32 24 50 24S81 36 81 55V86Q73.25 78 65.5 86Q57.75 78 50 86Q42.25 78 34.5 86Q26.75 78 19 86Z"/>',
  egg: '<path d="M50 21C70 21 83 44 83 62C83 79 69 89 50 89C31 89 17 79 17 62C17 44 30 21 50 21Z"/>',
}

// Soft light on the top left, a lighter belly, a little shade at the bottom.
const SHADING =
  '<ellipse cx="36" cy="40" rx="8" ry="4.5" fill="#ffffff" opacity="0.45" transform="rotate(-32 36 40)"/>' +
  '<ellipse cx="50" cy="72" rx="17" ry="10" fill="#ffffff" opacity="0.18"/>' +
  '<ellipse cx="50" cy="78" rx="21" ry="5" fill="#000000" opacity="0.07"/>'

const stroke = (path, width = 3) => `<path d="${path}" fill="none" stroke="${INK}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`

// Glossy eyes: a white, a pupil and two sparkles that move with the pupil.
const openEyes = (kind, delay, look = 0) => {
  const sparkle = (x, y) => `<circle cx="${x + 2.1}" cy="${y - 2.3}" r="1.9" fill="#ffffff"/><circle cx="${x - 1.7}" cy="${y + 2}" r="1" fill="#ffffff"/>`
  const pair = draw => draw(38, 55) + draw(62, 55)
  const whites =
    kind === 0
      ? pair((x, y) => `<circle cx="${x}" cy="${y}" r="9.5"/>`)
      : kind === 1
        ? pair((x, y) => `<ellipse cx="${x}" cy="${y}" rx="7.2" ry="10"/>`)
        : ''
  const pupils =
    kind === 0
      ? pair((x, y) => `<circle cx="${x}" cy="${y + look}" r="5.2" fill="${INK}"/>${sparkle(x, y + look)}`)
      : kind === 1
        ? pair((x, y) => `<ellipse cx="${x}" cy="${y + look}" rx="4.4" ry="6.2" fill="${INK}"/>${sparkle(x, y + look)}`)
        : pair((x, y) => `<circle cx="${x}" cy="${y + look}" r="5" fill="${INK}"/><circle cx="${x + 1.8}" cy="${y + look - 1.8}" r="1.6" fill="#ffffff"/>`)

  return `<g class="fd-eye" style="animation-delay:-${delay}s"><g fill="#ffffff" stroke="${INK}" stroke-width="2.4">${whites}</g><g class="fd-pupil">${pupils}</g></g>`
}

// A robot looks out through a dark visor with two glowing eyes.
const visorEyes = (mood, delay) => {
  const visor = `<rect x="26" y="43" width="48" height="24" rx="12" fill="${INK}"/>`

  if (mood === 'sleepy') {
    return `${visor}<path d="M33 56Q38 59 43 56M57 56Q62 59 67 56" fill="none" stroke="#8ce99a" stroke-width="2.4" stroke-linecap="round" opacity="0.7"/>`
  }

  if (mood === 'happy') {
    return `${visor}<path d="M33 58Q38 51 43 58M57 58Q62 51 67 58" fill="none" stroke="#8ce99a" stroke-width="3" stroke-linecap="round"/>`
  }

  return `${visor}<g class="fd-eye" style="animation-delay:-${delay}s"><g class="fd-pupil"><circle cx="38" cy="55" r="5.5" fill="#8ce99a"/><circle cx="62" cy="55" r="5.5" fill="#8ce99a"/><circle cx="39.8" cy="53.2" r="1.6" fill="#ffffff"/><circle cx="63.8" cy="53.2" r="1.6" fill="#ffffff"/></g></g>`
}

const MOUTHS = [
  stroke('M41 70Q50 78 59 70'),
  stroke('M42 70Q46 74 50 70Q54 74 58 70'),
  `<path d="M40 69Q50 80 60 69Z" fill="${INK}" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/><path d="M45 69.5l2 3.6 2-3.6z" fill="#ffffff"/>`,
  `<ellipse cx="50" cy="72" rx="4.2" ry="3.4" fill="${INK}"/><ellipse cx="50" cy="73.6" rx="2.4" ry="1.4" fill="${BLUSH}"/>`,
]

// The face: eyes, brows and mouth for each mood. `sleepy` is how an agent looks while nobody needs it.
const features = (kind, isRobot, mood, mouthKind, delay) => {
  const eyes = isRobot
    ? visorEyes(mood, delay)
    : mood === 'sleepy'
      ? stroke('M31 55Q38 61 45 55M55 55Q62 61 69 55', 3)
      : mood === 'happy'
        ? stroke('M31 57Q38 48 45 57M55 57Q62 48 69 57', 3.2)
        : openEyes(kind, delay, mood === 'sad' ? 1.5 : 0)
  const mouthY = isRobot ? 6 : 0
  const move = markup => (mouthY ? `<g transform="translate(0 ${mouthY})">${markup}</g>` : markup)

  if (mood === 'busy') {
    return `${eyes}${stroke('M29 42L45 45.5M71 42L55 45.5', 3)}${move(`${stroke('M43 72Q50 75 57 72')}<ellipse class="fd-talk" cx="54" cy="74.5" rx="3" ry="2.6" fill="${BLUSH}" stroke="${INK}" stroke-width="1.8"/>`)}`
  }

  if (mood === 'happy') {
    return `${eyes}${move(`<path d="M38 68Q50 84 62 68Z" fill="${INK}" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/><path d="M44 75.5Q50 80.5 56 75.5Q50 72.5 44 75.5Z" fill="${BLUSH}"/>`)}`
  }

  if (mood === 'sad') {
    return `${eyes}${stroke('M30 45L45 41M70 45L55 41', 3)}${move(stroke('M41 76Q50 69 59 76'))}<path d="M30 64q-3.5 5.5 0 8q3.5-2.5 0-8z" fill="#74c0fc" stroke="${INK}" stroke-width="1.5"/>`
  }

  if (mood === 'sleepy') {
    return `${eyes}${move(`<ellipse cx="50" cy="73" rx="3.2" ry="2.6" fill="${INK}"/>`)}`
  }

  return `${eyes}${move(MOUTHS[mouthKind] ?? MOUTHS[0])}`
}

const headphones = (withMic = false) =>
  `<path d="M20 54Q20 17 50 17Q80 17 80 54" fill="none" stroke="${INK}" stroke-width="7.5" stroke-linecap="round"/>` +
  `<path d="M20 54Q20 17 50 17Q80 17 80 54" fill="none" stroke="#5c5f7a" stroke-width="3.5" stroke-linecap="round"/>` +
  `<rect x="10" y="45" width="13" height="22" rx="6" fill="#5c5f7a" stroke="${INK}" stroke-width="2.5"/>` +
  `<rect x="77" y="45" width="13" height="22" rx="6" fill="#5c5f7a" stroke="${INK}" stroke-width="2.5"/>` +
  (withMic ? `<path d="M16 64Q19 81 36 80" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/><circle cx="38.5" cy="80" r="4" fill="#5c5f7a" stroke="${INK}" stroke-width="2"/>` : '')

// What each kind of agent wears. Hats sit on top; a robot keeps its antenna under headphones only.
const ACCESSORY = {
  testing: isRobot =>
    isRobot
      ? ''
      : `<g fill="#ffffff" fill-opacity="0.18" stroke="${INK}" stroke-width="2.6"><circle cx="38" cy="55" r="12.5"/><circle cx="62" cy="55" r="12.5"/></g>${stroke('M47.5 52q2.5-2 5 0M25.5 53H20M74.5 53H80', 2.6)}`,
  data: () => headphones(false),
  ops: () => headphones(true),
  docs: () => `<ellipse cx="46" cy="25" rx="25" ry="8.5" fill="#e64980" stroke="${INK}" stroke-width="2.5"/><circle cx="47" cy="16.5" r="3" fill="#e64980" stroke="${INK}" stroke-width="2"/>`,
  code: () =>
    `<path d="M26 34Q26 10 50 10Q74 10 74 34Z" fill="#4dabf7" stroke="${INK}" stroke-width="2.5"/><rect x="23" y="29" width="54" height="9" rx="4.5" fill="#1c7ed6" stroke="${INK}" stroke-width="2.5"/><circle cx="50" cy="9" r="5" fill="#ffffff" stroke="${INK}" stroke-width="2.5"/>`,
  research: () =>
    `<path d="M24 33Q26 12 50 12Q74 12 76 33Z" fill="#a47148" stroke="${INK}" stroke-width="2.5"/><path d="M38 33Q50 28 62 33Q50 37.5 38 33Z" fill="#8b5a2b" stroke="${INK}" stroke-width="2"/>`,
  release: () =>
    `<path d="M38 28L50 3L62 28Z" fill="#ffd43b" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/><path d="M43 20.5L57 18M47 12.5L53 11" stroke="#ff6b6b" stroke-width="3" stroke-linecap="round"/><circle cx="50" cy="4" r="4" fill="#ff6b6b" stroke="${INK}" stroke-width="2"/>`,
  general: () =>
    `<path d="M50 25V13" stroke="#2f9e44" stroke-width="3" stroke-linecap="round"/><path d="M50 15Q40 6 34 13Q42 20 50 15Z" fill="#69db7c" stroke="${INK}" stroke-width="2"/><path d="M50 13Q60 3 67 10Q58 18 50 13Z" fill="#8ce99a" stroke="${INK}" stroke-width="2"/>`,
}

const HATS = new Set(['docs', 'code', 'research', 'release', 'general'])

// The faces' motion. The same for every face, so a page that holds many faces can carry it once.
// Each face's own timing rides on its elements, never in these rules.
export const FACE_CSS = `
.fd{overflow:visible}
.fd-all{transform-origin:50px 90px;animation:fd-breathe 3.6s ease-in-out infinite alternate}
.fd-busy .fd-all{animation:fd-bob .7s ease-in-out infinite alternate}
.fd-sleepy .fd-all{animation:fd-snooze 3.4s ease-in-out infinite alternate}
.fd-eye{transform-box:fill-box;transform-origin:50% 50%;animation:fd-blink 4.6s infinite}
.fd-talk{transform-box:fill-box;transform-origin:50% 0;animation:fd-talk .5s ease-in-out infinite alternate}
.fd-led{animation:fd-led 1.6s steps(1) infinite}
.fd-pupil{transition:transform .12s ease-out}
@keyframes fd-breathe{from{transform:scale(1,1)}to{transform:scale(1.02,.97)}}
@keyframes fd-bob{from{transform:translateY(0)}to{transform:translateY(-4px)}}
@keyframes fd-snooze{from{transform:scale(1,1)}to{transform:scale(1.04,.95)}}
@keyframes fd-blink{0%,93%,100%{transform:scaleY(1)}96%{transform:scaleY(.1)}}
@keyframes fd-talk{from{transform:scaleY(.6)}to{transform:scaleY(1.2)}}
@keyframes fd-led{50%{fill:#ff6b6b}}
@media (prefers-reduced-motion:reduce){.fd *{animation:none!important}}`

// One agent's face. `mood` is idle, busy, happy, sad or sleepy; `look.ink` is unused now and kept
// for older callers; `look.bare` leaves out the motion rules, for a page that carries FACE_CSS once.
export const face = (agent, mood = 'idle', look = {}) => {
  const color = tint(agent.name, agent.color)
  const seed = hashOf(agent.name)
  const kind = KINDS[seed % KINDS.length] ?? 'round'
  const isRobot = kind === 'robot'
  const topic = topicOf(agent)
  const delay = ((seed >>> 12) % 40) / 10
  const motion = look.bare === true ? '' : `<style>${FACE_CSS}</style>`
  const cheeks = isRobot
    ? `<ellipse cx="29" cy="75" rx="4" ry="2.6" fill="${BLUSH}" opacity="0.6"/><ellipse cx="71" cy="75" rx="4" ry="2.6" fill="${BLUSH}" opacity="0.6"/>`
    : (seed >>> 9) % 4 === 0
      ? ''
      : `<ellipse cx="27" cy="67" rx="5.5" ry="3.3" fill="${BLUSH}" opacity="0.55"/><ellipse cx="73" cy="67" rx="5.5" ry="3.3" fill="${BLUSH}" opacity="0.55"/>`
  const antenna =
    isRobot && !HATS.has(topic)
      ? `<path d="M50 26V14" stroke="${INK}" stroke-width="3" stroke-linecap="round"/><circle class="fd-led" cx="50" cy="11.5" r="4.5" fill="#ffd43b" stroke="${INK}" stroke-width="2.5"/>`
      : ''
  const accessory = (ACCESSORY[topic] ?? ACCESSORY.general)(isRobot)

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100" class="fd fd-${mood}">${motion}<ellipse cx="50" cy="93" rx="25" ry="4" fill="#000000" opacity="0.12"/><g class="fd-all" style="animation-delay:-${delay}s">${antenna}<g fill="${color}" stroke="${INK}" stroke-width="3.2" stroke-linejoin="round">${BODY[kind]}</g>${SHADING}${cheeks}${features((seed >>> 4) % 3, isRobot, mood, (seed >>> 7) % 4, delay)}${accessory}</g>
</svg>`
}
