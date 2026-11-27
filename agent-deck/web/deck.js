// Sortie in the browser: a chat app for your agents. Each agent is a conversation, each mission
// is a message, and the agent's answer comes back as a report card. The agents run in the Claude
// app: this page queues missions on the local server, and the Sortie panel there starts them.

import { initFlows } from '/flows.js'
import { centerOf, fly, initFun, party, play, pulse, stampHtml } from '/fun.js'
import { FACE_CSS, face, tint } from '/hooks/art.js'
import { initExtras } from '/extras.js'
import { initLearn } from '/learn.js'
import { initAttach } from '/attach.js'
import { initCreate } from '/create.js'
import { EFFORTS, MISSIONS, MODELS } from '/hooks/roster.js'
import { quip } from '/jokes.js'
import { scene } from '/scenes.js'

const TOKEN = document.querySelector('meta[name="deck-token"]').content
const $ = id => document.getElementById(id)
const isCalm = matchMedia('(prefers-reduced-motion: reduce)').matches

const LIVE = new Set(['pending', 'running', 'waiting'])
const HELD = new Set(['queued', 'dispatched', 'idle'])
const SOURCE = { user: 'Yours', project: 'Project', outside: 'Other model' }
const SOURCE_WORD = { user: 'yours', project: 'project', outside: 'other model' }
const ICON = {
  light:
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  dark: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
}

// Browser storage can be blocked: the page works without it, it only forgets.
const keep = {
  get(key, fallback) {
    try {
      const saved = localStorage.getItem(key)

      return saved === null ? fallback : JSON.parse(saved)
    } catch {
      return fallback
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      // not kept
    }
  },
}
const names = value => (Array.isArray(value) ? value.filter(one => typeof one === 'string') : [])
const dict = value => (value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {})

