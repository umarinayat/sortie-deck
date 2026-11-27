// A sample of fun touches for Sortie, on fake agents. Nothing here talks to the server's
// API or starts an agent: it only shows how each effect would look and sound.
import { FACE_CSS, face, tint } from '/hooks/art.js'
import { scene } from '/scenes.js'

const $ = id => document.getElementById(id)
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const AGENTS = [
  { name: 'pm', description: 'Project manager. Drafts tickets from chat threads and logs.', color: '#ffa94d' },
  { name: 'dev', description: 'Senior full-stack developer. Codes a ticket on its own branch.', color: '#4dabf7' },
  { name: 'senior-qa', description: 'Senior QA engineer for pull requests and regression runs.', color: '#69db7c' },
  { name: 'pr-reviewer', description: 'Reviews pull requests and suggests fixes.', color: '#b197fc' },
  { name: 'daily-update', description: 'Writes the daily start and end of day updates.', color: '#3bc9db' },
  { name: 'local-dolphin', description: 'A tiny local model for quick questions.', color: '#f783ac' },
]
const byName = name => AGENTS.find(agent => agent.name === name)
const moods = new Map(AGENTS.map(agent => [agent.name, 'sleepy']))
const working = new Set(['senior-qa', 'dev'])
let cost = 0.18

/* Sounds: made in the browser, no files. Off until you turn them on. */

let audio = null
let soundOn = false
const ear = () => (audio ??= new AudioContext())

const tone = (freq, start, length, type = 'sine', gain = 0.16, slideTo) => {
  const ac = ear()
  const at = ac.currentTime + start
  const osc = ac.createOscillator()
  const vol = ac.createGain()

  osc.type = type
  osc.frequency.setValueAtTime(freq, at)

  if (slideTo) {
    osc.frequency.exponentialRampToValueAtTime(slideTo, at + length)
  }
  vol.gain.setValueAtTime(0.0001, at)
  vol.gain.exponentialRampToValueAtTime(gain, at + 0.012)
  vol.gain.exponentialRampToValueAtTime(0.0001, at + length)
  osc.connect(vol).connect(ac.destination)
  osc.start(at)
  osc.stop(at + length + 0.03)
}

const hiss = (start, length, gain, freq, slideTo) => {
  const ac = ear()
  const at = ac.currentTime + start
  const buffer = ac.createBuffer(1, Math.ceil(ac.sampleRate * length), ac.sampleRate)
  const data = buffer.getChannelData(0)

  for (let index = 0; index < data.length; index += 1) {
    data[index] = Math.random() * 2 - 1
  }
  const source = ac.createBufferSource()
  const filter = ac.createBiquadFilter()
  const vol = ac.createGain()

  source.buffer = buffer
  filter.type = 'bandpass'
  filter.frequency.setValueAtTime(freq, at)

  if (slideTo) {
    filter.frequency.exponentialRampToValueAtTime(slideTo, at + length)
  }
  vol.gain.setValueAtTime(gain, at)
  vol.gain.exponentialRampToValueAtTime(0.0001, at + length)
  source.connect(filter).connect(vol).connect(ac.destination)
  source.start(at)
}

const SOUNDS = {
  boop: () => tone(520, 0, 0.14, 'sine', 0.2, 900),
  whoosh: () => hiss(0, 0.55, 0.22, 400, 2400),
  catch: () => tone(700, 0, 0.08, 'triangle', 0.14),
  tada: () => [523, 659, 784, 1047].forEach((freq, index) => tone(freq, index * 0.09, 0.3, 'triangle', 0.15)),
  uhoh: () => {
    tone(466, 0, 0.18, 'sine', 0.2)
    tone(349, 0.2, 0.35, 'sine', 0.2)
  },
  thud: () => {
    tone(150, 0, 0.2, 'sine', 0.4, 55)
    hiss(0, 0.09, 0.25, 900)
  },
  clap: () => [0, 0.13, 0.26, 0.36].forEach(at => hiss(at, 0.06, 0.35, 1600)),
  ring: () => {
    for (let index = 0; index < 14; index += 1) {
      tone(index % 2 ? 1320 : 1180, index * 0.07, 0.06, 'square', 0.05)
    }
  },
  knock: () => [0, 0.18].forEach(at => tone(180, at, 0.09, 'sine', 0.35, 90)),
  clink: () => {
    tone(2100, 0, 0.12, 'sine', 0.12)
    tone(2700, 0.04, 0.1, 'sine', 0.08)
  },
  slurp: () => hiss(0, 0.4, 0.15, 300, 900),
  party: () => [523, 659, 784, 1047, 784, 1047, 1319].forEach((freq, index) => tone(freq, index * 0.11, 0.22, 'square', 0.06)),
}

