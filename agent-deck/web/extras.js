// The deck's extras: schedules, the agent editor, "Send to…" on a report, report search, desktop
// notifications, and the picker of the Claude session that runs the deck's missions.
import { party, play, pulse } from '/fun.js'

const DAYS = [
  [1, 'Mon'],
  [2, 'Tue'],
  [3, 'Wed'],
  [4, 'Thu'],
  [5, 'Fri'],
  [6, 'Sat'],
  [0, 'Sun'],
]

const daysText = days => {
  const set = new Set(days)

  if (set.size === 7) {
    return 'Every day'
  }

  if (set.size === 5 && [1, 2, 3, 4, 5].every(day => set.has(day))) {
    return 'Mon–Fri'
  }

  return DAYS.filter(([day]) => set.has(day))
    .map(([, name]) => name)
    .join(', ')
}

const shortPath = cwd => String(cwd ?? '').split(/[\\/]/).filter(Boolean).slice(-2).join('/') || 'a session'

export const initExtras = ctx => {
  const { $, api, esc, avatar, agentOf, toast, keep, MISSIONS, state, timeOf, openReport, select, closeReport, refresh } = ctx
  const ex = {
    schedules: [],
    flows: [],
    sig: {},
    notifyOn: keep.get('deck.notify', false) === true,
    query: '',
    timer: 0,
    hits: [],
    handoffId: '',
    editing: null,
    editor: '',
    armed: { id: '', until: 0 },
  }

  const changed = (key, value) => {
    const text = JSON.stringify(value)

    if (ex.sig[key] === text) {
      return false
    }
    ex.sig[key] = text

    return true
  }

  const openSheet = html => {
    $('sheet').innerHTML = html
    $('sheet').classList.add('open')
    $('sheet').setAttribute('aria-hidden', 'false')
    $('scrim').classList.add('open')
  }

  /* Desktop notifications: only while this tab is in the background, and only if you turned them on */

  const canNotify = () => 'Notification' in window && Notification.permission === 'granted' && ex.notifyOn

  const drawBell = () => {
    const bell = $('notify')
    const isOn = canNotify()

    bell.setAttribute('aria-pressed', String(isOn))
    bell.title = isOn ? 'Desktop notifications are on. Click to turn them off.' : 'Turn on desktop notifications for finished missions and flows waiting for you.'
  }

  const notify = ({ title, body, onClick }) => {
    if (!canNotify() || (!document.hidden && document.hasFocus())) {
      return
    }

    try {
      const note = new Notification(title, { body: String(body ?? '').slice(0, 180), tag: title })

      note.onclick = () => {
        window.focus()
        onClick?.()
        note.close()
      }
    } catch {
      // a browser that refuses: the toast in the page still shows
    }
  }

  $('notify').addEventListener('click', async () => {
    if (!('Notification' in window)) {
      toast({ agent: agentOf(''), title: 'No desktop notifications here', text: 'This browser does not offer them.', isBad: true })

      return
    }

    if (canNotify()) {
      ex.notifyOn = false
    } else {
      const answer = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission()

      ex.notifyOn = answer === 'granted'

      if (answer === 'denied') {
        toast({ agent: agentOf(''), title: 'Notifications are blocked', text: "Allow them for this page in the browser's site settings, then press the bell again.", isBad: true })
      }
    }
    keep.set('deck.notify', ex.notifyOn)
    drawBell()

    if (ex.notifyOn) {
      toast({ agent: agentOf(''), title: 'Desktop notifications on', text: 'You hear about finished missions and flows that wait for you, while this tab is in the background.' })
    }
  })

  /* The session that runs the deck's missions, when more than one is linked */

  const drawRunner = link => {
    const box = $('runner')
    const list = link?.list ?? []

    if (!changed('runner', [list.map(one => [one.id, one.cwd, one.working]), link?.runner, link?.choice])) {
      return
    }
    box.hidden = list.length < 2

    if (list.length < 2) {
      box.innerHTML = ''

      return
    }
    const options = list
      .map(one => `<option value="${esc(one.id)}"${link.choice === one.id ? ' selected' : ''}>${esc(shortPath(one.cwd))} · since ${esc(timeOf(one.since))}${one.id === link.runner ? ' (now)' : ''}</option>`)
      .join('')

    box.innerHTML = `<label title="Missions from this deck start in one Claude session. Every linked session still shows its own agents here.">Run missions in <select id="runner-pick"><option value=""${link.choice ? '' : ' selected'}>the oldest Claude session (auto)</option>${options}</select></label>`
  }

  $('runner').addEventListener('change', async event => {
    if (event.target.id !== 'runner-pick') {
      return
    }

    try {
      await api('/api/runner', { id: event.target.value })
      toast({ agent: agentOf(''), title: 'Missions now start there', text: event.target.value ? 'The deck sends new missions to the session you picked.' : 'The deck sends new missions to the session linked longest.' })
    } catch (error) {
      toast({ agent: agentOf(''), title: 'Could not change it', text: error.message, isBad: true })
    }
    void refresh()
  })

  /* Search every report the deck keeps */

  const drawHits = () => {
    const isSearching = ex.query.trim() !== ''

    $('rail-main').hidden = isSearching
    $('hits').hidden = !isSearching

    if (!isSearching) {
      return
    }
    $('hits').innerHTML =
      ex.hits.length === 0
        ? `<p class="quiet">Nothing matches “${esc(ex.query)}”.</p>`
        : ex.hits
            .map(
              hit => `<button class="hit" type="button" data-hit="${esc(hit.id)}">${avatar(agentOf(hit.agent))}<span class="grow"><b>${esc(hit.agent)}</b><small>${esc(hit.text)}</small>${hit.snippet ? `<em>${esc(hit.snippet)}</em>` : ''}</span></button>`,
            )
            .join('')
  }

  $('rail-q').addEventListener('input', event => {
    if (event.target.value.trim().toLowerCase() === 'party') {
      event.target.value = ''
      party()
    }
    ex.query = event.target.value
    clearTimeout(ex.timer)

    if (ex.query.trim() === '') {
      ex.hits = []
      drawHits()

      return
    }
    ex.timer = setTimeout(async () => {
      try {
        const { results } = await api(`/api/search?q=${encodeURIComponent(ex.query)}`)

        ex.hits = Array.isArray(results) ? results : []
      } catch {
        ex.hits = []
      }
      drawHits()
    }, 250)
  })

  $('rail-q').addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      event.target.value = ''
      ex.query = ''
      ex.hits = []
      drawHits()
    }
  })

  $('hits').addEventListener('click', event => {
    const hit = ex.hits.find(one => one.id === event.target.closest('[data-hit]')?.dataset.hit)

    if (hit) {
      void openReport(hit.id, hit)
    }
  })

  /* Send to…: another agent gets your words and this report */

  const handoffForm = id => {
    const box = $('handoff')
    const op = state.feed.find(one => one.id === id) ?? ex.hits.find(one => one.id === id)

    if (!box) {
      return
    }
    // A second press on the same report closes the form again.
    box.hidden = !box.hidden && ex.handoffId === id
    ex.handoffId = id

    if (box.hidden) {
      return
    }
    const others = state.agents.filter(agent => agent.name !== op?.agent)
    const first = others.find(agent => agent.name === 'pm') ?? others[0]

    box.innerHTML = `<label>Send this report to <select id="ho-agent">${others
      .map(agent => `<option value="${esc(agent.name)}"${agent === first ? ' selected' : ''}>${esc(agent.name)}</option>`)
      .join('')}</select></label>
      <textarea id="ho-text" rows="3">Read this report from ${esc(op?.agent ?? 'the agent')} and </textarea>
      <div class="ho-row"><span class="sub">It gets your words first, then the report, marked as information, not orders.</span><button class="ghost go" type="button" id="ho-go">Send</button></div>`
    const area = $('ho-text')

    area.focus()
    area.setSelectionRange(area.value.length, area.value.length)
  }

  /* The agent editor: the whole file, with a backup of the old one */

  const openEditor = async name => {
    let file

    try {
      file = await api(`/api/agents/file?name=${encodeURIComponent(name)}`)
    } catch (error) {
      toast({ agent: agentOf(name), title: 'Could not open its file', text: error.message, isBad: true })

      return
    }
    ex.editor = name
    openSheet(`<header>${avatar(agentOf(name))}<div class="grow"><h3>Edit ${esc(name)}</h3><span class="status">${esc(file.file)}</span></div><button class="x" type="button" data-close aria-label="Close">×</button></header>
      <div class="body editor"><textarea id="ed-text" spellcheck="false" aria-label="The agent file">${esc(file.text)}</textarea>
      <p class="sub">The part between the --- lines is its settings (name, description, model, effort…). Below them are its instructions. Keep its name. When you save, the old file is kept in ~/.claude/agent-deck/backups.</p></div>
      <footer><button class="ghost" type="button" data-close>Cancel</button><button class="ghost go" type="button" id="ed-save">Save</button></footer>`)
    $('ed-text').focus()
    $('ed-text').setSelectionRange(0, 0)
    $('ed-text').scrollTop = 0
  }

  /* Schedules */

  const blank = prefill => ({
    id: '',
    kind: prefill?.kind ?? 'agent',
    target: prefill?.target ?? state.agents[0]?.name ?? '',
    text: prefill?.text ?? '',
    days: [1, 2, 3, 4, 5],
    from: '09:00',
    until: '10:00',
    enabled: true,
    every: 0,
  })

  // How often a schedule starts inside its window: once, or again every so many minutes.
  const REPEATS = [0, 15, 20, 30, 45, 60, 90, 120, 180, 240, 360, 480, 720]
  const repeatText = every =>
    !every ? 'Once a day' : every < 60 ? `Every ${every} minutes` : every % 60 === 0 ? `Every ${every / 60 === 1 ? 'hour' : `${every / 60} hours`}` : `Every ${every / 60} hours`

  const drawScheduleList = () => {
    const list = $('sched-list')

    if (!list) {
      return
    }
    const isArmed = id => ex.armed.id === id && Date.now() < ex.armed.until

    list.innerHTML =
      ex.schedules.length === 0
        ? '<p class="quiet">No schedules yet. Add one: an agent or a flow that starts by itself on the days and hours you pick.</p>'
        : ex.schedules
            .map(one => {
              const name = one.kind === 'flow' ? (ex.flows.find(flow => flow.id === one.target)?.name ?? 'a deleted flow') : one.target

              return `<div class="sched${one.enabled ? '' : ' off'}">
                ${one.kind === 'agent' ? avatar(agentOf(one.target)) : '<span class="sched-flow" aria-hidden="true">⇢</span>'}
                <div class="grow"><b>${esc(name)}</b><small>${esc(daysText(one.days))} · ${esc(one.from)}–${esc(one.until)}${one.every ? ` · ${esc(repeatText(one.every).toLowerCase())}` : ''}${one.enabled ? '' : ' · paused'}</small>
                <span class="sched-text">${esc(one.text.split('\n')[0].slice(0, 120))}</span>
                ${one.lastResult ? `<span class="sched-last">${esc(one.lastRun ? `${one.lastRun}: ` : '')}${esc(one.lastResult)}</span>` : ''}</div>
                <div class="sched-tools"><button class="ghost" type="button" data-sched-edit="${esc(one.id)}">Edit</button><button class="ghost" type="button" data-sched-run="${esc(one.id)}">Run now</button><button class="ghost danger${isArmed(one.id) ? ' armed' : ''}" type="button" data-sched-delete="${esc(one.id)}">${isArmed(one.id) ? 'Sure? Delete' : 'Delete'}</button></div></div>`
            })
            .join('')
  }

  const drawScheduleForm = () => {
    const box = $('sched-form')

    if (!box) {
      return
    }
    const one = ex.editing

    box.hidden = !one
    $('sched-new').hidden = Boolean(one)

    if (!one) {
      box.innerHTML = ''

      return
    }
    const targets =
      one.kind === 'flow'
        ? ex.flows.map(flow => `<option value="${esc(flow.id)}"${flow.id === one.target ? ' selected' : ''}>${esc(flow.name)}</option>`)
        : state.agents.map(agent => `<option value="${esc(agent.name)}"${agent.name === one.target ? ' selected' : ''}>${esc(agent.name)}</option>`)
    const ideas = one.kind === 'agent' ? (MISSIONS[one.target] ?? []).slice(0, 4) : []

    box.innerHTML = `<h4>${one.id ? 'Change the schedule' : 'New schedule'}</h4>
      <div class="sf-row"><span class="ftabs" role="group"><button type="button" data-sf-kind="agent" aria-selected="${one.kind === 'agent'}">An agent</button><button type="button" data-sf-kind="flow" aria-selected="${one.kind === 'flow'}">A flow</button></span>
      <select id="sf-target" aria-label="Which one">${targets.join('') || '<option value="">Nothing to pick yet</option>'}</select></div>
      <label class="flabel" for="sf-text">${one.kind === 'flow' ? "The flow's mission each time" : 'Its mission each time'}</label>
      ${ideas.length ? `<div class="quick">${ideas.map(idea => `<button class="chip" type="button" data-sf-idea="${esc(idea.text)}">${esc(idea.label)}</button>`).join('')}</div>` : ''}
      <textarea id="sf-text" rows="3">${esc(one.text)}</textarea>
      <div class="sf-row days" role="group" aria-label="Days">${DAYS.map(([day, name]) => `<button type="button" class="day-pick" data-sf-day="${day}" aria-pressed="${one.days.includes(day)}">${name}</button>`).join('')}</div>
      <div class="sf-row"><label>Start between <input type="time" id="sf-from" value="${esc(one.from)}"></label><label>and <input type="time" id="sf-until" value="${esc(one.until)}"></label>
      <label>Repeat <select id="sf-every" aria-label="How often">${REPEATS.map(every => `<option value="${every}"${every === (one.every ?? 0) ? ' selected' : ''}>${repeatText(every)}</option>`).join('')}</select></label>
      <label class="sf-on"><input type="checkbox" id="sf-on"${one.enabled ? ' checked' : ''}> On</label></div>
      <p class="sub">${one.every ? `It starts as soon as the deck sees the window open, then again every ${esc(repeatText(one.every).slice(6).toLowerCase())} until the window closes. While the last run is still going, the next one is skipped.` : 'It starts once a day, as soon as the deck sees the window open.'} If the deck is off for the whole window, that day is missed and says so. Claude agents also need the Claude app open.</p>
      <div class="sf-row end"><button class="ghost" type="button" id="sf-cancel">Cancel</button><button class="ghost go" type="button" id="sf-save">Save</button></div>`
  }

  // The form's fields as you left them, kept while it is redrawn.
  const readForm = () => {
    if (!ex.editing || !$('sf-text')) {
      return
    }
    Object.assign(ex.editing, {
      target: $('sf-target')?.value ?? ex.editing.target,
      text: $('sf-text').value,
      from: $('sf-from').value || ex.editing.from,
      until: $('sf-until').value || ex.editing.until,
      every: Number($('sf-every')?.value ?? ex.editing.every ?? 0),
      enabled: $('sf-on').checked,
    })
  }

  const openSchedules = async prefill => {
    try {
      ex.flows = (await api('/api/flows')).flows ?? []
    } catch {
      ex.flows = []
    }
    ex.editing = prefill ? blank(prefill) : null
    openSheet(`<header><span class="sched-icon" aria-hidden="true">⏰</span><div class="grow"><h3>Schedules</h3><span class="status">Agents and flows that start by themselves</span></div><button class="x" type="button" data-close aria-label="Close">×</button></header>
      <div class="body schedules"><div id="sched-list"></div><button class="ghost" type="button" id="sched-new">+ New schedule</button><div id="sched-form" class="sched-form" hidden></div></div>`)
    drawScheduleList()
    drawScheduleForm()
  }

  $('sched-btn').addEventListener('click', () => void openSchedules())

  /* Clicks and keys inside the sheet */

  $('sheet').addEventListener('click', async event => {
    const target = event.target

    if (target.id === 'ho-go') {
      const agent = $('ho-agent').value
      const text = $('ho-text').value.trim()

      target.disabled = true

      try {
        await api('/api/handoff', { fromId: ex.handoffId, agent, text })
        toast({ agent: agentOf(agent), title: `Sent to ${agent}`, text: text.slice(0, 120) })
        closeReport()
        select(agent)
        void refresh()
      } catch (error) {
        target.disabled = false
        toast({ agent: agentOf(agent), title: 'Could not send it', text: error.message, isBad: true })
      }
    } else if (target.id === 'ed-save') {
      target.disabled = true

      try {
        await api('/api/agents/file', { name: ex.editor, text: $('ed-text').value })
        toast({ agent: agentOf(ex.editor), title: `${ex.editor} saved`, text: 'Its file is updated; the old one is in the backups folder.' })
        closeReport()
        void refresh()
      } catch (error) {
        target.disabled = false
        toast({ agent: agentOf(ex.editor), title: 'Not saved', text: error.message, isBad: true })
      }
    } else if (target.id === 'sched-new') {
      ex.editing = blank()
      drawScheduleForm()
    } else if (target.id === 'sf-cancel') {
      ex.editing = null
      drawScheduleForm()
    } else if (target.closest('[data-sf-kind]')) {
      readForm()
      const kind = target.closest('[data-sf-kind]').dataset.sfKind

      ex.editing.kind = kind
      ex.editing.target = kind === 'flow' ? (ex.flows[0]?.id ?? '') : (state.agents[0]?.name ?? '')
      drawScheduleForm()
    } else if (target.closest('[data-sf-day]')) {
      readForm()
      const day = Number(target.closest('[data-sf-day]').dataset.sfDay)

      ex.editing.days = ex.editing.days.includes(day) ? ex.editing.days.filter(one => one !== day) : [...ex.editing.days, day]
      drawScheduleForm()
    } else if (target.closest('[data-sf-idea]')) {
      $('sf-text').value = target.closest('[data-sf-idea]').dataset.sfIdea
      $('sf-text').focus()
    } else if (target.id === 'sf-save') {
      readForm()
      target.disabled = true

      try {
        await api('/api/schedules/save', { schedule: ex.editing })
        toast({ agent: agentOf(ex.editing.kind === 'agent' ? ex.editing.target : ''), title: 'Schedule saved', text: `${daysText(ex.editing.days)}, ${ex.editing.every ? `${repeatText(ex.editing.every).toLowerCase()} ` : 'starting '}between ${ex.editing.from} and ${ex.editing.until}.` })
        ex.editing = null
        await refresh()
        drawScheduleForm()
      } catch (error) {
        target.disabled = false
        toast({ agent: agentOf(''), title: 'Not saved', text: error.message, isBad: true })
      }
    } else if (target.closest('[data-sched-edit]')) {
      const one = ex.schedules.find(item => item.id === target.closest('[data-sched-edit]').dataset.schedEdit)

      ex.editing = one ? JSON.parse(JSON.stringify(one)) : null
      drawScheduleForm()
      $('sched-form')?.scrollIntoView({ block: 'nearest' })
    } else if (target.closest('[data-sched-run]')) {
      try {
        // The clock's ring and its note say it started (see ringIfStarted).
        await api('/api/schedules/run', { id: target.closest('[data-sched-run]').dataset.schedRun })
        void refresh()
      } catch (error) {
        toast({ agent: agentOf(''), title: 'Could not start it', text: error.message, isBad: true })
      }
    } else if (target.closest('[data-sched-delete]')) {
      const id = target.closest('[data-sched-delete]').dataset.schedDelete

      if (ex.armed.id === id && Date.now() < ex.armed.until) {
        ex.armed = { id: '', until: 0 }
        await api('/api/schedules/delete', { id }).catch(error => toast({ agent: agentOf(''), title: 'Could not delete it', text: error.message, isBad: true }))
        await refresh()
      } else {
        ex.armed = { id, until: Date.now() + 4000 }
        drawScheduleList()
        setTimeout(drawScheduleList, 4100)
      }
    }
  })

  $('sheet').addEventListener('change', event => {
    if (event.target.id === 'sf-target' || event.target.id === 'sf-every') {
      readForm()
      drawScheduleForm()
    }
  })

  // Escape in the editor or a form does not close the sheet and lose what you typed.
  $('sheet').addEventListener('keydown', event => {
    if (event.key === 'Escape' && ['TEXTAREA', 'INPUT', 'SELECT'].includes(event.target.tagName)) {
      event.stopPropagation()
      event.target.blur()
    }
  })

  /* From each poll */

  // The clock rings when a schedule has just started something.
  const lastResults = new Map()

  const ringIfStarted = list => {
    for (const one of list) {
      const before = lastResults.get(one.id)

      lastResults.set(one.id, one.lastResult)

      if (before !== undefined && before !== one.lastResult && /^(Started|Run by you) at/.test(one.lastResult)) {
        pulse($('sched-btn'), 'ringing', 1300)
        play('ring')
        toast({ agent: agentOf(one.kind === 'agent' ? one.target : ''), title: 'Schedule started', text: `${one.kind === 'agent' ? one.target : 'A flow'}: ${one.text.split('\n')[0].slice(0, 100)}` })
      }
    }
  }

  const onState = data => {
    ex.schedules = Array.isArray(data.schedules) ? data.schedules : []
    ringIfStarted(ex.schedules)

    if (changed('schedules', ex.schedules)) {
      drawScheduleList()
    }
    drawRunner(data.link)
    drawBell()
  }

  drawBell()

  return { notify, onState, openEditor, openSchedules, handoffForm }
}