const esc = text =>
  String(text ?? '').replace(/[&<>"']/g, letter => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[letter])

// Lighter (amount above 0) or darker (below 0) version of a hex color.
const shade = (hex, amount) => {
  const value = parseInt(hex.slice(1), 16)
  const mix = channel => Math.round(amount < 0 ? channel * (1 + amount) : channel + (255 - channel) * amount)
  const [r, g, b] = [mix(value >> 16), mix((value >> 8) & 255), mix(value & 255)]

  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`
}

const clock = ms => {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  const pad = number => String(number).padStart(2, '0')
  const hours = Math.floor(seconds / 3600)

  return `${hours > 0 ? `${hours}:` : ''}${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`
}

const ago = ms => {
  const minutes = Math.round(ms / 60000)

  return minutes < 1 ? 'now' : minutes < 60 ? `${minutes} min` : minutes < 1440 ? `${Math.round(minutes / 60)} h` : `${Math.round(minutes / 1440)} d`
}

const timeOf = ms => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

const dayOf = ms => {
  const day = new Date(ms).toDateString()

  return day === new Date().toDateString()
    ? 'Today'
    : day === new Date(Date.now() - 86400000).toDateString()
      ? 'Yesterday'
      : new Date(ms).toLocaleDateString([], { day: 'numeric', month: 'short' })
}

const prefersDark = matchMedia('(prefers-color-scheme: dark)').matches
const state = {
  agents: [],
  // The agent apps (such as the Codex CLI) agents can run on instead of Claude, as the server found them.
  runners: [],
  feed: [],
  link: { online: false, sessions: 0 },
  isServerUp: true,
  isLoaded: false,
  skew: 0,
  selected: String(keep.get('deck.agent', '')),
  query: '',
  filter: 'all',
  theme: keep.get('deck.theme', prefersDark ? 'dark' : 'light') === 'dark' ? 'dark' : 'light',
  pinned: new Set(names(keep.get('deck.pinned', keep.get('deck.favorites', [])))),
  recent: names(keep.get('deck.recents', [])),
  unread: dict(keep.get('deck.unread', {})),
  drafts: dict(keep.get('deck.drafts', {})),
  past: dict(keep.get('deck.past', {})),
  groups: {},
  also: [],
  order: [],
  mention: { list: [], at: 0 },
  pal: { list: [], at: 0 },
}
const seen = new Set()
const sig = {}
const known = new Map()
// The flows board (flows.js), set up once the page is wired.
let flows = null
// Schedules, the agent editor, Send to…, search, notifications and the runner picker (extras.js).
let extras = null
// Ratings, lessons and each agent's notes: the feedback loop (learn.js).
let learn = null
// Images and documents attached to a mission, and pictures named in reports (attach.js).
let attach = null

const changed = (key, value) => {
  const text = JSON.stringify(value)

  if (sig[key] === text) {
    return false
  }
  sig[key] = text

  return true
}

const save = () => {
  keep.set('deck.pinned', [...state.pinned])
  keep.set('deck.recents', state.recent)
  keep.set('deck.unread', state.unread)
  keep.set('deck.drafts', state.drafts)
  keep.set('deck.past', state.past)
}

const api = async (path, body) => {
  const response = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'x-deck-token': TOKEN, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await response.json().catch(() => ({}))

  if (!response.ok) {
    throw new Error(data.error ?? `Request failed (${response.status}).`)
  }

  return data
}

/* What the data says */
const byName = name => state.agents.find(agent => agent.name === name)
const agentOf = name => byName(name) ?? { name, description: '', source: 'project', color: '', category: '' }
const colorOf = agent => tint(agent.name, agent.color)
const missionsOf = name => state.feed.filter(op => op.agent === name)
const isBusy = name => state.feed.some(op => op.agent === name && LIVE.has(op.status))
const isFinal = status => !LIVE.has(status) && !HELD.has(status)
const nowOf = op => (op.trail.length > 0 ? op.trail[op.trail.length - 1] : op.label.split('\n')[0]?.trim()) || 'Getting started'
const kindWord = agent => agent.category || `${SOURCE_WORD[agent.source] ?? 'project'}`
const isOutside = agent => agent.source === 'outside'
// The agent app one of your agents runs in instead of Claude (the Codex CLI), or ''.
const RUNNER_NAMES = { codex: 'Codex CLI' }
const appOf = agent => (agent?.runsOn ? RUNNER_NAMES[agent.runsOn] ?? agent.runsOn : '')
const accessWord = agent => (agent?.runnerAccess === 'write' ? 'can edit files' : 'read only')
// Agents that need no Claude app linked: the ones on other models, and the ones in another agent app.
const needsNoLink = agent => isOutside(agent) || Boolean(agent?.runsOn)
// Where an agent's answers come from: Claude in the app, another model through its API, or another agent app.
const engineOf = agent => (isOutside(agent) ? `${agent.model || 'model'} · ${agent.provider || 'API'}` : agent.runsOn ? `${appOf(agent)} · ${accessWord(agent)}` : 'Claude')

// The Claude model an agent runs on, as the deck names it: an alias from the list, or a full id
// such as claude-haiku-5-5 read as "Haiku 5.5".
const modelInfo = id => {
  const known = MODELS.find(one => one.id === (id ?? ''))

  if (known) {
    return known
  }
  const parts = /^claude-([a-z]+)-(\d+)(?:-(\d+))?/.exec(String(id))
  const label = parts ? `${parts[1][0].toUpperCase()}${parts[1].slice(1)} ${parts[2]}${parts[3] ? `.${parts[3]}` : ''}` : String(id)

  return { id, label, short: label.split(' ')[0], tag: 'set in its file', note: 'named in its agent file', price: '' }
}
const modelShort = agent => (isOutside(agent) ? agent.provider || 'API' : agent.runsOn ? appOf(agent).split(' ')[0] : modelInfo(agent.claudeModel ?? '').short)

// The Model menu: your own agents only, since the choice is saved in the agent's file.
const modelPicker = agent => {
  if (isOutside(agent)) {
    return ''
  }
  const current = agent.runsOn ? `app:${agent.runsOn}:${agent.runnerAccess === 'write' ? 'write' : 'read'}` : (agent.claudeModel ?? '')
  const claude = agent.claudeModel ?? ''
  const choices = MODELS.some(one => one.id === claude) ? MODELS : [...MODELS, modelInfo(claude)]
  const options = choices.map(one => `<option value="${esc(one.id)}"${one.id === current ? ' selected' : ''}>${esc(one.label)} — ${esc(one.tag)}</option>`).join('')
  // Another agent app shows when this PC has it, or when the agent already runs in it.
  const apps = Object.keys(RUNNER_NAMES).filter(id => state.runners.some(one => one.id === id) || agent.runsOn === id)
  const appOptions = apps
    .flatMap(id => [
      [`app:${id}:read`, `${RUNNER_NAMES[id]} — read only`],
      [`app:${id}:write`, `${RUNNER_NAMES[id]} — can edit files`],
    ])
    .map(([value, label]) => `<option value="${esc(value)}"${value === current ? ' selected' : ''}>${esc(label)}${state.runners.some(one => value.startsWith(`app:${one.id}:`)) ? '' : ' (not found)'}</option>`)
    .join('')
  const title = agent.canPickModel
    ? 'What this agent runs on: a Claude model, or another agent app on this PC (such as the Codex CLI). Saved in its agent file.'
    : "A project agent: set model: in the project's agent file."

  return `<label class="modelpick" title="${esc(title)}"><span>Runs on</span><select data-model-for="${esc(agent.name)}"${agent.canPickModel ? '' : ' disabled'}><optgroup label="Claude">${options}</optgroup>${appOptions && agent.canPickModel ? `<optgroup label="Another agent app">${appOptions}</optgroup>` : ''}</select></label>`
}

// The Effort menu, beside Model: how hard the agent thinks, saved in its file the same way.
const effortInfo = id => EFFORTS.find(one => one.id === (id ?? '')) ?? EFFORTS[0]
const effortPicker = agent => {
  if (isOutside(agent) || agent.runsOn) {
    return ''
  }
  const current = agent.claudeEffort ?? ''
  const options = EFFORTS.map(one => `<option value="${esc(one.id)}"${one.id === current ? ' selected' : ''}>${esc(one.label)}</option>`).join('')
  const title = agent.canPickModel ? `How hard it thinks. ${effortInfo(current).note}. Saved in its agent file.` : "A project agent: set effort: in the project's agent file."

  return `<label class="modelpick" title="${esc(title)}"><span>Effort</span><select data-effort-for="${esc(agent.name)}"${agent.canPickModel ? '' : ' disabled'}>${options}</select></label>`
}

// What a mission has used so far, as the app counts it: "$0.42 · 1.2M tokens".
const usageText = op => {
  const tokens = Number(op.tokens) || 0
  const cost = Number(op.cost) || 0

  if (tokens === 0 && cost === 0) {
    return ''
  }
  const amount = tokens >= 1e6 ? `${(tokens / 1e6).toFixed(1)}M` : tokens >= 1e3 ? `${Math.round(tokens / 1e3)}k` : String(tokens)

  return `${cost > 0 ? `$${cost < 0.01 ? cost.toFixed(3) : cost.toFixed(2)} · ` : ''}${amount} tokens`
}

// A few seconds of reaction after a mission ends: happy after a pass, sweating after a fail.
const reactions = new Map()
const reactionOf = name => {
  const one = reactions.get(name)

  return one && Date.now() < one.until ? one : undefined
}

// Past an hour on one mission, an agent's hair stands up.
const isFrazzled = name => state.feed.some(op => op.agent === name && LIVE.has(op.status) && Date.now() - state.skew - op.startedAt > 3600000)

// An agent with nothing to do sleeps until a mission wakes it.
const avatar = (agent, mood) => {
  const busy = isBusy(agent.name)
  const react = reactionOf(agent.name)
  const look = mood ?? (react ? (react.kind === 'fail' ? 'sad' : 'happy') : busy ? 'busy' : 'sleepy')
  const classes = ['av', busy ? 'busy' : '', react?.kind === 'fail' ? 'sweating' : '', isFrazzled(agent.name) ? 'messy' : '']

  return `<span class="${classes.filter(Boolean).join(' ')}" data-av="${esc(agent.name)}" style="--bg:${shade(colorOf(agent), 0.74)}">${face(agent, look, { bare: true })}</span>`
}

const matches = (agent, query) => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const hay = `${agent.name} ${agent.description} ${agent.category ?? ''}`.toLowerCase()

  return words.every(word => hay.includes(word))
}

// Best match first: the exact name, then names that start with the words, then names that hold them.
const ranked = (agents, query) => {
  const want = query.trim().toLowerCase()
  const score = agent => {
    const name = agent.name.toLowerCase()

    return name === want ? 0 : name.startsWith(want) ? 1 : name.includes(want) ? 2 : 3
  }

  return agents
    .filter(agent => matches(agent, query))
    .map((agent, index) => ({ agent, index, score: score(agent) }))
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .map(one => one.agent)
}

// The verdict a card shows: from the mission's state, or from the first verdict word in the report.
const verdictOf = op => {
  const fixed = {
    pending: ['Starting', 'wait'],
    running: ['Working', 'wait'],
    waiting: ['Waiting', 'wait'],
    queued: [state.link.online ? 'Waiting' : 'Waiting for the link', 'wait'],
    dispatched: ['On its way', 'wait'],
    idle: ['Resting', 'wait'],
    refused: ['Refused', 'fail'],
    failed: ['Failed', 'fail'],
    killed: ['Stopped', 'fail'],
    unconfirmed: ['Not confirmed', 'note'],
    cancelled: ['Cancelled', 'note'],
    lost: ['Lost track', 'note'],
  }[op.status]

  if (fixed !== undefined) {
    return { word: fixed[0], kind: fixed[1] }
  }
  const found = /\b(PASS WITH NOTES|PASS|FAIL|BLOCKED)\b/.exec(op.report.slice(0, 1500))
  const words = { 'PASS WITH NOTES': ['Pass with notes', 'note'], PASS: ['Pass', 'pass'], FAIL: ['Fail', 'fail'], BLOCKED: ['Blocked', 'fail'] }
  const [word, kind] = found ? words[found[1]] : ['Done', 'pass']

  return { word, kind }
}

const plain = line =>
  line
    .replace(/^#+\s*/, '')
    .replace(/^[-*>]\s+/, '')
    .replace(/\*\*/g, '')
    .replace(/`/g, '')
    .trim()

// A line or two from the report for the card: its first real sentence.
const summaryOf = op => {
  const lines = op.report.split('\n').map(line => line.trim()).filter(Boolean)
  const body = lines.find(line => !line.startsWith('#') && !line.startsWith('|') && !/^[-=*_]{3,}$/.test(line) && plain(line).length > 24)
  const text = plain(body ?? lines[0] ?? '')

  return text.length > 260 ? `${text.slice(0, 259)}…` : text
}

/* A report, drawn from the agent's Markdown. Every piece of text is escaped first. */
// Links open in a new tab; only http and https. A picture's Markdown keeps its words: the pictures
// themselves show under the report (attach.js).
const LINK = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(^|[\s(])(https?:\/\/[^\s<]+[^\s<.,;:!?)\]])/g
const linkHtml = (url, label) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`
const inline = text =>
  esc(text)
    .replace(/!\[([^\]]*)\]\([^)\s]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(LINK, (whole, label, url, lead, bare) => (url ? linkHtml(url, label) : `${lead}${linkHtml(bare, bare)}`))

const markdown = source => {
  const out = []
  let para = []
  let items = null
  let rows = null
  let code = null
  const cells = line =>
    line
      .trim()
      .replace(/^\||\|$/g, '')
      .split('|')
      .map(cell => cell.trim())
  const flush = () => {
    if (para.length > 0) {
      out.push(`<p>${para.map(inline).join('<br>')}</p>`)
      para = []
    }

    if (items !== null) {
      out.push(`<${items.tag}>${items.list.map(item => `<li>${inline(item)}</li>`).join('')}</${items.tag}>`)
      items = null
    }

    if (rows !== null) {
      const body = rows.filter(row => !row.every(cell => /^:?-{2,}:?$/.test(cell)))
      const [head = [], ...rest] = body

      out.push(
        `<div class="table"><table><thead><tr>${head.map(cell => `<th>${inline(cell)}</th>`).join('')}</tr></thead><tbody>${rest
          .map(row => `<tr>${row.map(cell => `<td>${inline(cell)}</td>`).join('')}</tr>`)
          .join('')}</tbody></table></div>`,
      )
      rows = null
    }
  }

  for (const raw of String(source).replace(/\r/g, '').split('\n')) {
    const line = raw.trimEnd()

    if (code !== null) {
      if (/^\s*```/.test(line)) {
        out.push(`<pre>${esc(code.join('\n'))}</pre>`)
        code = null
      } else {
        code.push(raw)
      }
      continue
    }

    if (/^\s*```/.test(line)) {
      flush()
      code = []
      continue
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line)
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line)

    if (line.trim() === '') {
      flush()
    } else if (/^\s*\|/.test(line)) {
      if (rows === null) {
        flush()
        rows = []
      }
      rows.push(cells(line))
    } else if (heading !== null) {
      flush()
      const tag = heading[1].length <= 2 ? 'h3' : heading[1].length === 3 ? 'h4' : 'h5'

      out.push(`<${tag}>${inline(heading[2])}</${tag}>`)
    } else if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      flush()
      out.push('<hr>')
    } else if (bullet !== null || numbered !== null) {
      const tag = bullet !== null ? 'ul' : 'ol'

      if (items === null || items.tag !== tag) {
        flush()
        items = { tag, list: [] }
      }
      items.list.push((bullet ?? numbered)[1])
    } else if (/^\s*>/.test(line)) {
      flush()
      out.push(`<blockquote>${inline(line.replace(/^\s*>\s?/, ''))}</blockquote>`)
    } else if (items !== null && /^\s{2,}\S/.test(raw)) {
      items.list[items.list.length - 1] += ` ${line.trim()}`
    } else {
      if (items !== null || rows !== null) {
        flush()
      }
      para.push(line)
    }
  }

  if (code !== null) {
    out.push(`<pre>${esc(code.join('\n'))}</pre>`)
  }
  flush()

  return out.join('')
}

/* Contacts */
const rowHtml = agent => {
  const last = missionsOf(agent.name)[0]
  const busy = isBusy(agent.name)
  const draft = state.drafts[agent.name]
  const sub = busy
    ? '<span class="mini-typing"><i></i><i></i><i></i></span>working on it'
    : draft
      ? `<span class="draft">Draft:</span> ${esc(draft)}`
      : esc(last ? last.text : agent.description || 'No description in its file yet.')
  const unread = state.unread[agent.name]
  const when = last ? ago(Date.now() - state.skew - (last.endedAt || last.startedAt)) : ''

  return `<div class="row${agent.name === state.selected ? ' on' : ''}" role="option" tabindex="0" aria-selected="${agent.name === state.selected}" data-name="${esc(agent.name)}">
    <span class="holder">${avatar(agent)}<i class="dot${busy ? ' live' : ''}"></i></span>
    <div class="meta"><div class="name">${esc(agent.name)}${isOutside(agent) ? `<span class="model">${esc(agent.provider || 'API')}</span>` : agent.runsOn ? `<span class="model">${esc(appOf(agent).split(' ')[0])}</span>` : ''}${state.pinned.has(agent.name) ? '<span class="pin">\u{1F4CC}</span>' : ''}</div><div class="sub">${sub}</div></div>
    <div class="side-end"><span class="time">${when}</span>${unread ? `<span class="badge">${unread}</span>` : ''}</div></div>`
}

const filters = () => {
  const categories = [...new Set(state.agents.map(agent => agent.category).filter(Boolean))].sort()

  return [
    ['all', 'All', 'var(--ink)', () => true],
    ['user', 'Yours', '#7c5cff', agent => agent.source === 'user'],
    ['project', 'Project', '#14b8a6', agent => agent.source === 'project'],
    ['outside', 'Other models', '#ec4899', isOutside],
    ...categories.map(name => [`cat:${name}`, name, tint(name, ''), agent => agent.category === name]),
    ['busy', 'Working', '#22c55e', agent => isBusy(agent.name)],
  ]
}

const drawCats = () => {
  const list = filters().map(([key, label, color, test]) => [key, label, color, state.agents.filter(test).length])

  if (!changed('cats', [list, state.filter])) {
    return
  }
  $('cats').innerHTML = list
    .filter(([key, , , count]) => key === 'all' || key === state.filter || count > 0)
    .map(([key, label, color, count]) => `<button class="cat" type="button" style="--c:${color}" aria-pressed="${state.filter === key}" data-cat="${esc(key)}"><i></i>${esc(label)} <em>${count}</em></button>`)
    .join('')
}

const drawList = () => {
  const busy = state.agents.filter(agent => isBusy(agent.name)).map(agent => agent.name)
  const lasts = state.agents.map(agent => missionsOf(agent.name)[0]?.id ?? '')
  const key = [state.agents, state.query, state.filter, state.selected, [...state.pinned], state.recent, state.unread, state.drafts, busy, lasts, Math.floor(Date.now() / 60000), [...reactions.keys()].filter(reactionOf)]

  if (!changed('list', key)) {
    return
  }
  const test = (filters().find(one => one[0] === state.filter) ?? filters()[0])[3]
  const shown = state.agents.filter(agent => test(agent) && matches(agent, state.query))
  const parts = []
  const order = []
  // Each agent shows once: one already under Pinned, Working now or Recent is left out of A to Z.
  const placed = new Set()
  const add = agent => {
    order.push(agent.name)
    placed.add(agent.name)
    parts.push(rowHtml(agent))
  }

  if (state.query.trim() === '') {
    const pinned = shown.filter(agent => state.pinned.has(agent.name))
    const working = shown.filter(agent => isBusy(agent.name) && !state.pinned.has(agent.name))
    const recent = state.recent.map(byName).filter(agent => agent && shown.includes(agent) && !pinned.includes(agent) && !working.includes(agent))

    if (pinned.length > 0) {
      parts.push('<div class="sec">Pinned</div>')
      pinned.forEach(add)
    }

    if (working.length > 0) {
      parts.push('<div class="sec">Working now</div>')
      working.forEach(add)
    }

    if (recent.length > 0) {
      parts.push('<div class="sec">Recent</div>')
      recent.slice(0, 5).forEach(add)
    }
  }
  let letter = ''
  const letters = []
  const rest = shown.filter(agent => !placed.has(agent.name))

  for (const agent of rest.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }))) {
    const first = (agent.name[0] ?? '#').toUpperCase()

    if (first !== letter) {
      letter = first
      letters.push(letter)
      parts.push(`<div class="sec" id="sec-${esc(letter)}">${esc(letter)}</div>`)
    }
    add(agent)
  }
  state.order = [...new Set(order)]
  $('list').innerHTML =
    state.agents.length === 0
      ? `<p class="sub" style="padding:16px">${state.isServerUp ? 'Loading your agents…' : 'The deck server is not answering.'}</p>`
      : shown.length > 0
        ? parts.join('')
        : '<p class="sub" style="padding:16px">No agent matches. Try another word.</p>'
  $('az').innerHTML = letters.length > 8 ? letters.map(one => `<button type="button" data-letter="${esc(one)}">${esc(one)}</button>`).join('') : ''
  $('q').placeholder = `Search ${state.agents.length} agents`
  $('totals').textContent = `${state.agents.length} agents · ${busy.length} working`
}

/* Conversation */
const drawHead = () => {
  const agent = byName(state.selected)

  if (agent === undefined) {
    if (changed('head', ['none'])) {
      $('head').innerHTML = '<div class="who"><span class="grow"><h2>Sortie</h2><div class="status">Pick an agent on the left.</div></span></div>'
    }

    return
  }
  const job = state.feed.find(op => op.agent === agent.name && LIVE.has(op.status))
  const now = job ? nowOf(job) : ''

  // An open Model menu is not redrawn under the pointer.
  if (document.activeElement?.matches?.('#head select')) {
    return
  }

  if (!changed('head', [agent, now, state.pinned.has(agent.name), isBusy(agent.name), reactionOf(agent.name)?.kind ?? '', isFrazzled(agent.name)])) {
    return
  }
  const status = job
    ? `<div class="status live">● Working · ${esc(now)}</div>`
    : `<div class="status">${needsNoLink(agent) ? esc(engineOf(agent)) : `${esc(kindWord(agent) === 'yours' ? 'your' : kindWord(agent))} agent`} · ready</div>`

  $('head').innerHTML = `<button class="who" id="who" type="button" title="About this agent">${avatar(agent)}<span class="grow"><h2>${esc(agent.name)}</h2>${status}</span></button>
    ${modelPicker(agent)}${effortPicker(agent)}<button class="ghost" id="pin" type="button">${state.pinned.has(agent.name) ? 'Unpin' : 'Pin'}</button>`
}

const drawBanner = () => {
  const chosen = byName(state.selected)
  const text = !state.isServerUp
    ? 'The deck server is not answering. Start it again with npm start in the agent-deck folder.'
    : !state.link.online && state.isLoaded && !(chosen && needsNoLink(chosen))
      ? 'Claude is not linked. Open the Claude app and type /deck there. Missions you send now wait until then.'
      : ''

  if (!changed('banner', [text])) {
    return
  }
  $('banner').hidden = text === ''
  $('banner').textContent = text
}

// An open profile, drawn again after a change it shows (such as where the agent runs).
const redrawProfile = () => {
  if (!$('profile').hidden) {
    drawProfile()
  }
}

const drawProfile = () => {
  const agent = byName(state.selected)

  if (agent === undefined) {
    return
  }
  const mine = missionsOf(agent.name)
  const ended = mine.filter(op => isFinal(op.status))
  const good = ended.filter(op => ['pass', 'note'].includes(verdictOf(op).kind)).length
  const timed = ended.filter(op => op.endedAt > op.startedAt)
  const minutes = timed.length > 0 ? Math.round(timed.reduce((sum, op) => sum + (op.endedAt - op.startedAt), 0) / timed.length / 60000) : 0
  const file = isOutside(agent)
    ? `~/.claude/agent-deck/agents/${agent.name}.md`
    : agent.source === 'user'
      ? `~/.claude/agents/${agent.name}.md`
      : `.claude/agents/${agent.name}.md in the open project`
  const runsOn = modelInfo(agent.claudeModel ?? '')
  const app = state.runners.find(one => one.id === agent.runsOn)
  const engine = isOutside(agent)
    ? `<p>Runs on <b>${esc(agent.model || 'its model')}</b> through ${esc(agent.provider || 'its API')}. It writes answers only: it can't read files, run commands or use tools.</p>`
    : agent.runsOn
    ? `<p>Runs in the <b>${esc(appOf(agent))}</b> on this PC${app ? ` (${esc(app.version)})` : ' — not found on this PC right now'}, with your own sign-in there. <b>${esc(accessWord(agent)[0].toUpperCase() + accessWord(agent).slice(1))}</b>${agent.runnerAccess === 'write' ? ': it may change files in its folder and its notes, nowhere else' : ': it reads files and runs commands that change nothing'}. It needs no Claude app linked.</p>
      <form class="appset" data-app-for="${esc(agent.name)}">
        <label>Starts in <input name="folder" value="${esc(agent.runnerFolder || '')}" placeholder="your home folder" autocomplete="off" /></label>
        <label>Model <input name="model" value="${esc(agent.runnerModel || '')}" placeholder="the app's own default" autocomplete="off" /></label>
        <button class="ghost" type="submit">Save</button>
      </form>`
    : `<p>Runs on <b>${esc(runsOn.label)}</b>: ${esc(runsOn.note)}.${runsOn.price ? ` API price per million tokens, in / out: ${esc(runsOn.price)}.` : ''} Effort: <b>${esc(effortInfo(agent.claudeEffort).label)}</b>. ${agent.canPickModel ? 'Change them with the Model and Effort menus at the top.' : "Change them in the project's agent file."}</p>`
  const notes = `<button class="ghost" type="button" data-notes-agent="${esc(agent.name)}">Notes &amp; lessons${agent.taught ? ` (${agent.taught})` : ''}</button>`
  const tools = agent.canPickModel
    ? `<div class="ptools"><button class="ghost" type="button" data-edit-agent="${esc(agent.name)}">Edit instructions</button><button class="ghost" type="button" data-schedule-agent="${esc(agent.name)}">Schedule…</button>${notes}</div>`
    : `<div class="ptools"><button class="ghost" type="button" data-schedule-agent="${esc(agent.name)}">Schedule…</button>${notes}</div>`
  const tags = [agent.category ? `<span class="tag" style="--c:${tint(agent.category, '')}">${esc(agent.category)}</span>` : '', `<span class="tag" style="--c:var(--brand)">${esc(SOURCE[agent.source] ?? 'Project')}</span>`]

  $('profile').innerHTML = `${tags.join('')}<p>${esc(agent.description || 'No description in its file yet.')}</p>${engine}
    <div class="stats"><div><b>${mine.length}</b><span>${mine.length === 1 ? 'mission' : 'missions'}</span></div><div><b>${ended.length > 0 ? Math.round((good / ended.length) * 100) : 0}%</b><span>finished well</span></div><div><b>${minutes}m</b><span>usual time</span></div></div>
    ${tools}<div class="file">${esc(file)}</div><button class="ghost" id="profile-close" type="button">Close</button>`
}