const play = name => {
  if (soundOn) {
    SOUNDS[name]?.()
  }
}

/* Faces */

const lighten = (hex, amount) => {
  const value = parseInt(hex.slice(1), 16)
  const mix = channel => Math.round(channel + (255 - channel) * amount)

  return `rgb(${mix(value >> 16)}, ${mix((value >> 8) & 255)}, ${mix(value & 255)})`
}

const av = (name, extra = '') => {
  const agent = byName(name)

  return `<span class="av ${extra}" data-agent="${name}" style="--bg:${lighten(tint(agent.name, agent.color), 0.74)}">${face(agent, moods.get(name), { bare: true })}</span>`
}

const setMood = (name, mood) => {
  moods.set(name, mood)

  for (const node of document.querySelectorAll(`.av[data-agent="${name}"]`)) {
    node.innerHTML = face(byName(name), mood, { bare: true })
  }
}

const each = (name, fn) => document.querySelectorAll(`.av[data-agent="${name}"]`).forEach(fn)

const pulse = (node, cls, ms) => {
  node.classList.remove(cls)
  void node.offsetWidth
  node.classList.add(cls)
  setTimeout(() => node.classList.remove(cls), ms)
}

/* Toasts */

const toast = (name, title, text) => {
  const node = document.createElement('div')

  node.className = 'toast'
  node.innerHTML = `${av(name)}<div class="grow"><b>${title}</b><small>${text}</small></div>`
  $('toasts').prepend(node)
  setTimeout(() => {
    node.classList.add('out')
    setTimeout(() => node.remove(), 360)
  }, 4200)
}

/* The list, the head, the thread */

const drawList = () => {
  $('list').innerHTML = `<div class="sec">Agents</div>${AGENTS.map(
    agent =>
      `<div class="row${agent.name === 'senior-qa' ? ' on' : ''}"><span class="holder">${av(agent.name)}<i class="dot${working.has(agent.name) ? ' live' : ''}"></i></span><div class="meta"><div class="name">${agent.name}</div><div class="sub">${working.has(agent.name) ? 'working on it' : agent.description}</div></div></div>`,
  ).join('')}`
}

const coinJar = () => `<div class="jar-wrap" title="What this run has cost so far">
  <svg class="jar" viewBox="0 0 60 70" aria-hidden="true">
    <path d="M14 10 h32 v6 c6 4 8 10 8 18 v20 c0 8 -6 14 -14 14 h-20 c-8 0 -14 -6 -14 -14 v-20 c0 -8 2 -14 8 -18 z" fill="rgba(255,255,255,0.55)" stroke="currentColor" stroke-width="3"/>
    <g id="coins"></g>
    <rect x="12" y="4" width="36" height="8" rx="3" fill="currentColor"/>
  </svg>
  <span id="jar-label">$${cost.toFixed(2)}</span></div>`

const drawCoins = () => {
  const coins = Math.min(14, Math.round(cost / 0.05))

  $('coins').innerHTML = Array.from({ length: coins }, (_, index) => `<ellipse cx="${22 + (index % 3) * 8}" cy="${62 - Math.floor(index / 3) * 6}" rx="7" ry="3.2" fill="#f5c542" stroke="#b8860b" stroke-width="1.5"/>`).join('')
  $('jar-label').textContent = `$${cost.toFixed(2)}`
  document.querySelector('.jar-wrap').classList.toggle('pricey', cost > 0.5)
}

const drawThread = () => {
  const qa = byName('senior-qa')

  $('head-av').innerHTML = av('senior-qa', 'head-face')
  $('thread').innerHTML = `<div class="day">Today</div>
    <div class="msg me"><div><div class="bubble">Test PR 1386 against issue 575</div><div class="stamp-time">07:04 PM</div></div></div>
    <div class="msg them">${av('senior-qa')}<div><div class="card work-card"><h4>Working on it <span class="clock status live">12:34</span></h4>
      ${scene(qa, { busy: face(qa, 'busy', { bare: true }), happy: face(qa, 'happy', { bare: true }) })}
      <div class="step done"><b>✓</b><span>Reading the ticket</span></div><div class="step now"><b></b><span>Trying it out</span></div>
      <div class="foot"><span>Started 07:04 PM · on Opus 5.5</span><span class="perks"><span id="mugs" class="mugs"></span>${coinJar()}</span></div></div></div></div>
    <div class="msg them">${av('senior-qa')}<div><div class="card report-card" id="report"><h4>Report</h4><p>The change does what the ticket asks. Two small notes.</p><div class="stamp-slot" id="stamp-slot"></div></div></div></div>`
  drawCoins()
}

