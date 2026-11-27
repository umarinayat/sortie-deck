// The feedback loop: rate a report, teach an agent one thing to do differently, and see what it
// keeps in its notes. The server writes your ratings and lessons into the agent's own notes folder
// (deck-feedback.md), which the agent reads at the start of every run.
import { play, pulse } from '/fun.js'

const REACH = {
  notes: name => `Saved to ${name}'s notes. It reads them at the start of every run.`,
  brief: name => `Saved. ${name} keeps no notes of its own, so the deck adds your lessons to each mission it sends.`,
  prompt: name => `Saved. ${name} gets your lessons with every question.`,
}

const IDEAS = ['Keep it shorter: five lines at most.', 'Check the ticket before you say it is done.', 'Leave out work assigned to other people.']

export const initLearn = ctx => {
  const { $, api, esc, avatar, agentOf, toast, state, timeOf, verdictOf, closeReport, refresh, select } = ctx
  const ln = { teachId: '', notesFor: '', notes: null, open: new Set(), files: new Map(), armed: { id: '', until: 0 } }

  const openSheet = html => {
    $('sheet').innerHTML = html
    $('sheet').classList.add('open')
    $('sheet').setAttribute('aria-hidden', 'false')
    $('scrim').classList.add('open')
  }

  const canRate = op => !['killed', 'cancelled', 'stopped', 'unconfirmed'].includes(op.status) && (op.report !== '' || op.status === 'failed')

  const thumbs = (id, rating, isBig = false) =>
    `<span class="rate${isBig ? ' big' : ''}" data-rate-for="${esc(id)}"><button class="thumb${rating === 'up' ? ' on' : ''}" type="button" data-rate="up" aria-pressed="${rating === 'up'}" title="A good report">👍${isBig ? ' Good' : ''}</button><button class="thumb down${rating === 'down' ? ' on' : ''}" type="button" data-rate="down" aria-pressed="${rating === 'down'}" title="Not good: teach it what to do differently">👎${isBig ? ' Not good' : ''}</button></span>`

  // Under a finished report: 👍, 👎 and Teach…
  const feedbackRow = op => (canRate(op) ? `<span class="learn">${thumbs(op.id, op.rating ?? '')}<button class="ghost teach" type="button" data-teach="${esc(op.id)}">Teach…</button></span>` : '')

  const reachLine = (name, reach) => {
    const agent = agentOf(name)

    if (reach === 'notes' || (!reach && agent.notes === 'user')) {
      return `${esc(name)} reads your lessons at the start of every run, wherever it is started.`
    }

    return agent.source === 'outside' ? `${esc(name)} gets your lessons with every question.` : `${esc(name)} keeps no notes of its own, so the deck adds your lessons to each mission it sends from here.`
  }

  /* Teach: one lesson about one report */

  const openTeach = id => {
    const op = state.feed.find(one => one.id === id)

    if (!op) {
      return
    }
    const agent = agentOf(op.agent)
    const verdict = verdictOf(op)

    ln.teachId = id
    openSheet(`<header>${avatar(agent)}<div class="grow"><h3>Teach ${esc(op.agent)}</h3><span class="status">About “${esc(op.text.split('\n')[0].slice(0, 90))}” · ${esc(timeOf(op.endedAt || op.startedAt))} · ${esc(verdict.word)}</span></div><button class="x" type="button" data-close aria-label="Close">×</button></header>
      <div class="body teach-body">
        <p class="sub">How was this report?</p>
        ${thumbs(op.id, op.rating ?? '', true)}
        <label for="tc-text">One thing to do differently next time</label>
        <textarea id="tc-text" rows="4" maxlength="600" placeholder="${esc(IDEAS[Math.floor(Math.random() * IDEAS.length)])}"></textarea>
        <div class="tc-ideas">${IDEAS.map(idea => `<button class="chip" type="button" data-tc-idea="${esc(idea)}">${esc(idea)}</button>`).join('')}</div>
        <p class="sub">${reachLine(op.agent)} Write it as a rule, not as a fix for this one report.</p>
      </div>
      <footer><button class="ghost" type="button" data-notes-agent="${esc(op.agent)}">All its notes</button><button class="ghost go" type="button" id="tc-save">Save lesson</button></footer>`)
    $('tc-text').focus()
  }

  /* Notes: what an agent has learned, from you and by itself */

  const isArmed = id => ln.armed.id === id && Date.now() < ln.armed.until

  const drawNotes = () => {
    const notes = ln.notes
    const name = ln.notesFor

    if (!notes || !$('nt-body')) {
      return
    }
    const record = notes.record
    const rated = record.up + record.down
    const recent = record.recent
      .map(
        one =>
          `<li><span class="thumb-mark">${one.rating === 'up' ? '👍' : '👎'}</span><span class="grow">${esc(one.about || 'A mission')}</span><small>${esc(new Date(one.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))}</small></li>`,
      )
      .join('')
    const lessons = notes.lessons
      .map(
        one =>
          `<li><span class="grow">${esc(one.text)}${one.about ? `<small>About “${esc(one.about)}” · ${esc(new Date(one.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))}</small>` : `<small>${esc(new Date(one.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))}</small>`}</span><button class="ghost danger${isArmed(one.id) ? ' armed' : ''}" type="button" data-forget="${esc(one.id)}">${isArmed(one.id) ? 'Sure? Remove' : 'Remove'}</button></li>`,
      )
      .join('')
    const files = notes.files
      .map(one => {
        const isOpen = ln.open.has(one.file)
        const body = ln.files.get(one.file)

        return `<li class="nfile${isOpen ? ' open' : ''}"><button class="nfile-head" type="button" data-note-file="${esc(one.file)}" aria-expanded="${isOpen}"><span class="grow"><b>${esc(one.file.replace(/\.md$/, ''))}</b><small>${esc(one.about || 'No description.')}</small></span><small>${esc(new Date(one.modified).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))}</small></button>${
          isOpen ? `<pre class="nfile-text">${esc(body ?? 'Loading…')}</pre>` : ''
        }</li>`
      })
      .join('')
    const own =
      notes.reach === 'notes'
        ? `<h4>Notes it keeps for itself <small>${esc(notes.folder)}</small></h4>${
            files ? `<ul class="nfiles">${files}</ul>` : '<p class="sub">None yet. It adds notes when it learns something worth keeping.</p>'
          }<div class="nt-tidy"><button class="ghost" type="button" id="nt-tidy">Tidy its notes now</button><label class="nt-weekly"><input type="checkbox" id="nt-weekly"${notes.weekly ? ' checked' : ''} /> Tidy every Friday${notes.weekly ? ` (${esc(notes.weekly.from)})` : ''}</label></div>`
        : notes.canGiveNotes
          ? `<h4>Notes it keeps for itself</h4><p class="sub">${esc(name)} keeps no notes between runs, so it only learns from your lessons. Give it a notes folder and it can also write down what it learns by itself.</p><button class="ghost" type="button" id="nt-give">Give it a notes folder</button>`
          : `<h4>Notes it keeps for itself</h4><p class="sub">${notes.reach === 'prompt' ? `${esc(name)} runs on another model and can't keep notes. It gets your lessons with every question.` : `${esc(name)} is a project agent. To let it keep notes, add “memory: project” to its file in the project.`}</p>`

    $('nt-body').innerHTML = `<div class="nt-record"><div><b>${record.up}</b><span>👍 good</span></div><div><b>${record.down}</b><span>👎 not good</span></div><div><b>${notes.lessons.length}</b><span>${notes.lessons.length === 1 ? 'lesson' : 'lessons'}</span></div></div>
      ${rated ? `<h4>Recent ratings</h4><ul class="nt-list">${recent}</ul>` : ''}
      <h4>Lessons you taught</h4>
      ${lessons ? `<ul class="nt-list lessons">${lessons}</ul>` : `<p class="sub">None yet. Press Teach… under a report, or add one here.</p>`}
      <div class="nt-add"><textarea id="nt-text" rows="2" maxlength="600" placeholder="A rule for every run, e.g. “Write in plain, short sentences.”"></textarea><button class="ghost go" type="button" id="nt-save">Add lesson</button></div>
      <p class="sub">${reachLine(name, notes.reach)}</p>
      ${own}`
  }

  const loadNotes = async () => {
    const name = ln.notesFor

    try {
      const notes = await api(`/api/notes?agent=${encodeURIComponent(name)}`)

      if (ln.notesFor === name) {
        ln.notes = notes
        drawNotes()
      }
    } catch (error) {
      if ($('nt-body')) {
        $('nt-body').innerHTML = `<p class="sub">Could not read its notes: ${esc(error.message)}</p>`
      }
    }
  }

  const openNotes = name => {
    ln.notesFor = name
    ln.notes = null
    ln.open.clear()
    ln.files.clear()
    openSheet(`<header>${avatar(agentOf(name))}<div class="grow"><h3>${esc(name)}'s notes</h3><span class="status">What it has learned: from you, and by itself</span></div><button class="x" type="button" data-close aria-label="Close">×</button></header>
      <div class="body notes-body" id="nt-body"><p class="sub">Reading its notes…</p></div>`)
    void loadNotes()
  }

  /* Clicks */

  const rateIt = async (holder, value) => {
    const id = holder.dataset.rateFor
    const op = state.feed.find(one => one.id === id)
    const rating = op?.rating === value ? '' : value

    // Every set of thumbs for this report shows the new choice at once.
    for (const node of document.querySelectorAll(`[data-rate-for="${CSS.escape(id)}"] [data-rate]`)) {
      node.classList.toggle('on', node.dataset.rate === rating)
      node.setAttribute('aria-pressed', String(node.dataset.rate === rating))
    }

    if (op) {
      op.rating = rating
    }

    try {
      await api('/api/feedback/rate', { id, rating })

      if (rating === 'up') {
        pulse(holder.querySelector('[data-rate="up"]'), 'popped', 500)
        play('boop')
      }

      // Not good: ask what it should do differently, unless that form is already open.
      if (rating === 'down' && !$('tc-text')) {
        openTeach(id)
        $('tc-text').placeholder = 'What went wrong? One thing to do differently next time.'
      }
      void refresh()
    } catch (error) {
      toast({ agent: agentOf(op?.agent ?? ''), title: 'Rating not saved', text: error.message, isBad: true })
      void refresh()
    }
  }

  document.addEventListener('click', async event => {
    const target = event.target
    const rate = target.closest('[data-rate]')

    if (rate) {
      void rateIt(rate.closest('[data-rate-for]'), rate.dataset.rate)

      return
    }

    if (target.closest('[data-teach]')) {
      openTeach(target.closest('[data-teach]').dataset.teach)

      return
    }

    if (target.closest('[data-notes-agent]')) {
      $('profile').hidden = true
      openNotes(target.closest('[data-notes-agent]').dataset.notesAgent)

      return
    }

    if (target.closest('[data-tc-idea]') && $('tc-text')) {
      $('tc-text').value = target.closest('[data-tc-idea]').dataset.tcIdea
      $('tc-text').focus()
    } else if (target.id === 'tc-save') {
      const op = state.feed.find(one => one.id === ln.teachId)
      const words = $('tc-text').value.trim()

      if (!op) {
        return
      }

      if (!words) {
        $('tc-text').focus()
        pulse($('tc-text'), 'nudge', 500)

        return
      }
      target.disabled = true

      try {
        const answer = await api('/api/feedback/teach', { agent: op.agent, text: words, fromId: op.id })

        toast({ agent: agentOf(op.agent), title: `${op.agent} learned something`, text: (REACH[answer.reach] ?? REACH.brief)(op.agent) })
        play('catch')
        closeReport()
        void refresh()
      } catch (error) {
        target.disabled = false
        toast({ agent: agentOf(op.agent), title: 'Lesson not saved', text: error.message, isBad: true })
      }
    } else if (target.id === 'nt-save') {
      const words = $('nt-text').value.trim()

      if (!words) {
        $('nt-text').focus()

        return
      }
      target.disabled = true

      try {
        await api('/api/feedback/teach', { agent: ln.notesFor, text: words })
        play('catch')
        await loadNotes()
        void refresh()
      } catch (error) {
        target.disabled = false
        toast({ agent: agentOf(ln.notesFor), title: 'Lesson not saved', text: error.message, isBad: true })
      }
    } else if (target.closest('[data-forget]')) {
      const id = target.closest('[data-forget]').dataset.forget

      if (isArmed(id)) {
        ln.armed = { id: '', until: 0 }

        try {
          await api('/api/feedback/forget', { id })
        } catch (error) {
          toast({ agent: agentOf(ln.notesFor), title: 'Could not remove it', text: error.message, isBad: true })
        }
        await loadNotes()
        void refresh()
      } else {
        ln.armed = { id, until: Date.now() + 4000 }
        drawNotes()
        setTimeout(drawNotes, 4100)
      }
    } else if (target.closest('[data-note-file]')) {
      const file = target.closest('[data-note-file]').dataset.noteFile

      if (ln.open.has(file)) {
        ln.open.delete(file)
        drawNotes()

        return
      }
      ln.open.add(file)
      drawNotes()

      if (!ln.files.has(file)) {
        try {
          const answer = await api(`/api/notes/file?agent=${encodeURIComponent(ln.notesFor)}&file=${encodeURIComponent(file)}`)

          ln.files.set(file, answer.text)
        } catch (error) {
          ln.files.set(file, `Could not read it: ${error.message}`)
        }
        drawNotes()
      }
    } else if (target.id === 'nt-tidy') {
      const name = ln.notesFor

      target.disabled = true

      try {
        await api('/api/notes/tidy', { agent: name })
        toast({ agent: agentOf(name), title: `${name} is tidying its notes`, text: 'It merges, fixes and deletes old notes, then reports what it changed.' })
        closeReport()
        select(name)
        void refresh()
      } catch (error) {
        target.disabled = false
        toast({ agent: agentOf(name), title: 'Could not start it', text: error.message, isBad: true })
      }
    } else if (target.id === 'nt-give') {
      const name = ln.notesFor

      target.disabled = true

      try {
        const answer = await api('/api/notes/give', { agent: name })

        toast({ agent: agentOf(name), title: `${name} keeps notes now`, text: `In ${answer.folder}. A Claude session that was already open may need a restart to notice.` })
        await refresh()
        await loadNotes()
      } catch (error) {
        target.disabled = false
        toast({ agent: agentOf(name), title: 'Not changed', text: error.message, isBad: true })
      }
    }
  })

  document.addEventListener('change', async event => {
    if (event.target.id !== 'nt-weekly') {
      return
    }
    const name = ln.notesFor
    const isOn = event.target.checked

    try {
      await api('/api/notes/weekly', { agent: name, on: isOn })
      toast({ agent: agentOf(name), title: isOn ? 'Weekly tidy-up on' : 'Weekly tidy-up off', text: isOn ? `${name} tidies its notes every Friday afternoon. It shows in Schedules.` : 'Its Friday schedule is gone.' })
      await loadNotes()
      void refresh()
    } catch (error) {
      event.target.checked = !isOn
      toast({ agent: agentOf(name), title: 'Not changed', text: error.message, isBad: true })
    }
  })

  // Ctrl+Enter in a lesson box saves it. (Escape there only leaves the box: see extras.js.)
  $('sheet').addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && ['tc-text', 'nt-text'].includes(event.target.id)) {
      $(event.target.id === 'tc-text' ? 'tc-save' : 'nt-save')?.click()
    }
  })

  return { feedbackRow, openTeach, openNotes }
}