// The Stop button's "Sure?" step lives here, not on the button: the chat redraws each time the
// agent moves on, and a redraw must not forget the first click.
const STOP_ARM_MS = 4000
const stopArm = { id: '', until: 0, sending: '' }
const isArmed = id => id !== '' && stopArm.id === id && Date.now() < stopArm.until
const stopLook = (id, word) => {
  const isSending = stopArm.sending === id
  const armed = !isSending && isArmed(id)

  return { isSending, armed, text: isSending ? 'Stopping…' : armed ? 'Sure? Stop it' : word }
}
const stopButton = (id, word, kind) => {
  const look = stopLook(id, word)

  return `<button class="${kind}${look.armed ? ' armed' : ''}" type="button" data-stop="${esc(id)}" data-label="${esc(word)}"${look.isSending ? ' disabled' : ''}>${esc(look.text)}</button>`
}
const paintStops = () => {
  for (const node of document.querySelectorAll('[data-stop]')) {
    const look = stopLook(node.dataset.stop ?? '', node.dataset.label ?? 'Stop')

    node.disabled = look.isSending
    node.classList.toggle('armed', look.armed)
    node.textContent = look.text
  }
}

// On a working card: a coffee after 20 minutes, a second one after an hour, and a coin jar that
// fills with what the run has cost (it wobbles past half a dollar).
const PRICEY = 0.5
const perks = op => {
  const minutes = (Date.now() - state.skew - op.startedAt) / 60000
  const mugs = minutes >= 60 ? 2 : minutes >= 20 ? 1 : 0
  const cost = Number(op.cost) || 0
  const coins = Math.min(14, Math.round(cost / 0.05))
  const jar =
    cost > 0
      ? `<span class="jar-wrap${cost > PRICEY ? ' pricey' : ''}" title="What this run has cost so far"><svg class="jar" viewBox="0 0 60 70" aria-hidden="true"><path d="M14 10 h32 v6 c6 4 8 10 8 18 v20 c0 8 -6 14 -14 14 h-20 c-8 0 -14 -6 -14 -14 v-20 c0 -8 2 -14 8 -18 z" fill="rgba(255,255,255,0.55)" stroke="currentColor" stroke-width="3"/>${Array.from(
          { length: coins },
          (_, index) => `<ellipse cx="${22 + (index % 3) * 8}" cy="${62 - Math.floor(index / 3) * 6}" rx="7" ry="3.2" fill="#f5c542" stroke="#b8860b" stroke-width="1.5"/>`,
        ).join('')}<rect x="12" y="4" width="36" height="8" rx="3" fill="currentColor"/></svg>$${cost < 0.01 ? cost.toFixed(3) : cost.toFixed(2)}</span>`
      : ''
  const coffee = '<span class="mug" title="Long run: coffee refilled">☕<i class="steam"></i></span>'.repeat(mugs)

  return mugs || jar ? `<span class="perks">${coffee}${jar}</span>` : ''
}