/* 4. The office: desks for agents at work, beanbags for the rest */

const drawOffice = () => {
  $('desks').innerHTML = AGENTS.filter(agent => working.has(agent.name))
    .map(
      agent => `<button class="desk" type="button" data-office="${agent.name}" title="${agent.name} is working. Click to send them on a break.">
        ${av(agent.name, 'at-desk')}
        <svg class="desk-art" viewBox="0 0 120 60" aria-hidden="true"><rect x="38" y="4" width="44" height="30" rx="4" class="monitor"/><g class="typing"><rect x="44" y="11" width="22" height="3" rx="1.5"/><rect x="44" y="18" width="30" height="3" rx="1.5"/><rect x="44" y="25" width="16" height="3" rx="1.5"/></g><rect x="56" y="34" width="8" height="8" class="stand"/><rect x="8" y="42" width="104" height="8" rx="3" class="top"/><rect x="16" y="50" width="6" height="10" class="leg"/><rect x="98" y="50" width="6" height="10" class="leg"/></svg>
        <span class="tag">${agent.name}</span></button>`,
    )
    .join('')
  $('beanbags').innerHTML = AGENTS.filter(agent => !working.has(agent.name))
    .map(
      agent => `<button class="beanbag" type="button" data-office="${agent.name}" title="${agent.name} is napping. Click to send them to work.">
        <span class="bag" style="--c:${tint(agent.name, agent.color)}"></span>${av(agent.name, 'napping')}<span class="zzz"><i>z</i><i>z</i><i>Z</i></span><span class="tag">${agent.name}</span></button>`,
    )
    .join('')
}

const redrawFaces = () => {
  for (const agent of AGENTS) {
    if (moods.get(agent.name) !== 'happy' && moods.get(agent.name) !== 'sad') {
      moods.set(agent.name, working.has(agent.name) ? 'busy' : 'sleepy')
    }
  }
  drawList()
  drawOffice()
  setMood('senior-qa', moods.get('senior-qa'))
}

/* 1. Stamps */

const stamp = async kind => {
  const word = { pass: 'PASS', fail: 'FAIL', notes: 'NOTES' }[kind]
  const slot = $('stamp-slot')

  slot.innerHTML = `<span class="stamp ${kind}">${word}</span><span class="puff"></span>`
  play('thud')
  pulse($('report'), 'shake', 400)
  await sleep(350)

  if (kind === 'pass') {
    react('jump', 'senior-qa')
  } else if (kind === 'fail') {
    react('sweat', 'senior-qa')
  }
}

/* 3. Reactions */

const react = (how, name = 'senior-qa') => {
  if (how === 'jump') {
    setMood(name, 'happy')
    each(name, node => pulse(node, 'jump', 900))
    play('tada')

    // The others at work clap.
    for (const other of AGENTS.filter(agent => agent.name !== name)) {
      each(other.name, node => {
        if (node.closest('.office')) {
          pulse(node, 'clap', 1400)
        }
      })
    }
    setTimeout(() => play('clap'), 250)
    confetti($('head-av').getBoundingClientRect(), 40)
    setTimeout(() => setMood(name, working.has(name) ? 'busy' : 'sleepy'), 2600)
  } else if (how === 'sweat') {
    setMood(name, 'sad')
    each(name, node => {
      node.classList.add('sweating')
      setTimeout(() => node.classList.remove('sweating'), 3200)
    })
    play('uhoh')
    setTimeout(() => setMood(name, working.has(name) ? 'busy' : 'sleepy'), 3200)
  } else if (how === 'coffee' || how === 'messy') {
    const mugs = how === 'messy' ? 2 : 1

    $('mugs').innerHTML = '<span class="mug">☕<i class="steam"></i></span>'.repeat(mugs)
    play('slurp')
    $('head-status').textContent = how === 'messy' ? '● Working · 1 h 04 min, second coffee' : '● Working · 21 min, coffee refilled'
    each(name, node => node.classList.toggle('messy', how === 'messy'))
  }
}

