import { fly, play, pulse, stampHtml } from '/fun.js'

// Flows: agents as boxes on a canvas, arrows between them, like a diagram. Run a flow and each
// agent's report goes to every agent its arrows point at. The server runs the flow, so it keeps
// going when this page is closed; this page only draws and edits it.

const NODE_W = 220
const NODE_H = 80
const GRID = 20
const ARM_MS = 4000

// The flow you asked for, ready to run: the PM drafts, the developer builds, QA tests.
const TEMPLATE = {
  name: 'PM → Dev → QA',
  steps: [
    {
      agent: 'pm',
      task: "Read the source in the flow's mission (a chat thread, a bug report, or production errors) and draft tickets for what is new. Draft only, unless the flow's mission says to create them in the tracker. In your hand-over, put the ticket the developer should do first at the top, with its full description and its key if it has one.",
    },
    {
      agent: 'dev',
      task: "Implement the first ticket in the PM's hand-over, exactly as drafted. If it has no ticket key yet, use DRAFT in place of the key in the branch name. Stop before committing. In your hand-over give the ticket, the branch, the worktree path, the changed files and what QA should test.",
    },
    {
      agent: 'senior-qa',
      task: "Test the developer's change against the ticket in the reports above. It is not committed: use the developer's worktree (path in its hand-over) as the new side, read only, and the base branch as the baseline. Keep it to a short run and give a clear verdict.",
    },
  ],
}

const STEP_WORD = {
  waiting: 'Waiting its turn',
  gate: 'Waiting for your OK',
  running: 'Working',
  done: 'Done',
  failed: 'Failed',
  stopped: 'Stopped',
  skipped: 'Skipped',
}
const RUN_WORD = { running: 'Running', done: 'Done', failed: 'Failed', stopped: 'Stopped' }
const RUN_KIND = { running: 'wait', done: 'pass', failed: 'fail', stopped: 'note' }

const randomId = prefix => `${prefix}${Array.from(crypto.getRandomValues(new Uint8Array(5)), byte => byte.toString(16).padStart(2, '0')).join('')}`
const snap = value => Math.round(value / GRID) * GRID
const clone = value => JSON.parse(JSON.stringify(value))

// Boxes in the order they run, as the server works it out: after every box with an arrow into it,
// ties left to right. Undefined when the arrows go round in a loop.
const orderOf = (nodes, edges) => {
  const waiting = new Map(nodes.map(node => [node.id, 0]))
  const byPlace = (a, b) => a.x - b.x || a.y - b.y

  for (const edge of edges) {
    waiting.set(edge.to, (waiting.get(edge.to) ?? 0) + 1)
  }
  const ready = nodes.filter(node => waiting.get(node.id) === 0).sort(byPlace)
  const order = []

  while (ready.length > 0) {
    const node = ready.shift()

    order.push(node)

    for (const edge of edges.filter(one => one.from === node.id)) {
      waiting.set(edge.to, waiting.get(edge.to) - 1)

      if (waiting.get(edge.to) === 0) {
        ready.push(nodes.find(one => one.id === edge.to))
        ready.sort(byPlace)
      }
    }
  }

  return order.length === nodes.length ? order : undefined
}

// The curve of an arrow from the right edge of one box to the left edge of another.
const curve = (from, to) => {
  const [x1, y1, x2, y2] = [from.x + NODE_W, from.y + NODE_H / 2, to.x, to.y + NODE_H / 2]
  const reach = Math.max(60, Math.abs(x2 - x1) / 2)
  const points = [x1, y1, x1 + reach, y1, x2 - reach, y2, x2, y2]
  const mid = {
    x: 0.125 * points[0] + 0.375 * points[2] + 0.375 * points[4] + 0.125 * points[6],
    y: 0.125 * points[1] + 0.375 * points[3] + 0.375 * points[5] + 0.125 * points[7],
  }

  return { d: `M${x1},${y1} C${points[2]},${points[3]} ${points[4]},${points[5]} ${x2},${y2}`, mid }
}