const liveCard = op => {
  const now = nowOf(op)
  const before = op.trail.slice(0, -1).slice(-5)
  const steps = [...before.map(text => `<div class="step done"><b>✓</b><span>${esc(text)}</span></div>`), `<div class="step now"><b></b><span>${esc(now)}</span></div>`]

  const agent = agentOf(op.agent)

  const stop = op.stopping ? '<span class="stopping">Stopping…</span>' : stopButton(op.id, 'Stop', 'ghost stop')

  return `<div class="card"><h4>${op.stopping ? 'Stopping…' : 'Working on it'} <span class="clock status live" data-since="${op.startedAt}">${clock(Date.now() - state.skew - op.startedAt)}</span></h4>
    ${scene(agent, { busy: face(agent, 'busy', { bare: true }), happy: face(agent, 'happy', { bare: true }) })}${steps.join('')}<div class="foot"><span>Started ${timeOf(op.startedAt)} · ${op.runner ? `working in the ${esc(RUNNER_NAMES[op.runner] ?? op.runner)} on this PC${usageText(op) ? ` · ${esc(usageText(op))} so far` : ''}` : op.outside ? `answering through ${esc(agentOf(op.agent).provider || 'its API')}` : `${op.model ? `on ${esc(modelInfo(op.model).label)} · ` : ''}${usageText(op) ? `${esc(usageText(op))} so far · ` : ''}follow it in the Claude app`}</span>${perks(op)}${stop}</div></div>`
}

const heldText = op =>
  ({
    queued: op.runner
      ? `In line. The ${RUNNER_NAMES[op.runner] ?? op.runner} runs a couple of missions at a time.`
      : op.outside
      ? 'In line. A few others are answering first.'
      : state.link.online
        ? 'Got it. Claude will pick this up in a moment.'
        : 'Got it. Claude is not linked right now, so this waits until it is.',
    dispatched: 'On my way. Claude is starting me now.',
    idle: 'Resting for now. Send me a message in Claude to wake me up.',
  })[op.status] ?? 'Waiting.'

const finalCard = op => {
  const verdict = verdictOf(op)
  const summary = op.report ? summaryOf(op) : op.note || (op.status === 'completed' ? 'Finished. The full answer is in the Claude app.' : '')
  const buttons = [
    op.report ? `<button class="ghost" type="button" data-report="${esc(op.id)}">Open report</button>` : '',
    // A flow step's brief lives on the server; sending its title again would lose the reports in it.
    op.flow ? '' : `<button class="ghost" type="button" data-again="${esc(op.id)}">Send again</button>`,
  ]

  const used = usageText(op)

  return `<div class="card has-stamp"><h4>${op.report ? 'Report' : 'Mission ended'} <span class="verdict ${verdict.kind}">${esc(verdict.word)}</span></h4><p>${esc(summary)}</p>${used ? `<p class="used">Used ${esc(used)}${op.model ? ` on ${esc(modelInfo(op.model).label)}` : ''}</p>` : ''}<div class="foot" style="justify-content:flex-start;flex-wrap:wrap">${buttons.join('')}${learn?.feedbackRow(op) ?? ''}</div>${stampHtml(verdict)}</div>`
}

const drawThread = () => {
  const agent = byName(state.selected)
  const thread = $('thread')

  if (agent === undefined) {
    if (changed('thread', ['none', state.isServerUp])) {
      thread.innerHTML = ''
    }

    return
  }
  const mine = [...missionsOf(agent.name)].reverse()
  const isNewAgent = sig.threadAgent !== agent.name

  // The coffee and the coin jar change on their own: every 20 minutes and every 5 cents.
  const perkStep = op => (LIVE.has(op.status) ? [Math.floor((Date.now() - state.skew - op.startedAt) / 1200000), Math.round((Number(op.cost) || 0) * 20)] : 0)

  if (
    !changed('thread', [
      agent.name,
      agent.description,
      mine.map(op => [op.id, op.status, op.trail, op.report.length, op.note, op.stopping, perkStep(op)]),
      state.link.online,
      state.groups,
      reactionOf(agent.name)?.kind ?? '',
    ])
  ) {
    return
  }
  const wasAtEnd = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 90
  const msg = (key, side, html) => `<div class="msg ${side}" data-key="${esc(key)}">${side === 'them' ? avatar(agent) : ''}<div>${html}</div></div>`
  const parts = []
  let day = ''

  if (mine.length === 0) {
    const ideas = (MISSIONS[agent.name] ?? []).map(mission => `<button class="chip" type="button" data-fill="${esc(mission.text)}">${esc(mission.label)}</button>`).join('')

    parts.push('<div class="day">Today</div>')
    parts.push(
      msg(
        `intro:${agent.name}`,
        'them',
        `<div class="bubble"><i>*yawn*</i> Hi! I'm <b>${esc(agent.name)}</b>. ${esc(agent.description || 'Tell me what you need.')}\nSend me a mission and I'm wide awake.${ideas ? `<div class="ideas">${ideas}</div>` : ''}</div>`,
      ),
    )
  }

  for (const op of mine) {
    const label = dayOf(op.startedAt)
    const also = state.groups[op.id] ?? []
    const origin = op.flow
      ? `<span class="origin">Flow · ${esc(op.flow.name)} · step ${esc(op.flow.step)} of ${esc(op.flow.of)}</span>\n`
      : op.schedule
        ? '<span class="origin">Scheduled</span>\n'
        : op.origin === 'app'
          ? '<span class="origin">Started in Claude</span>\n'
          : ''

    if (label !== day) {
      day = label
      parts.push(`<div class="day">${esc(label)}</div>`)
    }
    parts.push(
      msg(
        `${op.id}:me`,
        'me',
        `<div class="bubble">${origin}${esc(op.text)}${also.length > 0 ? `<div class="also-to">${also.map(name => `<span>+ ${esc(name)}</span>`).join('')}</div>` : ''}</div>${attach?.filesHtml(op) ?? ''}<div class="stamp">${timeOf(op.startedAt)}</div>`,
      ),
    )

    if (LIVE.has(op.status)) {
      parts.push(msg(`${op.id}:live`, 'them', liveCard(op)), msg(`${op.id}:typing`, 'them', '<div class="bubble"><span class="typing"><i></i><i></i><i></i></span></div>'))
    } else if (HELD.has(op.status)) {
      const cancel = op.status === 'idle' || op.stopping ? '' : `<div class="ideas">${stopButton(op.id, 'Cancel', 'chip stop')}</div>`

      parts.push(msg(`${op.id}:held:${op.status}`, 'them', `<div class="bubble">${esc(heldText(op))}${cancel}</div>`))
    } else {
      parts.push(msg(`${op.id}:final`, 'them', finalCard(op)))
    }
  }
  thread.innerHTML = parts.join('')
  attach?.hydrate(thread)
  let hasNew = false

  for (const node of thread.querySelectorAll('.msg')) {
    if (!seen.has(node.dataset.key)) {
      seen.add(node.dataset.key)

      if (!isNewAgent) {
        node.classList.add('new')
        hasNew = true
      }
    }
  }
  sig.threadAgent = agent.name

  if (isNewAgent || hasNew || wasAtEnd) {
    thread.scrollTop = thread.scrollHeight
  }
}

const drawQuick = () => {
  const agent = byName(state.selected)

  if (agent === undefined) {
    return
  }
  const past = names(state.past[agent.name]).slice(0, 3)

  if (!changed('quick', [agent.name, agent.color, past])) {
    return
  }
  const quick = (MISSIONS[agent.name] ?? []).map(mission => `<button class="chip" type="button" data-fill="${esc(mission.text)}">${esc(mission.label)}</button>`)
  const again = past.map(text => `<button class="chip past" type="button" data-fill="${esc(text)}" title="${esc(text)}">↻ ${esc(text.length > 40 ? `${text.slice(0, 39)}…` : text)}</button>`)

  $('quick').innerHTML = [...quick, ...again].join('')
  $('msg').placeholder = `Give ${agent.name} a mission`
  $('chat').style.setProperty('--tone', colorOf(agent))
}

