// The deck's fun layer: sounds made in the browser (off until you turn them on), things that fly
// along a curve (paper planes, the FAIL boomerang), stamps, the sky that follows the time of day,
// and party mode. The chat (deck.js) and the flow board (flows.js) call these on real events.

const $ = id => document.getElementById(id)
const isCalm = matchMedia('(prefers-reduced-motion: reduce)').matches

/* Sounds: made in the browser, no files. Off until you press the speaker. */

let ear = null
const fun = {
  isSoundOn: (() => {
    try {
      return localStorage.getItem('deck.sound') === 'true'
    } catch {
      return false
    }
  })(),
}
const audio = () => (ear ??= new AudioContext())

const tone = (freq, start, length, type = 'sine', gain = 0.16, slideTo) => {
  const ac = audio()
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
  const ac = audio()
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
  party: () => [523, 659, 784, 1047, 784, 1047, 1319].forEach((freq, index) => tone(freq, index * 0.11, 0.22, 'square', 0.06)),
}

export const play = name => {
  if (!fun.isSoundOn) {
    return
  }

  try {
    SOUNDS[name]?.()
  } catch {
    // a browser that will not make sound yet: nothing to do
  }
}

const drawSpeaker = () => {
  const button = $('sound-btn')

  if (!button) {
    return
  }
  button.setAttribute('aria-pressed', String(fun.isSoundOn))
  button.title = fun.isSoundOn ? 'Sounds are on. Click to turn them off.' : 'Turn on sounds: a boop when you send, a ta-da on PASS, an uh-oh on FAIL…'
  button.innerHTML = fun.isSoundOn
    ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>'
    : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4z"/><path d="M22 9l-6 6M16 9l6 6"/></svg>'
}

/* Little motions */

export const pulse = (node, cls, ms) => {
  if (!node) {
    return
  }
  node.classList.remove(cls)
  void node.offsetWidth
  node.classList.add(cls)
  setTimeout(() => node.classList.remove(cls), ms)
}

export const centerOf = node => {
  const box = node.getBoundingClientRect()

  return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
}

const bezier = (points, t) => {
  const [p0, p1, p2, p3] = points
  const u = 1 - t

  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  }
}

const PLANE = '<svg viewBox="0 0 40 40" width="34" height="34"><path d="M2 20 L38 4 L28 36 L18 24 Z" fill="#fff" stroke="#7c5cff" stroke-width="2.5" stroke-linejoin="round"/><path d="M38 4 L18 24 L16 33 L22 27" fill="#e6dcff" stroke="#7c5cff" stroke-width="2.5" stroke-linejoin="round"/></svg>'
const BOOMERANG = '<svg viewBox="0 0 40 40" width="34" height="34"><path d="M6 8 C 18 10, 22 18, 20 34 L 26 34 C 30 16, 24 6, 8 2 Z" fill="#ff6b6b" stroke="#c92a2a" stroke-width="2.5" stroke-linejoin="round"/></svg>'

// Something flies along a curve, in page coordinates: a paper plane (it points where it goes) or
// the FAIL boomerang (it spins). Resolves when it lands. Calm settings skip the flight.
export const fly = (kind, points, ms = 1000) =>
  new Promise(resolve => {
    if (isCalm || document.hidden) {
      resolve()

      return
    }
    const node = document.createElement('span')
    const isSpin = kind === 'boomerang'
    const start = performance.now()
    let isLanded = false
    const land = () => {
      if (!isLanded) {
        isLanded = true
        node.remove()
        resolve()
      }
    }

    node.className = `flyer ${kind}`
    node.innerHTML = isSpin ? BOOMERANG : PLANE
    $('fx').append(node)
    // A browser that stops drawing frames (a minimised window) must not leave planes hanging in the air.
    setTimeout(land, ms + 400)

    const step = now => {
      if (isLanded) {
        return
      }
      const t = Math.min(1, (now - start) / ms)
      const ease = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
      const at = bezier(points, ease)
      const ahead = bezier(points, Math.min(1, ease + 0.02))
      const angle = isSpin ? (now - start) * 1.2 : (Math.atan2(ahead.y - at.y, ahead.x - at.x) * 180) / Math.PI

      node.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -50%) rotate(${angle}deg)`

      if (t < 1) {
        requestAnimationFrame(step)
      } else {
        land()
      }
    }

    requestAnimationFrame(step)
  })

// The rubber stamp a finished mission gets: its verdict in one word.
const STAMPS = {
  'Pass with notes': 'NOTES',
  Pass: 'PASS',
  Done: 'DONE',
  Fail: 'FAIL',
  Blocked: 'BLOCKED',
  Failed: 'FAILED',
  Stopped: 'STOPPED',
  Cancelled: 'CANCELLED',
  Refused: 'REFUSED',
  'Lost track': 'LOST',
}

export const stampHtml = (verdict, extra = '') => {
  const word = STAMPS[verdict.word]

  return word ? `<span class="stamp ${verdict.kind} ${extra}" aria-hidden="true">${word}</span>` : ''
}

/* The sky follows the time of day */

const skyOf = hour => (hour < 6 ? 'night' : hour < 11 ? 'morning' : hour < 17 ? 'day' : hour < 20 ? 'evening' : 'night')

const setSky = () => {
  document.body.dataset.sky = skyOf(new Date().getHours())
}

/* Party mode: type "party" in a search box */

export const party = onDone => {
  if (document.body.classList.contains('party')) {
    return
  }
  document.body.classList.add('party')
  play('party')
  setTimeout(() => {
    document.body.classList.remove('party')
    onDone?.()
  }, 5000)
}

export const initFun = () => {
  setSky()
  setInterval(setSky, 5 * 60000)
  drawSpeaker()
  $('sound-btn')?.addEventListener('click', () => {
    fun.isSoundOn = !fun.isSoundOn

    try {
      localStorage.setItem('deck.sound', String(fun.isSoundOn))
    } catch {
      // not kept: it is on for this visit
    }

    if (fun.isSoundOn) {
      void audio().resume()
    }
    drawSpeaker()
    play('boop')
  })
  // Browsers start sound only after a click or key on the page.
  const wake = () => {
    if (fun.isSoundOn) {
      void audio().resume()
    }
  }

  addEventListener('pointerdown', wake, { once: true })
  addEventListener('keydown', wake, { once: true })
}
