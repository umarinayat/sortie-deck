// Made-up agents, missions and drawings for the design samples. Nothing here talks to the deck's
// server: the samples only show how each design looks and feels with a big roster.
// A classic script (no modules), so every sample also opens straight from disk.
;(function () {
  const CATEGORIES = [
    { key: 'Testing', color: '#ff7a59', emoji: '\u{1F9EA}' },
    { key: 'Code', color: '#7c5cff', emoji: '\u{1F9E9}' },
    { key: 'Data', color: '#14b8a6', emoji: '\u{1F5C4}️' },
    { key: 'Release', color: '#f59e0b', emoji: '\u{1F680}' },
    { key: 'Ops', color: '#3b82f6', emoji: '\u{1F6E0}️' },
    { key: 'Docs', color: '#ec4899', emoji: '\u{1F4DD}' },
    { key: 'Research', color: '#22c55e', emoji: '\u{1F50E}' },
  ]

  const ROWS = [
    ['senior-qa', 'Testing', 'user', 'Tests pull requests against their tickets and runs regressions.'],
    ['general-purpose', 'Research', 'built-in', 'All-rounder for research and multi-step tasks.'],
    ['Explore', 'Research', 'built-in', 'Fast read-only search across the codebase.'],
    ['Plan', 'Code', 'built-in', 'Designs a step-by-step plan for a change.'],
    ['claude-code-guide', 'Docs', 'built-in', 'Answers questions about Claude Code.'],
    ['api-tester', 'Testing', 'user', 'Smoke-tests every API route after a deploy.'],
    ['flaky-test-hunter', 'Testing', 'project', 'Finds tests that pass and fail at random.'],
    ['test-writer', 'Testing', 'user', 'Writes the missing tests for a changed file.'],
    ['accessibility-auditor', 'Testing', 'project', 'Checks pages for keyboard and screen reader gaps.'],
    ['i18n-checker', 'Testing', 'project', 'Finds text missing from the Arabic file.'],
    ['pr-reviewer', 'Code', 'user', 'Reviews a pull request for bugs before merge.'],
    ['refactor-coach', 'Code', 'user', 'Suggests small, safe clean-ups.'],
    ['security-scout', 'Code', 'project', 'Looks for injection, leaks and weak checks.'],
    ['ui-polisher', 'Code', 'project', 'Tidies spacing, colors and states on a page.'],
    ['mobile-api-guard', 'Code', 'project', 'Warns when a change could break the mobile apps.'],
    ['db-doctor', 'Data', 'user', 'Finds slow queries and missing indexes.'],
    ['query-optimizer', 'Data', 'user', 'Rewrites a slow query and proves it is the same.'],
    ['schema-cartographer', 'Data', 'project', 'Maps the tables and how they join.'],
    ['migration-planner', 'Data', 'project', 'Plans a safe, re-runnable migration.'],
    ['data-seeder', 'Data', 'project', 'Fills the test database with realistic rows.'],
    ['backup-verifier', 'Data', 'user', "Checks last night's backup restores cleanly."],
    ['release-manager', 'Release', 'user', 'Cuts the release branch and opens the PRs.'],
    ['changelog-scribe', 'Release', 'user', 'Writes the changelog from merged tickets.'],
    ['release-notes', 'Release', 'project', 'Turns the changelog into notes for users.'],
    ['dependency-watcher', 'Release', 'project', 'Flags outdated or risky packages.'],
    ['config-auditor', 'Release', 'project', 'Compares env files across environments.'],
    ['incident-commander', 'Ops', 'user', 'Runs the first hour of a production incident.'],
    ['log-detective', 'Ops', 'user', 'Digs through logs for the root cause.'],
    ['telemetry-reader', 'Ops', 'user', 'Answers questions from the telemetry.'],
    ['cron-keeper', 'Ops', 'project', 'Checks every scheduled job ran on time.'],
    ['perf-profiler', 'Ops', 'project', 'Finds what makes a page slow.'],
    ['biotime-watch', 'Ops', 'project', 'Checks that punches reach attendance.'],
    ['docs-writer', 'Docs', 'user', 'Writes and updates the project docs.'],
    ['standup-summarizer', 'Docs', 'user', "Sums up yesterday's work for stand-up."],
    ['meeting-notes', 'Docs', 'user', 'Turns a call into notes and actions.'],
    ['onboarding-guide', 'Docs', 'project', 'Walks a new teammate through the code.'],
    ['email-drafter', 'Docs', 'user', 'Drafts replies in your voice.'],
    ['jira-groomer', 'Research', 'user', 'Tidies tickets: scope, steps and links.'],
    ['bug-triager', 'Research', 'user', 'Sorts new bugs by impact and owner.'],
    ['dashboard-builder', 'Research', 'project', 'Builds a dashboard from a question.'],
  ]

  const PALETTE = ['#ff6b6b', '#ffa94d', '#ffd43b', '#69db7c', '#38d9a9', '#4dabf7', '#748ffc', '#b197fc', '#f783ac', '#63e6be']

  // A steady number from a name (FNV-1a), so the same agent always looks the same.
  const hashOf = name => {
    let hash = 2166136261

    for (const letter of String(name)) {
      hash ^= letter.codePointAt(0) ?? 0
      hash = Math.imul(hash, 16777619)
    }

    return hash >>> 0
  }

  const tint = name => PALETTE[hashOf(name) % PALETTE.length]

  // Lighter (amount above 0) or darker (below 0) version of a hex color.
  const shade = (hex, amount) => {
    const value = parseInt(hex.slice(1), 16)
    const mix = channel => Math.round(amount < 0 ? channel * (1 + amount) : channel + (255 - channel) * amount)
    const [r, g, b] = [mix(value >> 16), mix((value >> 8) & 255), mix(value & 255)]

    return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`
  }

  const AGENTS = ROWS.map(([name, category, source, description]) => ({
    name,
    category,
    source,
    description,
    color: tint(name),
  }))

  const QUICK = {
    Testing: ['Test a PR against its ticket', 'Short regression of develop', 'Smoke test after the deploy'],
    Code: ['Review my branch', 'Find the risky parts of this change'],
    Data: ['Why is this query slow?', 'Explain how these tables join'],
    Release: ['Prepare the next release', 'What changed since last week?'],
    Ops: ['What failed overnight?', 'Find the cause of the 503s'],
    Docs: ['Sum this up in five lines', 'Draft the weekly update'],
    Research: ['Find where this happens', 'Compare two ways to do it'],
  }

  const now = Date.now()
  const MIN = 60000
  const MISSIONS = [
    {
      id: 'm1',
      agent: 'senior-qa',
      text: 'Test PR 1379 against its ticket',
      status: 'running',
      steps: ['Read the ticket', 'Set up both builds', 'Run the ticket checks', 'Run the core suites', 'Write the report'],
      at: 3,
      progress: 0.64,
      started: now - 4 * MIN,
    },
    {
      id: 'm2',
      agent: 'db-doctor',
      text: 'Why is the attendance summary slow?',
      status: 'running',
      steps: ['Find the query', 'Read the query plan', 'Try an index', 'Write it up'],
      at: 1,
      progress: 0.33,
      started: now - 2 * MIN,
    },
    {
      id: 'm3',
      agent: 'log-detective',
      text: 'Find the 503s from this morning',
      status: 'running',
      steps: ['Pull the error logs', 'Group by route', 'Find the first one', 'Name the cause'],
      at: 3,
      progress: 0.82,
      started: now - 7 * MIN,
    },
    {
      id: 'm4',
      agent: 'Explore',
      text: 'Where is the export limit checked?',
      status: 'queued',
      steps: ['Search the code', 'Report back'],
      at: 0,
      progress: 0,
      started: now - 0.5 * MIN,
    },
    {
      id: 'm5',
      agent: 'changelog-scribe',
      text: 'Changelog for release 1.0.52',
      status: 'done',
      verdict: 'Done',
      summary: '12 fixes and 3 features, grouped by area, with ticket links.',
      started: now - 22 * MIN,
      ended: now - 18 * MIN,
    },
    {
      id: 'm6',
      agent: 'api-tester',
      text: 'Smoke test the login API',
      status: 'failed',
      verdict: 'Failed',
      summary: 'Two routes answered 500 after the deploy: logout and refresh.',
      started: now - 44 * MIN,
      ended: now - 41 * MIN,
    },
    {
      id: 'm7',
      agent: 'senior-qa',
      text: 'Short regression of develop',
      status: 'done',
      verdict: 'Pass with notes',
      summary: '412 checks: 405 pass, 7 notes, 0 fail. Ready for release.',
      started: now - 175 * MIN,
      ended: now - 130 * MIN,
    },
  ]

  const FAVORITES = ['senior-qa', 'db-doctor', 'Explore', 'release-manager', 'log-detective', 'pr-reviewer']

  const BODIES = [
    '<circle cx="50" cy="56" r="34"/>',
    '<rect x="16" y="24" width="68" height="64" rx="22"/>',
    '<path d="M50 20C72 20 86 36 84 58C82 80 68 90 50 90C30 90 16 78 16 56C16 36 28 20 50 20Z"/>',
    '<path d="M18 88V52C18 32 32 20 50 20C68 20 82 32 82 52V88L72 80L61 88L50 80L39 88L28 80Z"/>',
  ]

  const tops = (kind, color, ink) =>
    [
      '',
      `<path d="M50 23V9" stroke="${ink}" stroke-width="7.5" stroke-linecap="round"/><path d="M50 23V9" stroke="${color}" stroke-width="2.5" stroke-linecap="round"/><circle cx="50" cy="7" r="5" fill="${color}" stroke="${ink}" stroke-width="3"/>`,
      `<path d="M37 25L31 11M63 25L69 11" stroke="${ink}" stroke-width="7.5" stroke-linecap="round"/><path d="M37 25L31 11M63 25L69 11" stroke="${color}" stroke-width="2.5" stroke-linecap="round"/><circle cx="30" cy="9" r="4.5" fill="${color}" stroke="${ink}" stroke-width="3"/><circle cx="70" cy="9" r="4.5" fill="${color}" stroke="${ink}" stroke-width="3"/>`,
      `<circle cx="22" cy="30" r="10" fill="${color}" stroke="${ink}" stroke-width="3.5"/><circle cx="78" cy="30" r="10" fill="${color}" stroke="${ink}" stroke-width="3.5"/>`,
      `<path d="M42 23C40 10 49 8 50 17C52 8 61 10 58 23" fill="${color}" stroke="${ink}" stroke-width="3.5" stroke-linejoin="round"/>`,
    ][kind] ?? ''

  const eyes = (kind, mood, ink, delay) => {
    if (mood === 'happy') {
      return `<path d="M31 54Q38 45 45 54M55 54Q62 45 69 54" fill="none" stroke="${ink}" stroke-width="3.5" stroke-linecap="round"/>`
    }
    const brows =
      mood === 'sad' ? `<path d="M30 42L44 46M70 42L56 46" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>` : ''
    const white =
      kind === 0
        ? '<circle cx="38" cy="53" r="8.5"/><circle cx="62" cy="53" r="8.5"/>'
        : kind === 1
          ? '<ellipse cx="38" cy="53" rx="6.5" ry="9.5"/><ellipse cx="62" cy="53" rx="6.5" ry="9.5"/>'
          : ''
    const pupil = kind === 2 ? 4.5 : 3.6

    return `${brows}<g class="fd-eye" style="animation-delay:-${delay}s"><g fill="#ffffff" stroke="${ink}" stroke-width="2.5">${white}</g><g class="fd-pupil" fill="${ink}"><circle cx="38" cy="53" r="${pupil}"/><circle cx="62" cy="53" r="${pupil}"/></g></g>`
  }

  const mouth = (kind, mood, ink) => {
    const line = path => `<path d="${path}" fill="none" stroke="${ink}" stroke-width="3.5" stroke-linecap="round"/>`

    if (mood === 'busy') {
      return `<circle class="fd-talk" cx="50" cy="72" r="4.5" fill="${ink}"/>`
    }

    if (mood === 'happy') {
      return `<path d="M37 66Q50 86 63 66Z" fill="${ink}" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>`
    }

    if (mood === 'sad') {
      return line('M40 75Q50 67 60 75')
    }

    return [line('M40 68Q50 78 60 68'), line('M42 71H58'), line('M42 70Q52 77 60 66'), line('M41 69Q50 74 59 69')][kind] ?? ''
  }

  // One agent's face, drawn from its name. `mood` is idle, busy, happy or sad.
  const face = (agent, mood = 'idle', ink = '#1b1b1f') => {
    const color = agent.color || tint(agent.name)
    const seed = hashOf(agent.name)
    const delay = ((seed >>> 12) % 40) / 10
    const cheeks =
      (seed >>> 9) % 2 === 0
        ? '<circle cx="27" cy="65" r="5" fill="#ffffff" opacity="0.4"/><circle cx="73" cy="65" r="5" fill="#ffffff" opacity="0.4"/>'
        : ''

    return `<svg class="fd fd-${mood}" viewBox="0 0 100 100" aria-hidden="true"><g class="fd-all" style="animation-delay:-${delay}s">${tops((seed >>> 3) % 5, color, ink)}<g fill="${color}" stroke="${ink}" stroke-width="3.5" stroke-linejoin="round">${BODIES[seed % BODIES.length]}</g>${cheeks}${eyes((seed >>> 6) % 3, mood, ink, delay)}${mouth((seed >>> 15) % 4, mood, ink)}</g></svg>`
  }

  // An 8 by 8 pixel critter, mirrored down the middle, with two dark eyes.
  const sprite = (name, color = tint(name)) => {
    let seed = hashOf(`${name}#px`) || 1
    const bit = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0

      return seed >>> 31
    }
    const cells = []

    for (let y = 0; y < 8; y += 1) {
      for (let x = 0; x < 4; x += 1) {
        const isCore = x >= 2 && y >= 2 && y <= 5
        const isOn = isCore || (y > 0 && y < 7 ? bit() === 1 : bit() === 1 && x >= 1)

        if (isOn) {
          cells.push([x, y], [7 - x, y])
        }
      }
    }
    const light = shade(color, 0.45)
    const dark = shade(color, -0.7)
    const rects = cells
      .map(([x, y]) => `<rect x="${x}" y="${y}" width="1.04" height="1.04" fill="${y === 2 && (x === 3 || x === 4) ? light : color}"/>`)
      .join('')

    return `<svg class="px" viewBox="0 0 8 8" shape-rendering="crispEdges" aria-hidden="true">${rects}<rect x="2" y="3" width="1" height="1" fill="${dark}"/><rect x="5" y="3" width="1" height="1" fill="${dark}"/></svg>`
  }

  const esc = text =>
    String(text).replace(/[&<>"']/g, letter => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[letter])

  const ago = ms => {
    const minutes = Math.round(ms / MIN)

    return minutes < 1 ? 'just now' : minutes < 60 ? `${minutes} min ago` : `${Math.round(minutes / 60)} h ago`
  }

  const clock = ms => {
    const seconds = Math.max(0, Math.floor(ms / 1000))

    return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
  }

  const byName = name => AGENTS.find(agent => agent.name === name)
  const category = key => CATEGORIES.find(one => one.key === key) ?? CATEGORIES[0]
  const isCalm = matchMedia('(prefers-reduced-motion: reduce)').matches

  // Paper bits flying out of one point, for a finished mission.
  const burst = (x, y, colors = ['#ff6b6b', '#ffd43b', '#69db7c', '#4dabf7', '#b197fc', '#f783ac']) => {
    if (isCalm) {
      return
    }

    for (let index = 0; index < 48; index += 1) {
      const bit = document.createElement('i')
      const angle = Math.random() * Math.PI * 2
      const reach = 70 + Math.random() * 170

      bit.className = 'smp-bit'
      bit.style.cssText = `left:${x}px;top:${y}px;background:${colors[index % colors.length]};--dx:${(Math.cos(angle) * reach).toFixed(0)}px;--dy:${(Math.sin(angle) * reach - 70).toFixed(0)}px;--r:${(Math.random() * 720 - 360).toFixed(0)}deg;animation-delay:${(Math.random() * 0.08).toFixed(2)}s`
      document.body.append(bit)
      setTimeout(() => bit.remove(), 1400)
    }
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

  // The faces' motion and the paper bits, written once for the whole page.
  const style = document.createElement('style')

  style.textContent = `
.fd{display:block;overflow:visible}
.fd-all{transform-origin:50px 92px;animation:fd-breathe 3.6s ease-in-out infinite alternate}
.fd-busy .fd-all{animation:fd-bob .7s ease-in-out infinite alternate}
.fd-eye{transform-box:fill-box;transform-origin:50% 50%;animation:fd-blink 4.6s infinite}
.fd-talk{transform-box:fill-box;transform-origin:50% 50%;animation:fd-talk .5s ease-in-out infinite alternate}
.fd-pupil{transition:transform .12s ease-out}
@keyframes fd-breathe{to{transform:scale(1.02,.97)}}
@keyframes fd-bob{to{transform:translateY(-4px)}}
@keyframes fd-blink{0%,93%,100%{transform:scaleY(1)}96%{transform:scaleY(.1)}}
@keyframes fd-talk{from{transform:scale(.6)}to{transform:scale(1.15)}}
.smp-bit{position:fixed;width:8px;height:12px;border-radius:2px;z-index:9999;pointer-events:none;animation:smp-burst 1.15s cubic-bezier(.15,.7,.3,1) forwards}
@keyframes smp-burst{to{transform:translate(var(--dx),calc(var(--dy) + 160px)) rotate(var(--r));opacity:0}}
@media (prefers-reduced-motion:reduce){.fd *{animation:none!important}}`
  document.head.append(style)

  window.Sample = {
    AGENTS,
    CATEGORIES,
    FAVORITES,
    MISSIONS,
    QUICK,
    ago,
    burst,
    byName,
    category,
    clock,
    esc,
    face,
    hashOf,
    isCalm,
    shade,
    sprite,
    tint,
    watchEyes,
  }
})()