const drawAlso = () => {
  const box = $('also')

  box.hidden = state.also.length === 0
  box.innerHTML = `Also send to ${state.also
    .map(name => `<span class="pill">${avatar(agentOf(name))}${esc(name)}<button type="button" data-drop="${esc(name)}" aria-label="Remove ${esc(name)}">×</button></span>`)
    .join('')}`
}

/* Right rail */
const drawRail = () => {
  const live = state.feed.filter(op => LIVE.has(op.status))
  const held = state.feed.filter(op => HELD.has(op.status))
  const finished = state.feed
    .filter(op => isFinal(op.status))
    .sort((a, b) => (b.endedAt || b.startedAt) - (a.endedAt || a.startedAt))
    .slice(0, 12)

  // The break room: a few agents with nothing to do, napping. Pinned and recent ones first.
  const busyNames = new Set([...live, ...held].map(op => op.agent))
  const resting = [...new Set([...state.pinned, ...state.recent, ...state.agents.map(agent => agent.name)])].filter(name => byName(name) && !busyNames.has(name)).slice(0, 6)

  if (
    !changed('rail', [
      live.map(op => [op.id, nowOf(op), isFrazzled(op.agent)]),
      held.map(op => [op.id, op.status]),
      finished.map(op => [op.id, op.status, op.report.length, op.rating ?? '']),
      state.agents.length,
      resting,
      [...reactions.keys()].filter(reactionOf),
    ])
  ) {
    return
  }
  // Each agent at work sits at a desk, typing on a glowing screen; one waiting has a dark screen.
  const desk = (op, isHeld) =>
    `<div class="job desk${isHeld ? ' held' : ''}" data-name="${esc(op.agent)}" data-key="rail:${esc(op.id)}" title="${esc(op.text)}">${avatar(agentOf(op.agent), isHeld ? 'idle' : undefined)}
      <svg class="desk-art" viewBox="0 0 120 60" aria-hidden="true"><rect x="38" y="4" width="44" height="30" rx="4" class="monitor"/><g class="typing"><rect x="44" y="11" width="22" height="3" rx="1.5"/><rect x="44" y="18" width="30" height="3" rx="1.5"/><rect x="44" y="25" width="16" height="3" rx="1.5"/></g><rect x="56" y="34" width="8" height="8" class="stand"/><rect x="8" y="42" width="104" height="8" rx="3" class="top"/><rect x="16" y="50" width="6" height="10" class="leg"/><rect x="98" y="50" width="6" height="10" class="leg"/></svg>
      <b>${esc(op.agent)}</b><small>${esc(isHeld ? verdictOf(op).word : nowOf(op))}</small><span class="clock" data-since="${op.startedAt}">${clock(Date.now() - state.skew - op.startedAt)}</span></div>`

  $('live-count').textContent = String(live.length)
  $('live').className = 'desks'
  $('live').innerHTML = live.map(op => desk(op, false)).join('')
  $('live-empty').hidden = live.length > 0
  $('held-wrap').hidden = held.length === 0
  $('held').className = 'desks'
  $('held').innerHTML = held.map(op => desk(op, true)).join('')
  $('break-wrap').hidden = resting.length === 0
  $('beanbags').innerHTML = resting
    .map(name => {
      const agent = agentOf(name)

      return `<button class="beanbag" type="button" data-rest="${esc(name)}" title="${esc(name)} is free. Click to open its chat."><span class="bag" style="--c:${colorOf(agent)}"></span>${avatar(agent, 'sleepy')}<span class="zzz"><i>z</i><i>z</i><i>Z</i></span><b>${esc(name)}</b></button>`
    })
    .join('')

  for (const node of document.querySelectorAll('.rail .job')) {
    if (!seen.has(node.dataset.key)) {
      seen.add(node.dataset.key)

      if (state.isLoaded) {
        node.classList.add('new')
      }
    }
  }
  $('done').innerHTML = finished
    .map(op => {
      const verdict = verdictOf(op)

      return `<div class="fin" data-name="${esc(op.agent)}" data-open="${esc(op.id)}">${avatar(agentOf(op.agent), verdict.kind === 'fail' ? 'sad' : 'happy')}<div class="grow"><b>${esc(op.agent)}</b><small>${esc(op.text)}</small></div><span class="verdict ${verdict.kind}">${esc(verdict.word)}</span></div>`
    })
    .join('')
  $('done-empty').hidden = finished.length > 0
}

const drawLink = () => {
  const isOn = state.isServerUp && state.link.online

  if (!changed('link', [isOn, state.isServerUp])) {
    return
  }
  $('link').className = `linked${isOn ? '' : ' is-off'}`
  $('link-text').textContent = !state.isServerUp ? 'Server not answering' : isOn ? 'Linked to Claude' : 'Not linked'
}

// Clocks tick in place, so nothing jumps or replays.
const drawClocks = () => {
  for (const node of document.querySelectorAll('[data-since]')) {
    node.textContent = clock(Date.now() - state.skew - Number(node.dataset.since))
  }
}

const drawTitle = () => {
  const total = Object.values(state.unread).reduce((sum, count) => sum + (Number(count) || 0), 0)

  document.title = total > 0 ? `(${total}) Sortie` : 'Sortie'
}

const draw = () => {
  if (!byName(state.selected) && state.agents.length > 0) {
    state.selected = ([...state.pinned].find(byName) ?? state.recent.find(byName) ?? state.agents[0].name) || ''
  }
  drawCats()
  drawList()
  drawHead()
  drawBanner()
  drawThread()
  drawQuick()
  drawRail()
  drawLink()
  drawClocks()
  drawTitle()
}

/* Moments */
const burst = (x, y) => {
  if (isCalm) {
    return
  }
  const colors = ['#ff6b6b', '#ffd43b', '#69db7c', '#4dabf7', '#b197fc', '#f783ac']

  for (let index = 0; index < 48; index += 1) {
    const bit = document.createElement('i')
    const angle = Math.random() * Math.PI * 2
    const reach = 70 + Math.random() * 170

    bit.className = 'bit'
    bit.style.cssText = `left:${x}px;top:${y}px;background:${colors[index % colors.length]};--dx:${(Math.cos(angle) * reach).toFixed(0)}px;--dy:${(Math.sin(angle) * reach - 70).toFixed(0)}px;--r:${(Math.random() * 720 - 360).toFixed(0)}deg;animation-delay:${(Math.random() * 0.08).toFixed(2)}s`
    document.body.append(bit)
    setTimeout(() => bit.remove(), 1400)
  }
}

// `action` names the toast's button, which runs `onOpen`: "Open" unless said otherwise.
const toast = ({ agent, title, text, isBad = false, onOpen, action = 'Open' }) => {
  const node = document.createElement('div')

  node.className = `toast${isBad ? ' is-bad' : ''}`
  node.innerHTML = `${avatar(agent, isBad ? 'sad' : 'happy')}<div class="grow"><b>${esc(title)}</b><small>${esc(text)}</small></div>${onOpen ? `<button class="ghost" type="button">${esc(action)}</button>` : ''}`
  node.querySelector('button')?.addEventListener('click', () => {
    onOpen()
    node.remove()
  })
  $('toasts').prepend(node)

  while ($('toasts').children.length > 4) {
    $('toasts').lastElementChild.remove()
  }
  setTimeout(() => {
    node.classList.add('out')
    setTimeout(() => node.remove(), 360)
  }, 6000)
}

// A few seconds of reaction: a hop and claps from the desks after a pass, a sweat drop after a fail.
const REACT_MS = 3200
const react = (name, kind) => {
  reactions.set(name, { kind, until: Date.now() + REACT_MS })
  draw()

  if (kind === 'pass') {
    document.querySelectorAll(`.av[data-av="${CSS.escape(name)}"]`).forEach(node => pulse(node, 'jump', 900))
    document.querySelectorAll('.rail .job.desk .av').forEach(node => {
      if (node.dataset.av !== name) {
        pulse(node, 'clap', 1400)
      }
    })
    setTimeout(() => play('clap'), 260)
  }
  setTimeout(() => {
    reactions.delete(name)
    draw()
  }, REACT_MS + 50)
}

// A mission reached its end: confetti when you are watching it, a badge and a note when you are not.
const finished = op => {
  const agent = agentOf(op.agent)
  const verdict = verdictOf(op)

  // Your own Stop or Cancel is not a failure to be sad about.
  if (!['killed', 'cancelled'].includes(op.status)) {
    play(verdict.kind === 'fail' ? 'uhoh' : 'tada')

    if (op.agent === state.selected && !document.hidden) {
      setTimeout(() => play('thud'), 120)
    }
    react(op.agent, verdict.kind === 'fail' ? 'fail' : 'pass')
  }

  extras?.notify({
    title: `${op.agent}: ${verdict.word.toLowerCase()}`,
    body: op.text,
    onClick: () => {
      select(op.agent)

      if (op.report) {
        openReport(op.id)
      }
    },
  })

  if (op.agent === state.selected && !document.hidden) {
    if (verdict.kind !== 'fail') {
      const box = $('thread').getBoundingClientRect()

      setTimeout(() => burst(box.left + box.width / 2, box.bottom - 90), 80)
    }

    return
  }
  state.unread[op.agent] = (Number(state.unread[op.agent]) || 0) + 1
  save()
  toast({
    agent,
    title: `${op.agent}: ${verdict.word.toLowerCase()}`,
    text: op.text,
    isBad: verdict.kind === 'fail',
    onOpen: () => {
      select(op.agent)

      if (op.report) {
        openReport(op.id)
      }
    },
  })
}

const refresh = async () => {
  try {
    const data = await api('/api/state')

    state.agents = Array.isArray(data.agents) ? data.agents : []
    state.runners = Array.isArray(data.runners) ? data.runners : []
    state.feed = (Array.isArray(data.feed) ? data.feed : []).map(op => ({
      ...op,
      text: String(op.text ?? ''),
      label: String(op.label ?? ''),
      note: String(op.note ?? ''),
      report: String(op.report ?? ''),
      trail: names(op.trail),
    }))
    state.link = data.link ?? { online: false, sessions: 0 }
    state.skew = Date.now() - (Number(data.now) || Date.now())
    state.isServerUp = true

    for (const op of state.feed) {
      const before = known.get(op.id)

      if (state.isLoaded && before !== undefined && !isFinal(before) && isFinal(op.status)) {
        finished(op)
      }
      known.set(op.id, op.status)
    }
    state.isLoaded = true
    draw()
    flows?.onState(data)
    extras?.onState(data)

    return
  } catch {
    state.isServerUp = false
  }
  draw()
}