export const initFlows = ctx => {
  const { $, api, esc, avatar, agentOf, byName, toast, openReport, openChat, keep, MISSIONS, clock, timeOf, modelPicker, modelShort, modelInfo, effortPicker, usageText, notify } = ctx

  // The boxes a box can send its FAIL back to: the ones its arrows come from, near or far.
  const ancestorsOf = (nodes, edges, id) => {
    const found = new Set()
    const stack = [id]

    while (stack.length > 0) {
      const at = stack.pop()

      for (const edge of edges.filter(one => one.to === at)) {
        if (!found.has(edge.from)) {
          found.add(edge.from)
          stack.push(edge.from)
        }
      }
    }

    return nodes.filter(node => found.has(node.id))
  }

  // The loop arrow under the boxes, from a box back to the one it sends its FAIL to.
  const loopCurve = (from, to) => {
    const [x1, y1, x2, y2] = [from.x + NODE_W / 2, from.y + NODE_H, to.x + NODE_W / 2, to.y + NODE_H]
    const dip = Math.max(70, Math.abs(x1 - x2) / 4) + Math.max(y1, y2) - Math.min(y1, y2)
    const low = Math.max(y1, y2) + dip

    return { d: `M${x1},${y1} C${x1},${low} ${x2},${low} ${x2},${y2}`, mid: { x: (x1 + x2) / 2, y: Math.max(y1, y2) + dip * 0.75 } }
  }
  const fl = {
    isOpen: false,
    list: [],
    version: -1,
    draft: null,
    view: keep.get('deck.flowView', 'edit') === 'run' ? 'run' : 'edit',
    runId: '',
    runs: [],
    sel: null,
    pan: { x: 60, y: 60 },
    zoom: 1,
    act: null,
    timer: 0,
    saved: '',
    isDirty: false,
    armed: { id: '', until: 0 },
    notes: new Map(),
    sig: {},
    // Undo and redo: copies of the open flow taken just before each change.
    undo: [],
    redo: [],
    lastKind: '',
    lastAt: 0,
    // The flow you just deleted, until you change something else: Undo brings it back.
    deleted: null,
    // The flow whose tab is being renamed, and the tab being dragged.
    renaming: '',
    dragging: '',
  }
  const canvas = $('f-canvas')
  const world = $('f-world')

  const changed = (key, value) => {
    const text = JSON.stringify(value)

    if (fl.sig[key] === text) {
      return false
    }
    fl.sig[key] = text

    return true
  }

  /* What is on screen */

  const runsOf = flowId => fl.runs.filter(run => run.flowId === flowId).sort((a, b) => b.startedAt - a.startedAt)
  const shownRun = () => (fl.view === 'run' && fl.draft ? (runsOf(fl.draft.id).find(run => run.id === fl.runId) ?? runsOf(fl.draft.id)[0]) : undefined)
  // The edit view draws the flow; the run view draws the copy the run started with.
  const shown = () => {
    const run = shownRun()

    return run ? { nodes: run.nodes, edges: run.edges, run } : fl.draft ? { nodes: fl.draft.nodes, edges: fl.draft.edges, run: undefined } : { nodes: [], edges: [], run: undefined }
  }
  const nodeById = id => shown().nodes.find(node => node.id === id)

  const toWorld = event => {
    const box = canvas.getBoundingClientRect()

    return { x: (event.clientX - box.left - fl.pan.x) / fl.zoom, y: (event.clientY - box.top - fl.pan.y) / fl.zoom }
  }

  const place = () => {
    world.style.transform = `translate(${fl.pan.x}px, ${fl.pan.y}px) scale(${fl.zoom})`
    canvas.style.backgroundPosition = `${fl.pan.x}px ${fl.pan.y}px`
    canvas.style.backgroundSize = `${GRID * fl.zoom}px ${GRID * fl.zoom}px`
  }

  // The part of the board not under the side panel, which floats over its right side.
  const roomOf = () => {
    const box = canvas.getBoundingClientRect()
    const panel = $('f-inspect')
    const cover = panel.hidden ? 0 : Math.min(box.width * 0.6, panel.getBoundingClientRect().width + 28)

    return { width: box.width - cover, height: box.height }
  }

  const fit = () => {
    const { nodes } = shown()
    const room = roomOf()

    if (nodes.length === 0 || room.width <= 0) {
      fl.zoom = 1
      fl.pan = { x: 60, y: 60 }
      place()

      return
    }
    const left = Math.min(...nodes.map(node => node.x))
    const top = Math.min(...nodes.map(node => node.y))
    const width = Math.max(...nodes.map(node => node.x)) + NODE_W - left
    const height = Math.max(...nodes.map(node => node.y)) + NODE_H - top

    fl.zoom = Math.max(0.4, Math.min(1.1, (room.width - 100) / width, (room.height - 160) / height))
    fl.pan = { x: (room.width - width * fl.zoom) / 2 - left * fl.zoom, y: (room.height - height * fl.zoom) / 2 - top * fl.zoom }
    place()
  }

  // Slide the board just enough that a box is in view and not under the side panel.
  const reveal = id => {
    const node = shown().nodes.find(one => one.id === id)

    if (!node) {
      return
    }
    const room = roomOf()
    const margin = 30
    const left = fl.pan.x + node.x * fl.zoom
    const top = fl.pan.y + node.y * fl.zoom
    const right = left + NODE_W * fl.zoom
    const bottom = top + NODE_H * fl.zoom

    let dx = right > room.width - margin ? room.width - margin - right : 0
    let dy = bottom > room.height - margin ? room.height - margin - bottom : 0

    // The left and top edges win when the box is wider than the room.
    dx = left + dx < margin ? margin - left : dx
    dy = top + dy < margin + 40 ? margin + 40 - top : dy
    fl.pan = { x: fl.pan.x + dx, y: fl.pan.y + dy }
    place()
  }

  const zoomAt = (factor, clientX, clientY) => {
    const box = canvas.getBoundingClientRect()
    const x = clientX - box.left
    const y = clientY - box.top
    const next = Math.max(0.4, Math.min(1.8, fl.zoom * factor))

    fl.pan = { x: x - ((x - fl.pan.x) * next) / fl.zoom, y: y - ((y - fl.pan.y) * next) / fl.zoom }
    fl.zoom = next
    place()
  }

  /* Drawing */

  const stepOf = (run, id) => run?.steps[id] ?? { status: '' }
  const moodOf = status => ({ running: 'busy', done: 'happy', failed: 'sad', stopped: 'sad' })[status]

  const nodeHtml = (node, number, run) => {
    const agent = agentOf(node.agent)
    const step = stepOf(run, node.id)
    const isMissing = !byName(node.agent)
    const isSel = fl.sel?.kind === 'node' && fl.sel.id === node.id
    const task = node.task.trim()
    const classes = ['fnode', isSel ? 'sel' : '', isMissing ? 'missing' : '', run ? `st-${step.status}` : '', fl.act?.over === node.id ? 'over' : '']
    const status = run
      ? `<span class="fstat st-${esc(step.status)}${step.verdict === 'FAIL' ? ' says-fail' : ''}">${esc(STEP_WORD[step.status] ?? step.status)}${step.verdict ? ` · ${esc(step.verdict === 'PASS WITH NOTES' ? 'PASS*' : step.verdict)}` : ''}${step.status === 'running' && step.startedAt ? ` · <span data-since="${step.startedAt}">${clock(Date.now() - step.startedAt)}</span>` : ''}</span>`
      : ''
    const gate = run && step.status === 'gate' && run.status === 'running' ? `<button class="fok" type="button" data-continue="${esc(node.id)}">Continue</button>` : ''
    // A finished step with a verdict gets its stamp; it slams in only just after it finished.
    const said = { PASS: ['Pass', 'pass'], 'PASS WITH NOTES': ['Pass with notes', 'note'], FAIL: ['Fail', 'fail'], BLOCKED: ['Blocked', 'fail'] }[step.verdict ?? '']
    const stamp = run && ['done', 'failed'].includes(step.status) && said ? stampHtml({ word: said[0], kind: said[1] }, `small${Date.now() - (step.endedAt || 0) < 2500 ? ' fresh' : ''}`) : ''

    return `<div class="${classes.filter(Boolean).join(' ')}" data-node="${esc(node.id)}" style="left:${node.x}px;top:${node.y}px">
      <span class="fport in" aria-hidden="true"></span><span class="fnum">${number}</span>${avatar(agent, run ? moodOf(step.status) : undefined)}
      <div class="fbody"><b>${esc(node.agent)}${isMissing ? '' : `<span class="fmodel" title="Runs on ${esc(modelShort(agent))}">${esc(modelShort(agent))}</span>`}</b><small>${
        isMissing ? 'Not on the deck right now' : task ? esc(task.length > 74 ? `${task.slice(0, 73)}…` : task) : run ? 'Carries on from the reports before it' : '<i>No task yet. Click to give it one.</i>'
      }</small>${status}</div>
      ${run ? gate : `<span class="fport out" data-out="${esc(node.id)}" title="Drag onto another agent to connect"></span>`}${stamp}</div>`
  }

  const edgeLook = (edge, run) => {
    if (!run) {
      return edge.gate ? 'gate' : 'plain'
    }
    const from = stepOf(run, edge.from).status
    const to = stepOf(run, edge.to).status

    if (to === 'gate' && edge.gate && !edge.approved) {
      return 'gate waiting'
    }

    return from === 'done' && to === 'running' ? 'flowing' : from === 'done' && ['done', 'failed', 'stopped'].includes(to) ? 'passed' : edge.gate ? 'gate' : 'plain'
  }

  // Redrawn only when something on the board changed: a redraw between a press and its release
  // would swallow the click. Clocks tick in place.
  const drawCanvas = () => {
    const { nodes, edges, run } = shown()
    const busy = ctx.state.feed.filter(op => ['pending', 'running', 'waiting'].includes(op.status)).map(op => op.agent)
    const act = fl.act?.kind === 'link' ? [fl.act.from, Math.round(fl.act.x), Math.round(fl.act.y), fl.act.over] : null

    if (!changed('canvas', [fl.view, Boolean(fl.draft), nodes, edges, run && [run.id, run.status, run.steps, run.rounds], fl.sel, act, ctx.state.agents.map(agent => [agent.name, agent.claudeModel]), busy])) {
      return
    }
    const order = orderOf(nodes, edges) ?? nodes
    const numbers = new Map(order.map((node, index) => [node.id, index + 1]))
    const byId = new Map(nodes.map(node => [node.id, node]))
    const paths = []
    const labels = []

    for (const edge of edges) {
      const from = byId.get(edge.from)
      const to = byId.get(edge.to)

      if (!from || !to) {
        continue
      }
      const { d, mid } = curve(from, to)
      const look = edgeLook(edge, run)
      const isSel = fl.sel?.kind === 'edge' && fl.sel.id === edge.id

      paths.push(
        `<g class="fedge ${look}${isSel ? ' sel' : ''}"><path class="hit" d="${d}" data-edge="${esc(edge.id)}"/><path class="line" d="${d}" marker-end="url(#fa-${isSel ? 'sel' : look.split(' ')[0]})"/></g>`,
      )

      if (edge.gate) {
        labels.push(
          `<button class="fgate${look.includes('waiting') ? ' waiting' : ''}${edge.approved ? ' ok' : ''}" type="button" data-edge="${esc(edge.id)}" style="left:${mid.x}px;top:${mid.y}px" title="The next agent waits for your OK">${edge.approved ? '✓ OK' : '✋ Ask me'}</button>`,
        )
      }
    }

    // "If it reports FAIL, send it back": a dashed red loop under the boxes.
    for (const node of nodes) {
      const back = node.onFail ? byId.get(node.onFail.to) : undefined

      if (!back) {
        continue
      }
      const { d, mid } = loopCurve(node, back)
      const round = run?.rounds?.[node.id] ?? 0

      paths.push(`<g class="fedge loop"><path class="line" d="${d}" marker-end="url(#fa-fail)"/></g>`)
      labels.push(
        `<span class="floop${round > 0 ? ' active' : ''}" style="left:${mid.x}px;top:${mid.y}px" title="If ${esc(node.agent)} reports FAIL, its report goes back to ${esc(back.agent)}, and the steps from there run again.">${
          run && round > 0 ? `↺ FAIL · round ${round + 1} of ${node.onFail.max + 1}` : `↺ If FAIL, back to ${esc(back.agent)} · up to ${node.onFail.max}×`
        }</span>`,
      )
    }

    if (fl.act?.kind === 'link') {
      const from = byId.get(fl.act.from)

      if (from) {
        paths.push(`<g class="fedge temp"><path class="line" d="${curve(from, { x: fl.act.x, y: fl.act.y - NODE_H / 2 }).d}" marker-end="url(#fa-sel)"/></g>`)
      }
    }
    $('f-paths').innerHTML = paths.join('')
    $('f-nodes').innerHTML = nodes.map(node => nodeHtml(node, numbers.get(node.id) ?? '', run)).join('') + labels.join('')
    $('f-empty').hidden = nodes.length > 0 || !fl.draft || fl.view === 'run'
    $('f-start').hidden = Boolean(fl.draft)
    $('f-norun').hidden = !(fl.view === 'run' && fl.draft && !run)
    $('f-hint').hidden = fl.view !== 'edit' || !fl.draft
  }

  const drawHead = () => {
    const runningCount = fl.runs.filter(run => run.status === 'running').length
    const gates = fl.runs.filter(run => run.status === 'running' && Object.values(run.steps).some(step => step.status === 'gate')).length
    const badge = $('flows-btn')

    badge.dataset.count = gates > 0 ? `${gates}!` : runningCount > 0 ? String(runningCount) : ''
    badge.classList.toggle('alert', gates > 0)

    if (!fl.isOpen) {
      return
    }
    const options = fl.list.map(flow => `<option value="${esc(flow.id)}"${flow.id === fl.draft?.id ? ' selected' : ''}>${esc(flow.name)}</option>`)

    if (changed('pick', [fl.list.map(flow => [flow.id, flow.name]), fl.draft?.id])) {
      $('f-pick').innerHTML = `${fl.draft ? '' : '<option value="" selected>Pick a flow</option>'}${options.join('')}<option disabled>──────────</option><option value="__new">+ New empty flow</option><option value="__tpl">+ New: PM → Dev → QA</option>${fl.draft ? '<option value="__copy">+ Copy of this flow</option>' : ''}`
    }

    // Every flow as a tab under the header, so there is never just "the" flow.
    const running = new Set(fl.runs.filter(run => run.status === 'running').map(run => run.flowId))

    // The open flow's tab follows its name as you type it in the header.
    const nameOf = flow => (flow.id === fl.draft?.id ? fl.draft.name : flow.name)

    // While a tab's name is being typed, the row is left alone so the typing isn't lost.
    const isTyping = fl.renaming !== '' && $('f-list').querySelector(`[data-rename="${CSS.escape(fl.renaming)}"]`) !== null

    if (!isTyping && changed('list', [fl.list.map(flow => [flow.id, nameOf(flow), flow.nodes.length, running.has(flow.id)]), fl.draft?.id, fl.renaming])) {
      const hadFocus = document.activeElement?.closest?.('#f-list')?.dataset?.open ?? document.activeElement?.dataset?.open

      $('f-list').innerHTML = `${fl.list
        .map(flow => {
          const isOn = flow.id === fl.draft?.id

          if (flow.id === fl.renaming) {
            return `<input class="fchip edit" data-rename="${esc(flow.id)}" value="${esc(nameOf(flow))}" maxlength="80" aria-label="New name for ${esc(nameOf(flow))}" autocomplete="off" />`
          }

          return `<button type="button" class="fchip sortable${isOn ? ' on' : ''}" data-open="${esc(flow.id)}" aria-current="${isOn ? 'true' : 'false'}" title="${esc(nameOf(flow))} · ${flow.nodes.length} step${flow.nodes.length === 1 ? '' : 's'}\nDouble-click or F2 to rename · drag, or Alt+← →, to reorder">${running.has(flow.id) ? '<i class="fdot" aria-label="running"></i>' : ''}${esc(nameOf(flow))}<small>${flow.nodes.length}</small></button>`
        })
        .join('')}<button type="button" class="fchip add" data-new="empty" title="A new empty flow">+ New</button>`

      const input = $('f-list').querySelector('[data-rename]')

      if (input) {
        input.focus()
        input.select()
      } else if (hadFocus) {
        $('f-list').querySelector(`[data-open="${CSS.escape(hadFocus)}"]`)?.focus()
      }
    }
    $('f-newcopy').disabled = !fl.draft

    if (document.activeElement !== $('f-name')) {
      $('f-name').value = fl.draft?.name ?? ''
    }
    $('f-name').disabled = !fl.draft
    $('f-saved').textContent = fl.saved
    $('f-saved').className = `fsaved${fl.saved.startsWith('Not saved') ? ' bad' : ''}`

    for (const tab of document.querySelectorAll('[data-fview]')) {
      tab.setAttribute('aria-selected', String(tab.dataset.fview === fl.view))
    }
    const count = fl.draft ? runsOf(fl.draft.id).length : 0

    $('f-runcount').textContent = count > 0 ? String(count) : ''
    $('f-run').disabled = !fl.draft || fl.draft.nodes.length === 0
    $('f-delete').disabled = !fl.draft
    const isArmed = fl.armed.id === 'delete' && Date.now() < fl.armed.until

    $('f-delete').textContent = isArmed ? 'Sure? Delete' : 'Delete'
    $('f-delete').classList.toggle('armed', isArmed)
    $('f-history').hidden = fl.view !== 'edit'
    $('f-undo').disabled = fl.undo.length === 0 && !fl.deleted
    $('f-undo').title = fl.undo.length === 0 && fl.deleted ? `Bring back “${fl.deleted.name}” (Ctrl+Z)` : 'Undo (Ctrl+Z)'
    $('f-redo').disabled = fl.redo.length === 0
  }

  const drawRunBar = () => {
    const bar = $('f-runbar')
    const run = shownRun()

    if (fl.view !== 'run' || !run) {
      bar.hidden = true

      return
    }
    const all = runsOf(fl.draft.id)
    const done = Object.values(run.steps).filter(step => step.status === 'done').length
    const waitingFor = run.nodes.find(node => run.steps[node.id]?.status === 'gate')

    if (!changed('runbar', [run.id, run.status, run.note, done, waitingFor?.id, all.map(one => [one.id, one.status]), Math.round((run.cost ?? 0) * 100), run.rounds])) {
      return
    }
    // A run that ended badly offers to start again from the step that failed or was stopped.
    const broken = run.status !== 'running' ? run.nodes.find(node => ['failed', 'stopped'].includes(run.steps[node.id]?.status)) : undefined
    const spent = run.cost > 0 ? ` · $${run.cost < 0.01 ? run.cost.toFixed(3) : run.cost.toFixed(2)}` : ''
    const parent = run.rerunOf ? all.findIndex(one => one.id === run.rerunOf) : -1
    bar.hidden = false
    bar.innerHTML = `<select id="f-runpick" aria-label="Pick a run">${all
      .map((one, index) => `<option value="${esc(one.id)}"${one.id === run.id ? ' selected' : ''}>Run ${all.length - index} · ${esc(timeOf(one.startedAt))} · ${esc(RUN_WORD[one.status] ?? one.status)}</option>`)
      .join('')}</select>
      <span class="verdict ${RUN_KIND[run.status] ?? 'wait'}">${esc(RUN_WORD[run.status] ?? run.status)}</span>
      <span class="ftext" title="${esc(run.text)}">“${esc(run.text)}”</span>
      <span class="fmeta">${done} of ${run.nodes.length} done · ${run.status === 'running' ? `<span data-since="${run.startedAt}">${clock(Date.now() - run.startedAt)}</span>` : clock((run.endedAt || Date.now()) - run.startedAt)}${spent}${parent !== -1 ? ` · re-run of run ${all.length - parent}` : ''}</span>
      ${run.status === 'running' ? `<button class="ghost stop" type="button" id="f-stoprun">Stop run</button>` : ''}
      ${broken ? `<button class="ghost" type="button" data-rerun="${esc(broken.id)}" title="A new run that keeps the finished steps before it.">Retry from ${esc(broken.agent)}</button>` : ''}
      ${waitingFor ? `<p class="fwait">✋ <b>${esc(waitingFor.agent)}</b> is waiting for your OK. Read the report before it, then press <b>Continue</b> on its box.</p>` : ''}
      ${run.note ? `<p class="fnote">${esc(run.note)}</p>` : ''}`
  }

  const drawInspect = () => {
    const panel = $('f-inspect')
    const { run } = shown()
    const node = fl.sel?.kind === 'node' ? nodeById(fl.sel.id) : undefined
    const edge = fl.sel?.kind === 'edge' ? shown().edges.find(one => one.id === fl.sel.id) : undefined
    const step = node && run ? stepOf(run, node.id) : undefined

    // An open Model menu is not redrawn under the pointer.
    if (document.activeElement?.matches?.('#f-inspect select')) {
      return
    }

    if (
      !changed('inspect', [
        fl.sel,
        fl.view,
        run?.id,
        run?.status,
        step,
        edge?.gate,
        node && [agentOf(node.agent).claudeModel, agentOf(node.agent).claudeEffort, node.onFail, fl.draft?.edges.length],
      ])
    ) {
      return
    }

    if (!node && !edge) {
      panel.hidden = true

      return
    }
    panel.hidden = false
    const close = '<button class="x" type="button" data-fclose-inspect aria-label="Close">×</button>'

    if (edge) {
      const from = nodeById(edge.from)
      const to = nodeById(edge.to)

      panel.innerHTML = `<header><b>${esc(from?.agent ?? '?')} → ${esc(to?.agent ?? '?')}</b>${close}</header>
        <p class="sub">When ${esc(from?.agent ?? 'it')} finishes, its report goes to ${esc(to?.agent ?? 'the next agent')}.</p>
        ${
          run
            ? `<p>${edge.gate ? (edge.approved ? 'You said OK on this arrow.' : 'This arrow waits for your OK.') : 'This arrow passes the report on by itself.'}</p>`
            : `<label class="fchoice"><input type="radio" name="f-gate" value="auto"${edge.gate ? '' : ' checked'}> <span><b>Pass it on by itself</b><small>The next agent starts as soon as this one is done.</small></span></label>
        <label class="fchoice"><input type="radio" name="f-gate" value="gate"${edge.gate ? ' checked' : ''}> <span><b>Ask me first</b><small>The flow waits until you read the report and press Continue.</small></span></label>
        <footer><button class="ghost danger" type="button" data-fremove>Delete arrow</button></footer>`
        }`

      return
    }
    const agent = agentOf(node.agent)

    if (run) {
      const op = step.missionId ? ctx.state.feed.find(one => one.id === step.missionId) : undefined

      const isOver = run.status !== 'running'
      const spent = usageText({ tokens: step.tokens, cost: step.cost })

      panel.innerHTML = `<header>${avatar(agent, moodOf(step.status))}<b>${esc(node.agent)}</b>${close}</header>
        <p><span class="fstat st-${esc(step.status)}">${esc(STEP_WORD[step.status] ?? step.status)}${step.verdict ? ` · ${esc(step.verdict)}` : ''}</span></p>
        ${spent ? `<p class="sub">Used ${esc(spent)}${run.rounds?.[node.id] ? ` over ${run.rounds[node.id] + 1} rounds` : ''}</p>` : ''}
        ${isOver ? `<p><button class="ghost" type="button" data-rerun="${esc(node.id)}" title="A new run: the steps before this one keep their reports, this one and the ones after it run again.">Re-run from here</button></p>` : ''}
        ${step.startedAt ? `<p class="sub">Started ${esc(timeOf(step.startedAt))}${step.endedAt ? ` · took ${esc(clock(step.endedAt - step.startedAt))}` : ''}${op?.model ? ` · on ${esc(modelInfo(op.model).label)}` : ''}</p>` : ''}
        ${step.note ? `<p class="fnote">${esc(step.note)}</p>` : ''}
        <p class="sub"><b>Task:</b> ${esc(node.task || 'none: it carries on from the reports before it')}</p>
        <footer>${op?.report ? `<button class="ghost" type="button" data-freport="${esc(op.id)}">Open report</button>` : ''}<button class="ghost" type="button" data-fchat="${esc(node.agent)}">Open its chat</button>${
          step.status === 'gate' && run.status === 'running' ? `<button class="ghost go" type="button" data-continue="${esc(node.id)}">Continue</button>` : ''
        }</footer>`

      return
    }
    const ideas = (MISSIONS[node.agent] ?? []).slice(0, 3)

    const picker = modelPicker(agent)
    const earlier = ancestorsOf(fl.draft.nodes, fl.draft.edges, node.id)
    const back = node.onFail?.to ?? ''
    const loop = earlier.length
      ? `<label class="flabel" for="f-onfail">If it reports FAIL</label>
        <div class="floopset"><select id="f-onfail"><option value="">Carry on (the next steps run anyway)</option>${earlier
          .map(one => `<option value="${esc(one.id)}"${one.id === back ? ' selected' : ''}>Send it back to ${esc(one.agent)}</option>`)
          .join('')}</select>${back ? `<label>up to <input id="f-rounds" type="number" min="1" max="5" value="${node.onFail.max}"> times</label>` : ''}</div>
        <p class="sub">Sent back, that agent gets this report, fixes what it found, and the steps from there run again.</p>`
      : ''

    panel.innerHTML = `<header>${avatar(agent)}<b>${esc(node.agent)}</b>${close}</header>
      ${picker ? `<div class="fmodelrow">${picker}${effortPicker(agent)}<small>${esc(agent.runsOn ? 'Runs in another agent app on this PC, with no Claude app needed' : modelInfo(agent.claudeModel ?? '').note)}. This belongs to the agent, so it changes it everywhere.</small></div>` : ''}
      <label class="flabel" for="f-task">Its task in this flow</label>
      <textarea id="f-task" rows="7" placeholder="What should ${esc(node.agent)} do with what it gets? Leave empty to let it carry on from the reports before it.">${esc(node.task)}</textarea>
      ${ideas.length ? `<div class="quick">${ideas.map(one => `<button class="chip" type="button" data-ftask="${esc(one.text)}">${esc(one.label)}</button>`).join('')}</div>` : ''}
      <p class="sub">It gets this task, the flow's mission, and the report of every agent with an arrow into it.</p>
      ${loop}
      <footer><button class="ghost danger" type="button" data-fremove>Remove from flow</button></footer>`
  }

  const draw = () => {
    drawHead()

    if (!fl.isOpen) {
      return
    }
    drawRunBar()
    drawCanvas()
    drawInspect()
  }

  /* Changes */

  const markSaved = text => {
    fl.saved = text
    drawHead()
  }

  const saveNow = async () => {
    clearTimeout(fl.timer)

    if (!fl.draft || !fl.isDirty) {
      return true
    }
    const sent = clone(fl.draft)

    fl.isDirty = false

    try {
      const { flow, version } = await api('/api/flows/save', { flow: sent })
      const at = fl.list.findIndex(one => one.id === flow.id)

      // Our own save is no news: only someone else's change reloads the flows.
      fl.version = version

      if (at === -1) {
        fl.list.push(flow)
      } else {
        fl.list[at] = flow
      }
      markSaved(fl.isDirty ? 'Saving…' : 'Saved')

      return true
    } catch (error) {
      fl.isDirty = true
      markSaved(`Not saved: ${error.message}`)

      return false
    }
  }

  const edited = () => {
    fl.isDirty = true
    markSaved('Saving…')
    clearTimeout(fl.timer)
    fl.timer = setTimeout(saveNow, 500)
    draw()
  }

  /* Undo and redo */

  const HISTORY = 100
  const copyOf = () => JSON.stringify({ name: fl.draft.name, nodes: fl.draft.nodes, edges: fl.draft.edges })

  const pushUndo = copy => {
    if (fl.undo[fl.undo.length - 1] !== copy) {
      fl.undo.push(copy)
    }

    if (fl.undo.length > HISTORY) {
      fl.undo.shift()
    }
    fl.redo = []
    fl.deleted = null
  }

  // Call just before a change. Typing in one field is one step, not one per letter.
  const remember = (kind = '') => {
    if (!fl.draft) {
      return
    }
    const now = Date.now()
    const isSameTyping = kind !== '' && kind === fl.lastKind && now - fl.lastAt < 1500

    fl.lastKind = kind
    fl.lastAt = now

    if (!isSameTyping) {
      pushUndo(copyOf())
    }
  }

  const restore = copy => {
    const { name, nodes, edges } = JSON.parse(copy)

    Object.assign(fl.draft, { name, nodes, edges })

    if (fl.sel && !nodes.some(node => node.id === fl.sel.id) && !edges.some(edge => edge.id === fl.sel.id)) {
      fl.sel = null
    }
    fl.lastKind = ''
    // The side panel shows the restored task, not the one it had.
    delete fl.sig.inspect
    edited()
  }

  const undelete = async () => {
    const flow = fl.deleted

    fl.deleted = null

    if (!flow) {
      return
    }

    try {
      const { flow: back, version } = await api('/api/flows/save', { flow })

      fl.version = version
      fl.list.push(back)
      fl.view = 'edit'
      keep.set('deck.flowView', 'edit')
      open(back.id)
      toast({ agent: agentOf(back.nodes[0]?.agent ?? ''), title: `“${back.name}” is back`, text: 'Undo brought the deleted flow back.' })
    } catch (error) {
      toast({ agent: agentOf(''), title: 'Could not bring it back', text: error.message, isBad: true })
    }
  }

  const undo = () => {
    if (fl.view !== 'edit') {
      return
    }

    if (fl.undo.length === 0) {
      void undelete()

      return
    }
    fl.redo.push(copyOf())
    restore(fl.undo.pop())
  }

  const redo = () => {
    if (fl.view !== 'edit' || fl.redo.length === 0) {
      return
    }
    fl.undo.push(copyOf())
    restore(fl.redo.pop())
  }

  const open = id => {
    const flow = fl.list.find(one => one.id === id)

    fl.draft = flow ? clone(flow) : null
    fl.sel = null
    fl.runId = ''
    fl.saved = ''
    // Each flow has its own history.
    fl.undo = []
    fl.redo = []
    fl.lastKind = ''
    fl.deleted = null
    keep.set('deck.flow', flow?.id ?? '')
    fl.sig = {}
    draw()
    fit()
  }

  // Rename a flow from its tab. The open flow's unsaved edits stay; only its name changes.
  const startRename = id => {
    if (fl.list.some(one => one.id === id)) {
      fl.renaming = id
      drawHead()
    }
  }

  const finishRename = async (id, raw, isKept = true) => {
    if (fl.renaming !== id) {
      return
    }
    fl.renaming = ''
    const flow = fl.list.find(one => one.id === id)
    const name = String(raw ?? '').trim().slice(0, 80)
    const before = flow ? (flow.id === fl.draft?.id ? fl.draft.name : flow.name) : ''

    if (!flow || !isKept || name === '' || name === before) {
      drawHead()
      $('f-list').querySelector(`[data-open="${CSS.escape(id)}"]`)?.focus()

      return
    }
    flow.name = name

    if (fl.draft?.id === id) {
      fl.draft.name = name
    }
    drawHead()
    $('f-list').querySelector(`[data-open="${CSS.escape(id)}"]`)?.focus()

    try {
      const { version } = await api('/api/flows/rename', { id, name })

      fl.version = version
      markSaved('Renamed')
    } catch (error) {
      toast({ agent: agentOf(''), title: 'Could not rename the flow', text: error.message, isBad: true })
      void load()
    }
  }

  // Move a flow's tab to a new place in the list, and keep that order on the server.
  const moveFlow = async (id, toIndex) => {
    const from = fl.list.findIndex(one => one.id === id)
    const to = Math.max(0, Math.min(fl.list.length - 1, toIndex))

    if (from === -1 || from === to) {
      return
    }
    const [flow] = fl.list.splice(from, 1)

    fl.list.splice(to, 0, flow)
    drawHead()
    $('f-list').querySelector(`[data-open="${CSS.escape(id)}"]`)?.focus()

    try {
      const { version } = await api('/api/flows/order', { ids: fl.list.map(one => one.id) })

      fl.version = version
    } catch (error) {
      toast({ agent: agentOf(''), title: 'Could not save the new order', text: error.message, isBad: true })
      void load()
    }
  }

  const showNewMenu = isShown => {
    $('f-newmenu').hidden = !isShown
    $('f-new').setAttribute('aria-expanded', String(isShown))

    if (isShown) {
      $('f-newmenu').querySelector('button:not(:disabled)')?.focus()
    }
  }

  // A name no other flow has: "New flow", "New flow 2", …
  const freeName = base => {
    const taken = new Set(fl.list.map(one => one.name.toLowerCase()))
    let name = base.slice(0, 80)

    for (let n = 2; taken.has(name.toLowerCase()); n += 1) {
      name = `${base.slice(0, 74)} ${n}`
    }

    return name
  }

  // A new flow: 'empty', 'tpl' (PM → Dev → QA) or 'copy' (the open flow, with fresh ids).
  const create = async kind => {
    const source = kind === 'copy' && fl.draft ? clone(fl.draft) : null

    await saveNow()
    const useTemplate = kind === 'tpl'
    const flow = {
      id: randomId('f'),
      name: freeName(source ? `Copy of ${source.name}` : useTemplate ? TEMPLATE.name : 'New flow'),
      nodes: [],
      edges: [],
    }

    if (source) {
      const ids = new Map(source.nodes.map(node => [node.id, randomId('n')]))

      flow.nodes = source.nodes.map(node => ({
        ...node,
        id: ids.get(node.id),
        ...(node.onFail ? { onFail: { ...node.onFail, to: ids.get(node.onFail.to) ?? node.onFail.to } } : {}),
      }))
      flow.edges = source.edges.map(edge => ({ ...edge, id: randomId('e'), from: ids.get(edge.from), to: ids.get(edge.to) }))
    } else if (useTemplate) {
      TEMPLATE.steps.forEach((step, index) => {
        flow.nodes.push({ id: randomId('n'), agent: step.agent, x: 80 + index * 320, y: 140, task: step.task })
      })

      for (let index = 1; index < flow.nodes.length; index += 1) {
        flow.edges.push({ id: randomId('e'), from: flow.nodes[index - 1].id, to: flow.nodes[index].id, gate: false })
      }
      // QA's FAIL goes back to the developer, twice at most.
      flow.nodes[2].onFail = { to: flow.nodes[1].id, max: 2 }
    }
    fl.list.push(flow)
    fl.view = 'edit'
    keep.set('deck.flowView', 'edit')
    open(flow.id)
    edited()

    if (kind !== 'tpl') {
      $('f-name').focus()
      $('f-name').select()
    }
  }

  const wouldLoop = (from, to) => {
    const edges = fl.draft.edges
    const stack = [to]
    const been = new Set()

    while (stack.length > 0) {
      const at = stack.pop()

      if (at === from) {
        return true
      }

      if (!been.has(at)) {
        been.add(at)
        stack.push(...edges.filter(edge => edge.from === at).map(edge => edge.to))
      }
    }

    return false
  }

  const connect = (from, to) => {
    if (from === to) {
      return
    }

    if (fl.draft.edges.some(edge => edge.from === from && edge.to === to)) {
      toast({ agent: agentOf(nodeById(to)?.agent ?? ''), title: 'Already connected', text: 'Those two have an arrow already.', isBad: true })

      return
    }

    if (wouldLoop(from, to)) {
      toast({ agent: agentOf(nodeById(to)?.agent ?? ''), title: 'That would make a loop', text: 'A flow has to go one way. Remove an arrow first.', isBad: true })

      return
    }
    remember()
    fl.draft.edges.push({ id: randomId('e'), from, to, gate: false })
    edited()
  }

  // A click on an agent in the list adds it after the selected box; a drop puts it where it lands.
  const addAgent = (name, at) => {
    if (!byName(name)) {
      return
    }

    if (!fl.draft) {
      void create(false).then(() => addAgent(name, at))

      return
    }

    if (fl.view !== 'edit') {
      setView('edit')
    }
    const nodes = fl.draft.nodes
    const after = fl.sel?.kind === 'node' ? nodes.find(node => node.id === fl.sel.id) : undefined
    const last = after ?? nodes.reduce((best, node) => (!best || node.x > best.x ? node : best), undefined)
    const spot = at ? { x: snap(at.x - NODE_W / 2), y: snap(at.y - NODE_H / 2) } : last ? { x: last.x + NODE_W + 100, y: last.y } : { x: 80, y: 140 }

    while (!at && nodes.some(node => Math.abs(node.x - spot.x) < NODE_W && Math.abs(node.y - spot.y) < NODE_H)) {
      spot.y += NODE_H + 40
    }
    const node = { id: randomId('n'), agent: name, x: spot.x, y: spot.y, task: '' }

    remember()
    nodes.push(node)

    if (after && !at) {
      fl.draft.edges.push({ id: randomId('e'), from: after.id, to: node.id, gate: false })
    }
    fl.sel = { kind: 'node', id: node.id }
    edited()
    reveal(node.id)
  }

  const removeSelected = () => {
    if (!fl.draft || fl.view !== 'edit' || !fl.sel) {
      return
    }
    remember()

    if (fl.sel.kind === 'node') {
      fl.draft.nodes = fl.draft.nodes.filter(node => node.id !== fl.sel.id)
      fl.draft.edges = fl.draft.edges.filter(edge => edge.from !== fl.sel.id && edge.to !== fl.sel.id)

      // A loop that sent its FAIL back to the removed box goes with it.
      for (const node of fl.draft.nodes) {
        if (node.onFail?.to === fl.sel.id) {
          delete node.onFail
        }
      }
    } else {
      fl.draft.edges = fl.draft.edges.filter(edge => edge.id !== fl.sel.id)
    }
    fl.sel = null
    edited()
  }

  const select = sel => {
    fl.sel = sel
    draw()

    // The task box is not focused for you: Ctrl+Z and Delete keep working on the board.
    if (sel?.kind === 'node') {
      reveal(sel.id)
    }
  }

  const setView = view => {
    fl.view = view
    keep.set('deck.flowView', view)
    fl.sel = null
    fl.sig = {}
    draw()
    fit()
  }

  /* Runs */

  const openRunDialog = async () => {
    if (!fl.draft || !(await saveNow())) {
      return
    }
    const starts = fl.draft.nodes.filter(node => !fl.draft.edges.some(edge => edge.to === node.id))
    const ideas = starts.flatMap(node => MISSIONS[node.agent] ?? []).slice(0, 4)
    const remembered = ctx.keep.get('deck.flowText', {})

    $('f-dtitle').textContent = `Run “${fl.draft.name}”`
    $('f-dsub').innerHTML = `It starts with ${starts.map(node => `<b>${esc(node.agent)}</b>`).join(' and ')}. Each agent's report goes along its arrows to the next one.`
    $('f-ideas').innerHTML = ideas.map(one => `<button class="chip" type="button" data-fidea="${esc(one.text)}">${esc(one.label)}</button>`).join('')
    $('f-text').value = remembered[fl.draft.id] ?? ''
    $('f-dialog').hidden = false
    $('f-text').focus()
  }

  const closeRunDialog = () => {
    $('f-dialog').hidden = true
  }

  const run = async () => {
    const text = $('f-text').value.trim()

    if (!text) {
      $('f-text').focus()

      return
    }

    try {
      const { id } = await api('/api/flows/run', { id: fl.draft.id, text })
      const remembered = ctx.keep.get('deck.flowText', {})

      remembered[fl.draft.id] = text
      ctx.keep.set('deck.flowText', remembered)
      closeRunDialog()
      fl.runId = id
      fl.view = 'run'
      keep.set('deck.flowView', 'run')
      fl.sel = null
      fl.sig = {}
      await ctx.refresh()
      fit()
    } catch (error) {
      toast({ agent: agentOf(fl.draft.nodes[0]?.agent ?? ''), title: 'Could not start the flow', text: error.message, isBad: true })
    }
  }

  const runAction = async (path, body, failTitle) => {
    try {
      await api(path, body)
      await ctx.refresh()
    } catch (error) {
      toast({ agent: agentOf(''), title: failTitle, text: error.message, isBad: true })
    }
  }

  // Say when a flow needs you or has ended, wherever you are on the page.
  const notice = () => {
    for (const run of fl.runs) {
      const gate = run.nodes.find(node => run.steps[node.id]?.status === 'gate')
      const now = `${run.status}|${gate?.id ?? ''}`
      const before = fl.notes.get(run.id)

      fl.notes.set(run.id, now)

      if (before === undefined || before === now) {
        continue
      }
      const show = () => {
        ctx.openFlows()
        open(run.flowId)
        fl.runId = run.id
        setView('run')
      }

      if (gate && run.status === 'running') {
        toast({ agent: agentOf(gate.agent), title: `${run.name}: your OK, please`, text: `${gate.agent} is waiting for you to press Continue.`, onOpen: show })
        notify?.({ title: `${run.name}: your OK, please`, body: `${gate.agent} is waiting for you to press Continue.`, onClick: show })
      } else if (run.status !== 'running') {
        const last = [...run.nodes].reverse().find(node => run.steps[node.id]?.status !== 'skipped') ?? run.nodes[0]
        const title = `${run.name}: ${(RUN_WORD[run.status] ?? run.status).toLowerCase()}`

        toast({ agent: agentOf(last?.agent ?? ''), title, text: run.note || run.text, isBad: run.status === 'failed', onOpen: show })
        notify?.({ title, body: run.note || run.text, onClick: show })
      }
    }
  }

  /* From the page */

  const load = async () => {
    try {
      const { flows, version } = await api('/api/flows')

      fl.list = Array.isArray(flows) ? flows : []
      fl.version = version

      if (!fl.isDirty) {
        const id = fl.draft?.id ?? keep.get('deck.flow', '')
        const flow = fl.list.find(one => one.id === id) ?? (fl.draft ? undefined : fl.list[0])
        const before = JSON.stringify(fl.draft)

        if (flow && (!fl.draft || fl.draft.id === flow.id)) {
          fl.draft = clone(flow)
        } else if (!flow && fl.draft && !fl.list.some(one => one.id === fl.draft.id)) {
          fl.draft = fl.list[0] ? clone(fl.list[0]) : null
        }

        if (fl.sel && !shown().nodes.some(node => node.id === fl.sel.id) && !shown().edges.some(edge => edge.id === fl.sel.id)) {
          fl.sel = null
        }

        // Redraw the side panel only when the flow really changed, so typing there is never cut off.
        if (JSON.stringify(fl.draft) !== before) {
          fl.sig = {}
        }
      }
      draw()
    } catch {
      // the next state brings another try
    }
  }

  // What the run on show looked like at the last poll, to see what just happened in it.
  const lastLook = new Map()

  // A world point on the board, in page coordinates.
  const onPage = point => {
    const box = canvas.getBoundingClientRect()

    return { x: box.left + fl.pan.x + point.x * fl.zoom, y: box.top + fl.pan.y + point.y * fl.zoom }
  }

  // Reports fly: a paper plane along each arrow into a step that just started, a boomerang along
  // the loop when a step sent its FAIL back, and confetti when the run ends well.
  const celebrate = () => {
    const run = shownRun()

    if (!fl.isOpen || !run) {
      return
    }
    const before = lastLook.get(run.id)
    const now = { status: run.status, steps: Object.fromEntries(Object.entries(run.steps).map(([id, step]) => [id, step.status])), rounds: { ...(run.rounds ?? {}) } }

    lastLook.set(run.id, now)

    if (!before) {
      return
    }
    const byId = new Map(run.nodes.map(node => [node.id, node]))

    for (const node of run.nodes) {
      const was = before.steps[node.id]
      const is = now.steps[node.id]

      if (is === 'running' && was !== 'running') {
        for (const edge of run.edges.filter(one => one.to === node.id && now.steps[one.from] === 'done')) {
          const from = byId.get(edge.from)
          const [a, b] = [{ x: from.x + NODE_W, y: from.y + NODE_H / 2 }, { x: node.x, y: node.y + NODE_H / 2 }]
          const reach = Math.max(60, Math.abs(b.x - a.x) / 2)

          play('whoosh')
          void fly('paper', [onPage(a), onPage({ x: a.x + reach, y: a.y - 40 }), onPage({ x: b.x - reach, y: b.y - 40 }), onPage(b)], 900).then(() => {
            play('catch')
            pulse(document.querySelector(`.fnode[data-node="${CSS.escape(node.id)}"] .av`), 'caught', 600)
          })
        }
      }

      if (is === 'done' && was !== 'done') {
        play('thud')
      }

      if ((now.rounds[node.id] ?? 0) > (before.rounds[node.id] ?? 0) && node.onFail) {
        const target = byId.get(node.onFail.to)

        if (target) {
          const [a, b] = [{ x: node.x + NODE_W / 2, y: node.y + NODE_H }, { x: target.x + NODE_W / 2, y: target.y + NODE_H }]
          const low = Math.max(a.y, b.y) + Math.max(70, Math.abs(a.x - b.x) / 4)

          play('uhoh')
          void fly('boomerang', [onPage(a), onPage({ x: a.x, y: low }), onPage({ x: b.x, y: low }), onPage(b)], 1300).then(() => {
            play('knock')
            pulse(document.querySelector(`.fnode[data-node="${CSS.escape(target.id)}"]`), 'knocked', 700)
          })
        }
      }
    }

    if (now.status !== before.status && now.status !== 'running') {
      if (now.status === 'done') {
        const box = canvas.getBoundingClientRect()

        play('tada')
        ctx.burst?.(box.left + box.width / 2, box.top + box.height / 2)
      } else if (now.status === 'failed') {
        play('uhoh')
      }
    }
  }

  const onState = data => {
    fl.runs = Array.isArray(data.runs) ? data.runs : []
    notice()

    if (data.flowsVersion !== fl.version && !fl.isDirty) {
      void load()
    }
    draw()
    celebrate()
  }

  const show = isOpen => {
    fl.isOpen = isOpen
    document.querySelector('.app').classList.toggle('flowing', isOpen)
    $('flows').hidden = !isOpen
    $('chat').hidden = isOpen
    $('flows-btn').setAttribute('aria-pressed', String(isOpen))
    fl.sig = {}

    if (isOpen) {
      draw()
      requestAnimationFrame(fit)
    } else {
      void saveNow()
    }
  }

  /* Wiring */

  const capture = event => canvas.setPointerCapture(event.pointerId)

  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.target.closest('button, textarea, input, select, label, .finspect, .fzoom, .fstart')) {
      return
    }
    const port = event.target.closest('.fport.out')
    const box = event.target.closest('.fnode')
    const edge = event.target.closest('path[data-edge]')
    const at = toWorld(event)

    if (fl.view === 'edit' && port) {
      fl.act = { kind: 'link', from: port.dataset.out, x: at.x, y: at.y, over: '' }
      capture(event)
      drawCanvas()
    } else if (box) {
      const node = nodeById(box.dataset.node)

      fl.act = {
        kind: fl.view === 'edit' ? 'move' : 'tap',
        id: node.id,
        sx: event.clientX,
        sy: event.clientY,
        ox: node.x,
        oy: node.y,
        moved: false,
        // The flow before the move, kept for undo if the box really moves.
        before: fl.view === 'edit' ? copyOf() : '',
      }
      capture(event)
    } else if (edge) {
      select({ kind: 'edge', id: edge.dataset.edge })
    } else {
      fl.act = { kind: 'pan', sx: event.clientX, sy: event.clientY, ox: fl.pan.x, oy: fl.pan.y, moved: false }
      canvas.classList.add('panning')
      capture(event)
    }
  })

  canvas.addEventListener('pointermove', event => {
    const act = fl.act

    if (!act) {
      return
    }

    if (act.kind === 'link') {
      const at = toWorld(event)
      const over = document.elementFromPoint(event.clientX, event.clientY)?.closest('.fnode')?.dataset.node ?? ''

      Object.assign(act, { x: at.x, y: at.y, over: over === act.from ? '' : over })
      drawCanvas()
    } else if (act.kind === 'move' || act.kind === 'tap') {
      const dx = (event.clientX - act.sx) / fl.zoom
      const dy = (event.clientY - act.sy) / fl.zoom

      if (!act.moved && Math.hypot(dx, dy) < 4) {
        return
      }
      act.moved = true

      if (act.kind === 'move') {
        const node = fl.draft.nodes.find(one => one.id === act.id)

        node.x = snap(act.ox + dx)
        node.y = snap(act.oy + dy)
        drawCanvas()
      }
    } else if (act.kind === 'pan') {
      act.moved = act.moved || Math.hypot(event.clientX - act.sx, event.clientY - act.sy) > 3
      fl.pan = { x: act.ox + event.clientX - act.sx, y: act.oy + event.clientY - act.sy }
      place()
    }
  })

  const endAct = event => {
    const act = fl.act

    fl.act = null
    canvas.classList.remove('panning')

    if (!act) {
      return
    }

    if (act.kind === 'link') {
      const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('.fnode')?.dataset.node

      if (target && target !== act.from) {
        connect(act.from, target)
      } else {
        drawCanvas()
      }
    } else if (act.kind === 'move') {
      if (act.moved) {
        fl.lastKind = ''
        pushUndo(act.before)
        edited()
      } else {
        select({ kind: 'node', id: act.id })
      }
    } else if (act.kind === 'tap') {
      select({ kind: 'node', id: act.id })
    } else if (act.kind === 'pan' && !act.moved && fl.sel) {
      select(null)
    }
  }

  canvas.addEventListener('pointerup', endAct)
  canvas.addEventListener('pointercancel', endAct)
  canvas.addEventListener(
    'wheel',
    event => {
      if (event.target.closest('.finspect')) {
        return
      }
      event.preventDefault()

      if (event.ctrlKey || event.metaKey) {
        zoomAt(Math.exp(-event.deltaY * 0.0025), event.clientX, event.clientY)
      } else {
        fl.pan = { x: fl.pan.x - event.deltaX, y: fl.pan.y - event.deltaY }
        place()
      }
    },
    { passive: false },
  )

  $('flows').addEventListener('click', event => {
    const target = event.target
    const gateLabel = target.closest('.fgate')
    const zoom = target.closest('[data-zoom]')?.dataset.zoom
    const proceed = target.closest('[data-continue]')
    const view = target.closest('[data-fview]')?.dataset.fview

    const step = target.closest('[data-hist]')?.dataset.hist
    const newKind = target.closest('[data-new]:not(:disabled)')?.dataset.new
    const openId = target.closest('[data-open]')?.dataset.open

    if (!target.closest('#f-new')) {
      showNewMenu(false)
    }

    if (target.closest('#f-new')) {
      showNewMenu($('f-newmenu').hidden)
    } else if (newKind) {
      void create(newKind)
    } else if (openId) {
      if (openId !== fl.draft?.id) {
        void saveNow().then(() => open(openId))
      }
    } else if (step) {
      step === 'undo' ? undo() : redo()
    } else if (gateLabel) {
      select({ kind: 'edge', id: gateLabel.dataset.edge })
    } else if (zoom) {
      const box = canvas.getBoundingClientRect()

      zoom === 'fit' ? fit() : zoomAt(zoom === '+' ? 1.2 : 1 / 1.2, box.left + box.width / 2, box.top + box.height / 2)
    } else if (proceed && !proceed.disabled) {
      proceed.disabled = true
      void runAction('/api/flows/continue', { runId: shownRun()?.id, nodeId: proceed.dataset.continue }, 'Could not continue')
    } else if (target.closest('[data-rerun]')) {
      const button = target.closest('[data-rerun]')

      button.disabled = true
      api('/api/flows/rerun', { runId: shownRun()?.id, nodeId: button.dataset.rerun })
        .then(async ({ id }) => {
          fl.runId = id
          fl.sel = null
          fl.sig = {}
          await ctx.refresh()
        })
        .catch(error => {
          button.disabled = false
          toast({ agent: agentOf(''), title: 'Could not re-run it', text: error.message, isBad: true })
        })
    } else if (view && view !== fl.view) {
      setView(view)
    } else if (target.closest('#f-run')) {
      void openRunDialog()
    } else if (target.closest('#f-stoprun')) {
      const button = target.closest('#f-stoprun')

      if (fl.armed.id === 'stoprun' && Date.now() < fl.armed.until) {
        button.disabled = true
        void runAction('/api/flows/stop', { runId: shownRun()?.id }, 'Could not stop the run')
      } else {
        fl.armed = { id: 'stoprun', until: Date.now() + ARM_MS }
        button.textContent = 'Sure? Stop it'
        button.classList.add('armed')
        setTimeout(() => {
          if (button.isConnected && fl.armed.id === 'stoprun') {
            button.textContent = 'Stop run'
            button.classList.remove('armed')
          }
        }, ARM_MS)
      }
    } else if (target.closest('#f-delete')) {
      if (fl.armed.id === 'delete' && Date.now() < fl.armed.until) {
        // A copy as it is on screen, unsaved edits included: Undo saves it back.
        const gone = clone(fl.draft)

        fl.armed = { id: '', until: 0 }
        clearTimeout(fl.timer)
        fl.isDirty = false
        api('/api/flows/delete', { id: gone.id })
          .then(answer => {
            fl.version = answer.version
            fl.list = fl.list.filter(one => one.id !== gone.id)
            open(fl.list[0]?.id ?? '')
            fl.deleted = gone
            drawHead()
            toast({
              agent: agentOf(gone.nodes[0]?.agent ?? ''),
              title: `Deleted “${gone.name}”`,
              text: 'Press Undo or Ctrl+Z to bring it back.',
              action: 'Undo',
              onOpen: () => void undelete(),
            })
          })
          .catch(error => toast({ agent: agentOf(''), title: 'Could not delete it', text: error.message, isBad: true }))
      } else {
        fl.armed = { id: 'delete', until: Date.now() + ARM_MS }
        drawHead()
        setTimeout(drawHead, ARM_MS + 50)
      }
    } else if (target.closest('[data-fremove]')) {
      removeSelected()
    } else if (target.closest('[data-fclose-inspect]')) {
      select(null)
    } else if (target.closest('[data-ftask]')) {
      const node = fl.draft?.nodes.find(one => one.id === fl.sel?.id)

      if (node) {
        remember()
        node.task = target.closest('[data-ftask]').dataset.ftask
        $('f-task').value = node.task
        edited()
      }
    } else if (target.closest('[data-freport]')) {
      openReport(target.closest('[data-freport]').dataset.freport)
    } else if (target.closest('[data-fchat]')) {
      openChat(target.closest('[data-fchat]').dataset.fchat)
    } else if (target.closest('[data-fstart]')) {
      void create(target.closest('[data-fstart]').dataset.fstart === 'tpl')
    }
  })

  $('flows').addEventListener('input', event => {
    if (event.target.id === 'f-task') {
      const node = fl.draft?.nodes.find(one => one.id === fl.sel?.id)

      if (node) {
        remember(`task:${node.id}`)
        node.task = event.target.value
        edited()
      }
    } else if (event.target.id === 'f-name' && fl.draft) {
      remember('name')
      fl.draft.name = event.target.value
      edited()
    }
  })

  $('flows').addEventListener('change', event => {
    const node = fl.draft?.nodes.find(one => one.id === fl.sel?.id)

    if (event.target.id === 'f-onfail' && node) {
      remember()

      if (event.target.value) {
        node.onFail = { to: event.target.value, max: node.onFail?.max ?? 2 }
      } else {
        delete node.onFail
      }
      delete fl.sig.inspect
      edited()

      return
    }

    if (event.target.id === 'f-rounds' && node?.onFail) {
      remember(`rounds:${node.id}`)
      node.onFail.max = Math.min(5, Math.max(1, Math.round(Number(event.target.value) || 1)))
      event.target.value = String(node.onFail.max)
      edited()

      return
    }

    if (event.target.name === 'f-gate') {
      const edge = fl.draft?.edges.find(one => one.id === fl.sel?.id)

      if (edge) {
        remember()
        edge.gate = event.target.value === 'gate'
        edited()
      }
    } else if (event.target.id === 'f-pick') {
      const value = event.target.value

      if (value === '__new' || value === '__tpl' || value === '__copy') {
        void create(value === '__tpl' ? 'tpl' : value === '__copy' ? 'copy' : 'empty')
      } else {
        void saveNow().then(() => open(value))
      }
    } else if (event.target.id === 'f-runpick') {
      fl.runId = event.target.value
      fl.sel = null
      fl.sig = {}
      draw()
    }
  })

  $('f-dialog').addEventListener('click', event => {
    if (event.target.id === 'f-dialog' || event.target.closest('[data-fclose]')) {
      closeRunDialog()
    } else if (event.target.closest('#f-go')) {
      void run()
    } else if (event.target.closest('[data-fidea]')) {
      $('f-text').value = event.target.closest('[data-fidea]').dataset.fidea
      $('f-text').focus()
    }
  })

  $('f-text').addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      void run()
    } else if (event.key === 'Escape') {
      closeRunDialog()
    }
  })

  // Agents come in from the list on the left: a click adds one, a drag drops it where you let go.
  $('list').addEventListener('pointerdown', event => {
    const row = event.target.closest('.row')

    if (!fl.isOpen || !row || event.button !== 0) {
      return
    }
    const name = row.dataset.name
    const start = { x: event.clientX, y: event.clientY }
    let ghost = null

    const move = moving => {
      if (!ghost && Math.hypot(moving.clientX - start.x, moving.clientY - start.y) > 6) {
        ghost = document.createElement('div')
        ghost.className = 'fghost'
        ghost.innerHTML = `${avatar(agentOf(name))}<b>${esc(name)}</b>`
        document.body.append(ghost)
      }

      if (ghost) {
        ghost.style.left = `${moving.clientX}px`
        ghost.style.top = `${moving.clientY}px`
      }
    }
    const up = ending => {
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', up)

      if (!ghost) {
        addAgent(name)

        return
      }
      ghost.remove()
      const box = canvas.getBoundingClientRect()
      const isOver = ending.clientX > box.left && ending.clientX < box.right && ending.clientY > box.top && ending.clientY < box.bottom

      if (isOver) {
        addAgent(name, toWorld(ending))
      }
    }

    event.preventDefault()
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
  })

  addEventListener('keydown', event => {
    if (!fl.isOpen || !$('f-dialog').hidden) {
      return
    }
    const isTyping = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName ?? '')
    const key = event.key.toLowerCase()

    if (!$('f-newmenu').hidden) {
      if (event.key === 'Escape') {
        showNewMenu(false)
        $('f-new').focus()
      }

      return
    }

    // In a text box, Ctrl+Z stays the browser's own undo for that text.
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !isTyping && (key === 'z' || key === 'y')) {
      event.preventDefault()
      key === 'y' || event.shiftKey ? redo() : undo()
    } else if (!isTyping && (event.key === 'Delete' || event.key === 'Backspace') && fl.sel) {
      event.preventDefault()
      removeSelected()
    } else if (event.key === 'Escape' && fl.sel) {
      select(null)
    }
  })

  // The flow tabs: double-click or F2 renames, Alt+← → or a drag moves, ← → steps between tabs.
  const tabs = $('f-list')
  const clearDrop = () => tabs.querySelectorAll('.drop-before, .drop-after, .dragging').forEach(one => one.classList.remove('drop-before', 'drop-after', 'dragging'))
  // Where a dragged tab would land: the tab under the pointer, and which half of it.
  const dropAt = event => {
    const chip = document.elementFromPoint(event.clientX, event.clientY)?.closest?.('#f-list [data-open]')

    if (!chip || chip.dataset.open === fl.dragging) {
      return undefined
    }
    const box = chip.getBoundingClientRect()

    return { chip, isAfter: event.clientX > box.left + box.width / 2 }
  }
  // A drag is a press that moves more than a few pixels; a press that doesn't is a click.
  let press = null
  let skipClick = false

  tabs.addEventListener('dblclick', event => {
    const id = event.target.closest('[data-open]')?.dataset.open

    if (id) {
      startRename(id)
    }
  })
  tabs.addEventListener('keydown', event => {
    const input = event.target.closest('[data-rename]')

    if (input) {
      if (event.key === 'Enter' || event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        void finishRename(input.dataset.rename, input.value, event.key === 'Enter')
      }

      return
    }
    const id = event.target.closest('[data-open]')?.dataset.open

    if (!id) {
      return
    }
    const at = fl.list.findIndex(one => one.id === id)

    if (event.key === 'F2') {
      event.preventDefault()
      startRename(id)
    } else if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && event.altKey) {
      event.preventDefault()
      void moveFlow(id, at + (event.key === 'ArrowLeft' ? -1 : 1))
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      const next = fl.list[at + (event.key === 'ArrowLeft' ? -1 : 1)]

      if (next) {
        tabs.querySelector(`[data-open="${CSS.escape(next.id)}"]`)?.focus()
      }
    }
  })
  tabs.addEventListener('focusout', event => {
    const input = event.target.closest?.('[data-rename]')

    if (input) {
      void finishRename(input.dataset.rename, input.value)
    }
  })
  tabs.addEventListener('pointerdown', event => {
    const chip = event.target.closest?.('[data-open]')

    if (chip && event.button === 0) {
      press = { id: chip.dataset.open, x: event.clientX, chip }
    }
  })
  addEventListener('pointermove', event => {
    if (!press) {
      return
    }
    if (!fl.dragging) {
      if (Math.abs(event.clientX - press.x) < 6) {
        return
      }
      fl.dragging = press.id
      press.chip.classList.add('dragging')
      tabs.classList.add('sorting')
    }
    tabs.querySelectorAll('.drop-before, .drop-after').forEach(one => one.classList.remove('drop-before', 'drop-after'))
    const spot = dropAt(event)

    spot?.chip.classList.add(spot.isAfter ? 'drop-after' : 'drop-before')
  })
  addEventListener('pointerup', event => {
    const id = fl.dragging
    const spot = id ? dropAt(event) : undefined

    press = null

    if (!id) {
      return
    }
    fl.dragging = ''
    tabs.classList.remove('sorting')
    clearDrop()
    // The click that ends a drag doesn't also open the tab under it.
    skipClick = true
    setTimeout(() => {
      skipClick = false
    }, 0)

    if (spot) {
      const from = fl.list.findIndex(one => one.id === id)
      const target = fl.list.findIndex(one => one.id === spot.chip.dataset.open)
      const to = spot.isAfter ? (from < target ? target : target + 1) : from < target ? target - 1 : target

      void moveFlow(id, to)
    }
  })
  addEventListener('pointercancel', () => {
    press = null
    fl.dragging = ''
    tabs.classList.remove('sorting')
    clearDrop()
  })
  tabs.addEventListener(
    'click',
    event => {
      if (skipClick) {
        event.stopPropagation()
        event.preventDefault()
      }
    },
    true,
  )

  // A click anywhere outside the "New flow" menu closes it.
  addEventListener('pointerdown', event => {
    if (!$('f-newmenu').hidden && !event.target.closest?.('.fnew')) {
      showNewMenu(false)
    }
  })
  addEventListener('resize', () => fl.isOpen && place())
  // Only the pan moves the board. A browser that still scrolls the box (to show a focused field) is put back.
  canvas.addEventListener('scroll', () => {
    canvas.scrollLeft = 0
    canvas.scrollTop = 0
  })
  addEventListener('beforeunload', () => {
    if (fl.isDirty) {
      void saveNow()
    }
  })

  place()
  void load()

  return {
    isOpen: () => fl.isOpen,
    show,
    toggle: () => show(!fl.isOpen),
    addAgent,
    onState,
  }
}