/* Confetti and flying things */

const confetti = (box, count = 48) => {
  const colors = ['#ff6b6b', '#ffd43b', '#69db7c', '#4dabf7', '#b197fc', '#f783ac']

  for (let index = 0; index < count; index += 1) {
    const bit = document.createElement('i')
    const angle = Math.random() * Math.PI * 2
    const reach = 60 + Math.random() * 160

    bit.className = 'bit'
    bit.style.cssText = `left:${box.left + box.width / 2}px;top:${box.top + box.height / 2}px;background:${colors[index % colors.length]};--dx:${Math.cos(angle) * reach}px;--dy:${Math.sin(angle) * reach - 70}px;--r:${Math.random() * 720 - 360}deg`
    $('fx').append(bit)
    setTimeout(() => bit.remove(), 1400)
  }
}

const bezier = (points, t) => {
  const [p0, p1, p2, p3] = points
  const u = 1 - t

  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  }
}

// Moves an element along a curve given in page coordinates; resolves when it lands.
const fly = (node, points, ms, spin = false) =>
  new Promise(resolve => {
    const start = performance.now()

    $('fx').append(node)

    const step = now => {
      const t = Math.min(1, (now - start) / ms)
      const ease = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
      const at = bezier(points, ease)
      const ahead = bezier(points, Math.min(1, ease + 0.02))
      const angle = spin ? (now - start) * 1.2 : (Math.atan2(ahead.y - at.y, ahead.x - at.x) * 180) / Math.PI

      node.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -50%) rotate(${angle}deg)`

      if (t < 1) {
        requestAnimationFrame(step)
      } else {
        node.remove()
        resolve()
      }
    }

    requestAnimationFrame(step)
  })

const PLANE = '<svg viewBox="0 0 40 40" width="34" height="34"><path d="M2 20 L38 4 L28 36 L18 24 Z" fill="#fff" stroke="#7c5cff" stroke-width="2.5" stroke-linejoin="round"/><path d="M38 4 L18 24 L16 33 L22 27" fill="#e6dcff" stroke="#7c5cff" stroke-width="2.5" stroke-linejoin="round"/></svg>'
const BOOMERANG = '<svg viewBox="0 0 40 40" width="34" height="34"><path d="M6 8 C 18 10, 22 18, 20 34 L 26 34 C 30 16, 24 6, 8 2 Z" fill="#ff6b6b" stroke="#c92a2a" stroke-width="2.5" stroke-linejoin="round"/></svg>'

const plane = cls => {
  const node = document.createElement('span')

  node.className = `flyer ${cls}`
  node.innerHTML = cls === 'boomerang' ? BOOMERANG : PLANE

  return node
}

const centerOf = node => {
  const box = node.getBoundingClientRect()

  return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
}

/* Small: send with a paper plane */

const send = async () => {
  const text = $('msg').value.trim() || 'Run a short regression of develop'
  const from = centerOf($('send'))
  const to = centerOf($('head-av'))

  play('boop')
  $('send').classList.add('launch')
  setTimeout(() => $('send').classList.remove('launch'), 500)
  play('whoosh')
  await fly(plane('paper'), [from, { x: from.x - 260, y: from.y - 260 }, { x: to.x + 260, y: to.y - 140 }, to], 1100)
  play('catch')
  each('senior-qa', node => pulse(node, 'caught', 600))
  const bubble = document.createElement('div')

  bubble.className = 'msg me new'
  bubble.innerHTML = `<div><div class="bubble">${text.replace(/[<>&]/g, '')}</div><div class="stamp-time">now</div></div>`
  $('thread').append(bubble)
  $('thread').scrollTop = $('thread').scrollHeight
}

/* Small: the coin jar */

const spend = () => {
  cost += 0.07
  const jar = document.querySelector('.jar')
  const top = centerOf(jar)
  const coin = document.createElement('span')

  coin.className = 'coin-drop'
  coin.style.left = `${top.x}px`
  coin.style.top = `${top.y - 70}px`
  $('fx').append(coin)
  setTimeout(() => {
    coin.remove()
    drawCoins()
    play('clink')
  }, 520)
}

/* Small: the alarm clock rings when a schedule starts */

const ring = () => {
  pulse($('alarm'), 'ringing', 1300)
  play('ring')
  toast('daily-update', 'Schedule started', 'daily-update · weekdays 11:00–12:30 · Start of day (draft)')
  working.add('daily-update')
  redrawFaces()
}

/* Small: the sky follows the time of day */

const skyOf = hour => (hour < 6 ? 'night' : hour < 11 ? 'morning' : hour < 17 ? 'day' : hour < 20 ? 'evening' : 'night')

const setSky = which => {
  const sky = which === 'auto' ? skyOf(new Date().getHours()) : which

  document.body.dataset.sky = sky
  document.documentElement.dataset.theme = sky === 'night' ? 'dark' : 'light'

  for (const button of document.querySelectorAll('[data-sky]')) {
    button.setAttribute('aria-pressed', String(button.dataset.sky === which))
  }
}

/* Small: party mode */

const party = () => {
  if (document.body.classList.contains('party')) {
    return
  }
  document.body.classList.add('party')
  play('party')

  for (let wave = 0; wave < 4; wave += 1) {
    setTimeout(() => confetti({ left: Math.random() * innerWidth, top: Math.random() * innerHeight * 0.6, width: 0, height: 0 }, 36), wave * 700)
  }
  for (const agent of AGENTS) {
    setMood(agent.name, 'happy')
  }
  setTimeout(() => {
    document.body.classList.remove('party')
    redrawFaces()
  }, 5000)
}

/* 2. The flow board: reports fly along the arrows; a FAIL comes back as a boomerang */

const FLOW = [
  { name: 'pm', x: 40 },
  { name: 'dev', x: 360 },
  { name: 'senior-qa', x: 680 },
]

const drawFlow = () => {
  const flow = $('flow')

  flow.querySelectorAll('.fbox').forEach(node => node.remove())

  for (const [index, step] of FLOW.entries()) {
    const box = document.createElement('div')

    box.className = 'fbox'
    box.id = `fbox-${step.name}`
    box.style.left = `${step.x}px`
    box.innerHTML = `<span class="fnum">${index + 1}</span>${av(step.name)}<div><b>${step.name}</b><small id="fstat-${step.name}">Waiting its turn</small></div>`
    flow.append(box)
  }
  // Arrows between the boxes, and the dashed FAIL loop under them.
  $('flow-svg').innerHTML = `<defs><marker id="arrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="12" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,1 L10,5 L0,9 z" fill="#a09cc0"/></marker><marker id="arrow-red" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="12" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,1 L10,5 L0,9 z" fill="#ff8787"/></marker></defs>
    <path d="M260,70 C300,70 320,70 360,70" class="farrow" marker-end="url(#arrow)"/>
    <path d="M580,70 C620,70 640,70 680,70" class="farrow" marker-end="url(#arrow)"/>
    <path d="M790,110 C790,190 470,190 470,110" class="floop-line" marker-end="url(#arrow-red)"/>`
  flow.insertAdjacentHTML('beforeend', '<span class="floop-tag">↺ If FAIL, back to dev</span>')
}

const flowPoint = (name, side) => {
  const box = $(`fbox-${name}`).getBoundingClientRect()

  return side === 'right' ? { x: box.right, y: box.top + box.height / 2 } : side === 'left' ? { x: box.left, y: box.top + box.height / 2 } : { x: box.left + box.width / 2, y: box.bottom }
}

const setStep = (name, text, cls) => {
  $(`fstat-${name}`).textContent = text
  $(`fbox-${name}`).className = `fbox ${cls}`
}

const work = async (name, text, ms) => {
  setStep(name, text, 'busy')
  setMood(name, 'busy')
  await sleep(ms)
}

const pass = async (from, to) => {
  const a = flowPoint(from, 'right')
  const b = flowPoint(to, 'left')

  setStep(from, 'Done', 'done')
  setMood(from, 'happy')
  play('whoosh')
  await fly(plane('paper'), [a, { x: a.x + 40, y: a.y - 70 }, { x: b.x - 40, y: b.y - 70 }, b], 900)
  play('catch')
  each(to, node => pulse(node, 'caught', 600))
  setMood(from, 'sleepy')
}

let isRunning = false

const runFlow = async () => {
  if (isRunning) {
    return
  }
  isRunning = true
  $('run-flow').disabled = true
  $('flow').scrollIntoView({ behavior: 'smooth', block: 'center' })
  drawFlow()
  $('flow-status').textContent = 'Running: PM drafts the ticket…'
  await sleep(500)
  await work('pm', 'Working · drafting', 1300)
  await pass('pm', 'dev')
  $('flow-status').textContent = 'Dev builds it…'
  await work('dev', 'Working · coding', 1400)
  await pass('dev', 'senior-qa')
  $('flow-status').textContent = 'QA tests it…'
  await work('senior-qa', 'Working · testing', 1400)

  // Round 1: QA says FAIL. The boomerang carries its report back to dev, who hears a knock.
  setStep('senior-qa', 'Done · FAIL', 'failed')
  setMood('senior-qa', 'sad')
  each('senior-qa', node => node.classList.add('sweating'))
  play('uhoh')
  $('flow-status').textContent = 'QA says FAIL: back to dev, round 2…'
  await sleep(700)
  const a = flowPoint('senior-qa', 'bottom')
  const b = flowPoint('dev', 'bottom')

  play('whoosh')
  await fly(plane('boomerang'), [a, { x: a.x, y: a.y + 120 }, { x: b.x, y: b.y + 120 }, b], 1300, true)
  play('knock')
  pulse($('fbox-dev'), 'knocked', 700)
  each('senior-qa', node => node.classList.remove('sweating'))
  setMood('senior-qa', 'sleepy')
  setStep('senior-qa', 'Waiting its turn', '')
  await work('dev', 'Working · round 2, fixing', 1400)
  await pass('dev', 'senior-qa')
  await work('senior-qa', 'Working · testing again', 1300)

  // Round 2: PASS. A stamp on QA's box, and everyone cheers.
  setStep('senior-qa', 'Done · PASS', 'done')
  $('fbox-senior-qa').insertAdjacentHTML('beforeend', '<span class="stamp pass small">PASS</span>')
  play('thud')
  await sleep(250)
  react('jump', 'senior-qa')

  for (const name of ['pm', 'dev']) {
    each(name, node => pulse(node, 'clap', 1400))
    setMood(name, 'happy')
  }
  confetti($('fbox-senior-qa').getBoundingClientRect(), 60)
  $('flow-status').textContent = 'Done in 2 rounds · $0.84 · PASS'
  await sleep(2600)

  for (const name of ['pm', 'dev', 'senior-qa']) {
    setMood(name, 'sleepy')
  }
  isRunning = false
  $('run-flow').disabled = false
}

/* Wiring */

const style = document.createElement('style')

style.textContent = FACE_CSS
document.head.append(style)
$('logo').innerHTML = face({ name: 'agent-deck', color: '#ff7a59' }, 'idle', { bare: true })
redrawFaces()
drawThread()
drawFlow()
setSky('auto')

$('sound').addEventListener('click', () => {
  soundOn = !soundOn
  ear().resume()
  $('sound').setAttribute('aria-pressed', String(soundOn))
  $('sound').textContent = soundOn ? '🔊 Sounds on (5)' : '🔇 Sounds off (5)'
  play('boop')
})
document.addEventListener('click', event => {
  const target = event.target.closest('button')

  if (!target) {
    return
  }

  if (target.dataset.stamp) {
    void stamp(target.dataset.stamp)
  } else if (target.dataset.react) {
    react(target.dataset.react)
  } else if (target.dataset.sky) {
    setSky(target.dataset.sky)
  } else if (target.dataset.office) {
    const name = target.dataset.office

    working.has(name) ? working.delete(name) : working.add(name)
    play(working.has(name) ? 'boop' : 'catch')
    redrawFaces()
  }
})
$('run-flow').addEventListener('click', () => void runFlow())
$('send').addEventListener('click', () => void send())
$('demo-send').addEventListener('click', () => void send())
$('spend').addEventListener('click', spend)
$('ring').addEventListener('click', ring)
$('alarm').addEventListener('click', ring)
$('party').addEventListener('click', party)
$('shuffle').addEventListener('click', () => {
  const idle = AGENTS.filter(agent => !working.has(agent.name))
  const pick = idle[Math.floor(Math.random() * idle.length)]

  if (pick) {
    working.add(pick.name)
    play('boop')
    redrawFaces()
    each(pick.name, node => {
      if (node.closest('.desks')) {
        pulse(node, 'stretch', 900)
      }
    })
  }
})
$('q').addEventListener('input', event => {
  if (event.target.value.trim().toLowerCase() === 'party') {
    party()
  }
})