/* Actions */
const select = name => {
  if (!byName(name)) {
    return
  }
  const box = $('msg')

  if (box.value.trim()) {
    state.drafts[state.selected] = box.value
  } else {
    delete state.drafts[state.selected]
  }
  state.selected = name
  delete state.unread[name]
  box.value = state.drafts[name] ?? ''
  state.recent = [name, ...state.recent.filter(one => one !== name)].slice(0, 8)
  state.also = state.also.filter(one => one !== name)
  keep.set('deck.agent', name)
  save()
  $('profile').hidden = true
  drawAlso()
  draw()
}

// The page gets the start of each report every poll; the whole one comes when you open it.
const fullReports = new Map()
const fullReport = async op => {
  if (!op.reportSize || op.reportSize <= op.report.length) {
    return op.report
  }
  const known = fullReports.get(op.id)

  if (known?.size === op.reportSize) {
    return known.text
  }
  const { text } = await api(`/api/report?id=${encodeURIComponent(op.id)}`)

  fullReports.set(op.id, { size: op.reportSize, text })

  return text
}

// `meta` stands in for a mission that is no longer in the page's list (a search hit, say).
const openReport = async (id, meta) => {
  const op = state.feed.find(one => one.id === id) ?? (meta ? { report: '', reportSize: 1, note: '', status: meta.status, ...meta, id } : undefined)

  if (op === undefined) {
    return
  }
  const agent = agentOf(op.agent)
  const verdict = verdictOf({ ...op, report: op.report ?? '' })
  const used = usageText(op)

  $('sheet').innerHTML = `<header>${avatar(agent, verdict.kind === 'fail' ? 'sad' : 'happy')}<div class="grow"><h3>${esc(op.text)}</h3><span class="status">${esc(op.agent)} · ${esc(timeOf(op.endedAt || op.startedAt))}${used ? ` · ${esc(used)}` : ''}</span></div><span class="verdict ${verdict.kind}">${esc(verdict.word)}</span><button class="x" type="button" data-close aria-label="Close">×</button></header>
    <div class="body md" id="sheet-body">${op.report ? markdown(op.report) : `<p>${esc(op.note || 'Loading the report…')}</p>`}</div>
    <div id="handoff" class="handoff" hidden></div>
    <footer><button class="ghost" type="button" data-copy="${esc(op.id)}">Copy report</button><button class="ghost" type="button" data-follow="${esc(op.id)}">Send a follow-up</button><button class="ghost" type="button" data-send="${esc(op.id)}">Send to…</button>${state.feed.some(one => one.id === op.id) ? learn?.feedbackRow(op) ?? '' : ''}</footer>`
  $('sheet').classList.add('open')
  $('sheet').setAttribute('aria-hidden', 'false')
  $('scrim').classList.add('open')

  try {
    const whole = await fullReport({ ...op, report: op.report ?? '' })

    if ($('sheet-body') && whole && whole !== op.report) {
      $('sheet-body').innerHTML = markdown(whole)
    } else if ($('sheet-body') && !whole && !op.report) {
      $('sheet-body').innerHTML = `<p>${esc(op.note || 'No report.')}</p>`
    }
    attach?.reportGallery(op.id, whole || op.report)
  } catch {
    // the start of the report stays on show
  }
}

const closeReport = () => {
  $('sheet').classList.remove('open')
  $('sheet').setAttribute('aria-hidden', 'true')
  $('scrim').classList.remove('open')
}

const send = async () => {
  const box = $('msg')
  const text = box.value.trim()
  const button = $('send')

  if ((!text && !attach?.count()) || !byName(state.selected)) {
    box.focus()

    return
  }
  const targets = [state.selected, ...state.also]
  const failures = []
  let firstId = ''

  button.disabled = true
  // Attachments still uploading are waited for; one that failed is left out.
  const files = (await attach?.ready()) ?? []

  if (!text && files.length === 0) {
    button.disabled = false

    return
  }

  for (const name of targets) {
    try {
      const answer = await api('/api/missions', { agent: name, text, files })

      firstId ||= answer.id

      if (text) {
        state.past[name] = [text, ...names(state.past[name]).filter(one => one !== text)].slice(0, 5)
      }
    } catch (error) {
      failures.push(`${name}: ${error.message === 'Failed to fetch' ? 'the deck server is not answering' : error.message}`)
    }
  }
  button.disabled = false

  if (firstId && state.also.length > 0) {
    state.groups[firstId] = state.also.slice()
  }

  if (failures.length > 0) {
    toast({ agent: agentOf(state.selected), title: failures.length === targets.length ? 'Not sent' : 'Some were not sent', text: failures.join(' · '), isBad: true })
  } else if (targets.length > 1) {
    toast({ agent: agentOf(state.selected), title: `Sent to ${targets.length} agents`, text: targets.join(', ') })
  }

  if (failures.length < targets.length) {
    box.value = ''
    delete state.drafts[state.selected]
    state.also = []
    drawAlso()
    attach?.clear()
    button.classList.remove('fly')
    void button.offsetWidth
    button.classList.add('fly')

    // The mission flies as a paper plane into the agent's face, which catches it.
    const catcher = $('head').querySelector('.av')

    if (catcher) {
      const from = centerOf(button)
      const to = centerOf(catcher)

      play('boop')
      play('whoosh')
      void fly('paper', [from, { x: from.x - 220, y: from.y - 260 }, { x: to.x + 240, y: to.y - 120 }, to], 1000).then(() => {
        play('catch')
        pulse($('head').querySelector('.av'), 'caught', 600)
      })
    }
  }
  save()
  await refresh()

  if (failures.length < targets.length) {
    speak($('head').querySelector('.av'), quip(agentOf(state.selected), 'started'))
  }
}

/* @ adds another agent to the mission */
const mentionWord = () => {
  const box = $('msg')
  const before = box.value.slice(0, box.selectionStart)
  const found = /(^|\s)@([\w:.-]*)$/.exec(before)

  return found ? { word: found[2], start: before.length - found[2].length - 1 } : null
}

const drawMention = () => {
  const found = mentionWord()
  const menu = $('mention')

  if (found === null) {
    menu.hidden = true

    return
  }
  state.mention.list = ranked(
    state.agents.filter(agent => agent.name !== state.selected && !state.also.includes(agent.name) && agent.name.toLowerCase().includes(found.word.toLowerCase())),
    found.word,
  ).slice(0, 8)
  state.mention.at = Math.min(state.mention.at, Math.max(0, state.mention.list.length - 1))
  menu.hidden = state.mention.list.length === 0
  menu.innerHTML = state.mention.list
    .map((agent, index) => `<div class="opt${index === state.mention.at ? ' on' : ''}" data-pick="${esc(agent.name)}">${avatar(agent)}<div><b>${esc(agent.name)}</b><small>${esc(agent.description)}</small></div></div>`)
    .join('')
}

const pickMention = name => {
  const found = mentionWord()
  const box = $('msg')

  if (found !== null) {
    box.value = box.value.slice(0, found.start) + box.value.slice(box.selectionStart)
    box.setSelectionRange(found.start, found.start)
  }
  state.also.push(name)
  state.mention.at = 0
  $('mention').hidden = true
  drawAlso()
  box.focus()
}

/* Jump to any agent */
const drawPalette = () => {
  const query = $('pal-q').value
  const pool = query.trim()
    ? ranked(state.agents, query)
    : [...state.recent.map(byName).filter(Boolean), ...state.agents.filter(agent => !state.recent.includes(agent.name))]

  state.pal.list = pool.slice(0, 50)
  state.pal.at = Math.min(state.pal.at, Math.max(0, state.pal.list.length - 1))
  $('pal-list').innerHTML =
    state.pal.list.length > 0
      ? state.pal.list
          .map(
            (agent, index) =>
              `<div class="pi${index === state.pal.at ? ' on' : ''}" data-name="${esc(agent.name)}">${avatar(agent)}<div class="grow"><b>${esc(agent.name)}</b><small>${esc(agent.description)}</small></div><span class="tag" style="--c:${agent.category ? tint(agent.category, '') : 'var(--brand)'};margin:0">${esc(agent.category || (isOutside(agent) ? agent.provider : SOURCE[agent.source]) || 'Agent')}</span></div>`,
          )
          .join('')
      : '<p class="sub" style="padding:12px">No agent matches.</p>'
  $('pal-list').querySelector('.pi.on')?.scrollIntoView({ block: 'nearest' })
}

const openPalette = () => {
  $('pal').hidden = false
  $('pal-q').value = ''
  state.pal.at = 0
  drawPalette()
  $('pal-q').focus()
}

const closePalette = () => {
  $('pal').hidden = true
}

const setTheme = theme => {
  state.theme = theme
  keep.set('deck.theme', theme)
  document.documentElement.dataset.theme = theme
  $('theme').innerHTML = ICON[theme]
  $('theme').title = theme === 'dark' ? 'Switch to light' : 'Switch to dark'
}

// Every face on the page looks toward the pointer.
const watchEyes = () => {
  if (isCalm) {
    return
  }
  let isQueued = false
  let x = 0
  let y = 0

  addEventListener('pointermove', event => {
    x = event.clientX
    y = event.clientY

    if (isQueued) {
      return
    }
    isQueued = true
    requestAnimationFrame(() => {
      isQueued = false

      for (const pupil of document.querySelectorAll('.fd-pupil')) {
        const box = pupil.ownerSVGElement.getBoundingClientRect()

        if (box.width === 0 || box.bottom < 0 || box.top > innerHeight) {
          continue
        }
        const dx = x - (box.left + box.width / 2)
        const dy = y - (box.top + box.height / 2)
        const reach = Math.min(1, Math.hypot(dx, dy) / 260)
        const angle = Math.atan2(dy, dx)

        pupil.setAttribute('transform', `translate(${(Math.cos(angle) * 3.2 * reach).toFixed(2)} ${(Math.sin(angle) * 3.2 * reach).toFixed(2)})`)
      }
    })
  })
}

/* Speech bubbles: now and then an agent cracks a joke, and it says something when a mission starts or ends. */
const chatter = { isOn: keep.get('deck.jokes', true) !== false, timer: 0, hide: 0, hover: 0, hoverNode: null, speaker: null }

const nameOfAvatar = node => node.closest('[data-name]')?.dataset.name ?? (node.closest('#head, #thread') ? state.selected : '')

// Whether a node can be seen: on the screen, and not scrolled out of the list it sits in.
const isShown = node => {
  const box = node.getBoundingClientRect()
  const frame = node.closest('.list, .thread, .rail')?.getBoundingClientRect() ?? { top: 0, bottom: innerHeight }

  return box.width > 0 && box.top >= Math.max(0, frame.top) && box.bottom <= Math.min(innerHeight, frame.bottom)
}

// The agent's face that is easiest to see: the chat header, a working card, then its row in the list.
const avatarOf = name => {
  const key = CSS.escape(name)
  const found = [
    name === state.selected ? document.querySelector('#head .av') : null,
    ...document.querySelectorAll(`.rail .job[data-name="${key}"] .ring, .row[data-name="${key}"] .av`),
  ]

  return found.find(node => node && isShown(node))
}

const hush = () => {
  const bubble = $('quip')

  clearTimeout(chatter.hide)
  chatter.speaker?.classList.remove('talking')
  chatter.speaker = null

  if (bubble.hidden) {
    return
  }
  bubble.classList.remove('show')
  bubble.classList.add('out')
  setTimeout(() => {
    if (bubble.classList.contains('out')) {
      bubble.hidden = true
    }
  }, 260)
}

// A comic speech bubble beside a face, above it when there is room, and never off the screen.
// `text` null is a sleeper's thought bubble: three Z's drifting up.
const speak = (node, text, isForced = false) => {
  const isSnore = text === null

  if (!node || (!text && !isSnore) || (!chatter.isOn && !isForced)) {
    return
  }
  const bubble = $('quip')

  clearTimeout(chatter.hide)
  chatter.speaker?.classList.remove('talking')
  bubble.className = isSnore ? 'quip zzz' : 'quip'

  if (isSnore) {
    bubble.innerHTML = '<span>Z</span><span>z</span><span>z</span><span>z</span>'
  } else {
    bubble.textContent = text
  }
  bubble.hidden = false
  const box = node.getBoundingClientRect()
  const width = bubble.offsetWidth
  const height = bubble.offsetHeight
  const isBelow = box.top - height - 16 < 8
  const isFlip = box.left + box.width * 0.6 + width > innerWidth - 12
  const left = isFlip ? box.left + box.width * 0.4 - width : box.left + box.width * 0.6
  const top = isBelow ? box.bottom + 16 : box.top - height - 16

  bubble.style.left = `${Math.round(Math.max(8, left))}px`
  bubble.style.top = `${Math.round(top)}px`
  bubble.classList.add(isBelow ? 'below' : 'above', ...(isFlip ? ['flip'] : []), 'show')
  if (!isSnore) {
    node.classList.add('talking')
  }
  chatter.speaker = node
  chatter.hide = setTimeout(hush, isSnore ? 3600 : Math.min(7500, 2800 + text.length * 50))
}

// Only an agent at work tells jokes; any other agent just snores.
const chatterFor = (node, agent) => (isBusy(agent.name) ? speak(node, quip(agent, 'working', contextOf(agent.name))) : speak(node, null))

// What a working agent can joke about: its mission and how long it has been at it.
const contextOf = name => {
  const op = state.feed.find(one => one.agent === name && LIVE.has(one.status))

  return op ? { mission: op.text, minutes: (Date.now() - state.skew - op.startedAt) / 60000 } : {}
}

const chatterLoop = (delay = 20000 + Math.random() * 18000) => {
  clearTimeout(chatter.timer)
  chatter.timer = setTimeout(() => {
    const isQuiet = $('quip').hidden && $('pal').hidden && !$('sheet').classList.contains('open') && !document.hidden

    if (chatter.isOn && isQuiet && state.agents.length > 0) {
      const working = [...new Set(state.feed.filter(op => LIVE.has(op.status)).map(op => op.agent))].filter(name => byName(name) && avatarOf(name))
      const sleepers = [...new Set([state.selected, ...[...document.querySelectorAll('#list .row')].filter(isShown).map(row => row.dataset.name)])].filter(
        name => byName(name) && !isBusy(name) && avatarOf(name),
      )
      // Mostly a working agent's joke; now and then a sleeper's snore.
      const pool = working.length > 0 && Math.random() < 0.75 ? working : sleepers
      const name = pool[Math.floor(Math.random() * pool.length)]

      if (name) {
        chatterFor(avatarOf(name), byName(name))
      }
    }
    chatterLoop()
  }, delay)
}

const drawJokes = () => {
  $('jokes').setAttribute('aria-pressed', String(chatter.isOn))
  $('jokes').title = chatter.isOn ? 'Jokes are on' : 'Jokes are off'
}

/* Wiring */
const wire = () => {
  const box = $('msg')

  // With the flows board open, the list feeds the board instead (flows.js handles the click).
  $('list').addEventListener('click', event => {
    const row = event.target.closest('.row')

    if (row && !flows?.isOpen()) {
      select(row.dataset.name)
    }
  })
  $('list').addEventListener('keydown', event => {
    const row = event.target.closest('.row')

    if (row && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault()

      if (flows?.isOpen()) {
        flows.addAgent(row.dataset.name)
      } else {
        select(row.dataset.name)
        box.focus()
      }
    }
  })
  $('flows-btn').addEventListener('click', () => {
    if ($('flows-btn').getAttribute('aria-pressed') !== 'true') flows?.toggle()
  })
  $('view-chats').addEventListener('click', () => {
    if ($('flows-btn').getAttribute('aria-pressed') === 'true') flows?.toggle()
  })
  // The Chats tab is pressed whenever Flows is not.
  new MutationObserver(() => $('view-chats').setAttribute('aria-pressed', String($('flows-btn').getAttribute('aria-pressed') !== 'true'))).observe($('flows-btn'), { attributes: true, attributeFilter: ['aria-pressed'] })
  // An agent in another agent app: where it starts, and its model, saved in its file.
  document.addEventListener('submit', async event => {
    const form = event.target.closest?.('form[data-app-for]')

    if (!form) {
      return
    }
    event.preventDefault()
    const name = form.dataset.appFor
    const agent = byName(name)
    const button = form.querySelector('button')

    button.disabled = true

    try {
      const saved = await api('/api/agents/runner', {
        agent: name,
        runner: agent?.runsOn ?? '',
        folder: form.elements.folder.value,
        model: form.elements.model.value,
      })

      toast({ agent: agentOf(name), title: `${name} is set`, text: `Starts in ${saved.folder || 'your home folder'}, on ${saved.model || "the app's own default model"}.` })
    } catch (error) {
      toast({ agent: agentOf(name), title: 'Could not save that', text: error.message, isBad: true })
    }
    button.disabled = false
    await refresh()

    if (!$('profile').hidden) {
      drawProfile()
    }
  })
  // Every Model menu (chat header, flow board): the pick is saved in the agent's file.
  document.addEventListener('change', async event => {
    const pick = event.target.closest?.('select[data-model-for], select[data-effort-for]')

    if (!pick) {
      return
    }
    const isModel = pick.dataset.modelFor !== undefined
    const name = isModel ? pick.dataset.modelFor : pick.dataset.effortFor
    const app = isModel ? /^app:(\w+):(read|write)$/.exec(pick.value) : null

    // Another agent app: saved as runs_on and its access, not as a Claude model.
    if (app) {
      pick.disabled = true

      try {
        await api('/api/agents/runner', { agent: name, runner: app[1], access: app[2] })
        toast({
          agent: agentOf(name),
          title: `${name} now runs in the ${RUNNER_NAMES[app[1]] ?? app[1]}`,
          text: `${app[2] === 'write' ? 'It may change files in its folder.' : 'Read only.'} It runs on this PC with your own sign-in there, and needs no Claude app linked. Set its folder in its profile.`,
        })
      } catch (error) {
        toast({ agent: agentOf(name), title: 'Could not change where it runs', text: error.message, isBad: true })
      }
      pick.blur()
      await refresh()
      redrawProfile()

      return
    }

    // Back from another agent app to a Claude model: drop runs_on first.
    if (isModel && byName(name)?.runsOn) {
      try {
        await api('/api/agents/runner', { agent: name, runner: '' })
      } catch (error) {
        toast({ agent: agentOf(name), title: 'Could not move it back to Claude', text: error.message, isBad: true })
        await refresh()

        return
      }
    }
    const choice = isModel ? modelInfo(pick.value) : effortInfo(pick.value)
    const note = `${choice.note[0].toUpperCase()}${choice.note.slice(1)}. Saved in its agent file.`

    pick.disabled = true

    try {
      await api(isModel ? '/api/agents/model' : '/api/agents/effort', isModel ? { agent: name, model: pick.value } : { agent: name, effort: pick.value })
      toast({
        agent: agentOf(name),
        title: isModel ? `${name} now runs on ${choice.id ? choice.label : "the session's model"}` : `${name} now thinks at ${choice.id ? `${choice.label.toLowerCase()} effort` : "the model's default effort"}`,
        text: note,
      })
    } catch (error) {
      toast({ agent: agentOf(name), title: `Could not change the ${isModel ? 'model' : 'effort'}`, text: error.message, isBad: true })
      pick.value = (isModel ? byName(name)?.claudeModel : byName(name)?.claudeEffort) ?? ''
      pick.disabled = false
    }
    pick.blur()
    await refresh()
    redrawProfile()
  })
  $('az').addEventListener('click', event => {
    const letter = event.target.dataset.letter
    const section = letter ? document.getElementById(`sec-${letter}`) : null

    if (section) {
      $('list').scrollTo({ top: section.offsetTop, behavior: isCalm ? 'auto' : 'smooth' })
    }
  })
  $('cats').addEventListener('click', event => {
    const chip = event.target.closest('.cat')

    if (chip) {
      state.filter = chip.dataset.cat
      draw()
    }
  })
  document.addEventListener('click', event => {
    const target = event.target
    const fill = target.closest('[data-fill]')
    const report = target.closest('[data-report]')
    const again = target.closest('[data-again]')
    const open = target.closest('[data-open]')
    const live = target.closest('.rail .job')
    const copy = target.closest('[data-copy]')
    const stop = target.closest('[data-stop]')

    // Stop takes two clicks: the first asks "Sure?", the second stops. It forgets after 4 seconds.
    if (stop && !stop.disabled) {
      const id = stop.dataset.stop ?? ''

      if (!isArmed(id)) {
        Object.assign(stopArm, { id, until: Date.now() + STOP_ARM_MS })
        paintStops()
        setTimeout(paintStops, STOP_ARM_MS + 50)
      } else {
        Object.assign(stopArm, { id: '', until: 0, sending: id })
        paintStops()
        api('/api/stop', { id })
          .then(() => refresh())
          .catch(error => toast({ agent: agentOf(state.selected), title: 'Could not stop it', text: error.message, isBad: true }))
          .finally(() => {
            if (stopArm.sending === id) {
              stopArm.sending = ''
            }
            paintStops()
          })
      }
    }
    const follow = target.closest('[data-follow]')
    const drop = target.closest('[data-drop]')
    const pick = target.closest('[data-pick]')
    const jump = target.closest('.pi')

    if (fill) {
      box.value = fill.dataset.fill
      box.focus()
      box.setSelectionRange(box.value.length, box.value.length)
    }

    if (report) {
      openReport(report.dataset.report)
    }

    if (again) {
      const op = state.feed.find(one => one.id === again.dataset.again)

      if (op) {
        box.value = op.text
        box.focus()
      }
    }

    if (open) {
      select(open.dataset.name)
      const op = state.feed.find(one => one.id === open.dataset.open)

      if (op?.report) {
        openReport(op.id)
      }
    }

    if (live) {
      select(live.dataset.name)
    }

    if (target.closest('#who')) {
      drawProfile()
      $('profile').hidden = !$('profile').hidden
    } else if (target.closest('#profile-close') || (!target.closest('#profile') && !$('profile').hidden)) {
      $('profile').hidden = true
    }

    if (target.closest('#pin')) {
      const name = state.selected

      state.pinned.has(name) ? state.pinned.delete(name) : state.pinned.add(name)
      save()
      draw()
    }

    if (target.closest('[data-close]') || target === $('scrim')) {
      closeReport()
    }

    if (copy) {
      const op = state.feed.find(one => one.id === copy.dataset.copy)

      ;(op ? fullReport(op) : api(`/api/report?id=${encodeURIComponent(copy.dataset.copy)}`).then(answer => answer.text))
        .then(text => navigator.clipboard?.writeText(text || op?.note || ''))
        .then(() => (copy.textContent = 'Copied'))
        .catch(() => (copy.textContent = 'Copy failed'))
    }

    if (target.closest('[data-rest]') && !flows?.isOpen()) {
      select(target.closest('[data-rest]').dataset.rest)
    }

    if (target.closest('[data-send]')) {
      extras?.handoffForm(target.closest('[data-send]').dataset.send)
    }

    if (target.closest('[data-edit-agent]')) {
      $('profile').hidden = true
      extras?.openEditor(target.closest('[data-edit-agent]').dataset.editAgent)
    }

    if (target.closest('[data-schedule-agent]')) {
      $('profile').hidden = true
      extras?.openSchedules({ kind: 'agent', target: target.closest('[data-schedule-agent]').dataset.scheduleAgent })
    }

    if (follow) {
      const op = state.feed.find(one => one.id === follow.dataset.follow)

      closeReport()

      if (op) {
        select(op.agent)
        box.value = `Follow-up on "${op.text.slice(0, 80)}": `
        box.focus()
      }
    }

    if (drop) {
      state.also = state.also.filter(name => name !== drop.dataset.drop)
      drawAlso()
    }

    if (pick) {
      pickMention(pick.dataset.pick)
    }

    if (target === $('pal')) {
      closePalette()
    }

    if (jump) {
      select(jump.dataset.name)
      closePalette()
      box.focus()
    }
  })
  $('q').addEventListener('input', event => {
    // A hidden treat: "party" makes everyone dance for five seconds.
    if (event.target.value.trim().toLowerCase() === 'party') {
      event.target.value = ''
      party()
    }
    state.query = event.target.value
    drawList()
  })
  $('q').addEventListener('keydown', event => {
    const best = ranked(state.agents, state.query)[0]

    if (event.key === 'Enter' && best) {
      select(best.name)
      box.focus()
    } else if (event.key === 'Escape') {
      event.target.value = ''
      state.query = ''
      drawList()
    }
  })
  $('jump').addEventListener('click', openPalette)
  $('theme').addEventListener('click', () => setTheme(state.theme === 'dark' ? 'light' : 'dark'))
  $('send').addEventListener('click', send)
  box.addEventListener('input', () => {
    state.mention.at = 0
    drawMention()
    box.style.height = 'auto'
    box.style.height = `${Math.min(160, box.scrollHeight)}px`
  })
  box.addEventListener('keydown', event => {
    const isMenu = !$('mention').hidden && state.mention.list.length > 0

    if (isMenu && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault()
      state.mention.at = (state.mention.at + (event.key === 'ArrowDown' ? 1 : -1) + state.mention.list.length) % state.mention.list.length
      drawMention()
    } else if (isMenu && (event.key === 'Enter' || event.key === 'Tab')) {
      event.preventDefault()
      pickMention(state.mention.list[state.mention.at].name)
    } else if (isMenu && event.key === 'Escape') {
      $('mention').hidden = true
    } else if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      send()
    }
  })
  $('pal-q').addEventListener('input', () => {
    state.pal.at = 0
    drawPalette()
  })
  $('pal-q').addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const size = Math.max(1, state.pal.list.length)

      state.pal.at = (state.pal.at + (event.key === 'ArrowDown' ? 1 : -1) + size) % size
      drawPalette()
    } else if (event.key === 'Enter' && state.pal.list[state.pal.at]) {
      select(state.pal.list[state.pal.at].name)
      closePalette()
      box.focus()
    } else if (event.key === 'Escape') {
      closePalette()
    }
  })
  addEventListener('keydown', event => {
    const isTyping = ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName ?? '')

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault()
      $('pal').hidden ? openPalette() : closePalette()
    } else if (event.key === 'Escape') {
      closeReport()
      $('profile').hidden = true
    } else if (!isTyping && event.key === '/') {
      event.preventDefault()
      $('q').focus()
    } else if (!isTyping && !flows?.isOpen() && !event.altKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp') && state.order.length > 0) {
      event.preventDefault()
      const at = state.order.indexOf(state.selected)
      const next = state.order[(at + (event.key === 'ArrowDown' ? 1 : -1) + state.order.length) % state.order.length]

      select(next)
      document.querySelector('.row.on')?.scrollIntoView({ block: 'nearest' })
    }
  })
  $('jokes').addEventListener('click', () => {
    chatter.isOn = !chatter.isOn
    keep.set('deck.jokes', chatter.isOn)
    drawJokes()

    if (chatter.isOn) {
      speak($('logo'), 'Jokes are on. Agents at work will crack a few.', true)
    } else {
      hush()
    }
  })
  // Rest the pointer on an agent's face: a joke if it is working, a snore if not.
  document.addEventListener('pointerover', event => {
    const node = event.target.closest('.av, .ring')

    if (node === chatter.hoverNode) {
      return
    }
    clearTimeout(chatter.hover)
    chatter.hoverNode = node

    if (node === null || !chatter.isOn) {
      return
    }
    chatter.hover = setTimeout(() => {
      const agent = byName(nameOfAvatar(node))

      if (agent && (node !== chatter.speaker || $('quip').hidden)) {
        chatterFor(node, agent)
      }
    }, 600)
  })
  document.addEventListener('scroll', hush, true)
  addEventListener('resize', hush)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && state.unread[state.selected]) {
      delete state.unread[state.selected]
      save()
      draw()
    }
  })
}

const faces = document.createElement('style')

faces.textContent = FACE_CSS
document.head.append(faces)
$('logo').innerHTML = face({ name: 'agent-deck', color: '#ff7a59' }, 'idle', { bare: true })
setTheme(state.theme)
initFun()
wire()
flows = initFlows({
  $,
  api,
  esc,
  avatar,
  agentOf,
  byName,
  toast,
  openReport,
  keep,
  MISSIONS,
  clock,
  timeOf,
  state,
  modelPicker,
  modelShort,
  modelInfo,
  refresh: () => refresh(),
  openFlows: () => flows.show(true),
  openChat: name => {
    flows.show(false)
    select(name)
  },
  notify: options => extras?.notify(options),
  effortPicker,
  usageText,
  burst,
})
extras = initExtras({
  $,
  api,
  esc,
  avatar,
  agentOf,
  byName,
  toast,
  keep,
  MISSIONS,
  state,
  markdown,
  timeOf,
  ago,
  isOutside,
  openReport,
  select: name => {
    flows.show(false)
    select(name)
  },
  closeReport,
  refresh: () => refresh(),
})
attach = initAttach({ $, esc, token: TOKEN, toast, agentOf, state })
const create = initCreate({
  $,
  api,
  esc,
  avatar,
  toast,
  state,
  closeReport,
  refresh: () => refresh(),
  select: name => {
    flows.show(false)
    select(name)
  },
})

$('new-agent').addEventListener('click', () => void create.open())
learn = initLearn({
  $,
  api,
  esc,
  avatar,
  agentOf,
  toast,
  state,
  timeOf,
  verdictOf,
  closeReport,
  refresh: () => refresh(),
  select: name => {
    flows.show(false)
    select(name)
  },
})
drawJokes()
watchEyes()
await refresh()
chatterLoop(4000)
setInterval(refresh, 1500)
setInterval(drawClocks, 1000)
