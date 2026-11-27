// The feedback loop: ratings and lessons go into an agent's own notes folder (deck-feedback.md and
// a line at the top of its MEMORY.md); an agent without notes gets the lessons in each mission; one
// on another model gets them in its instructions. Also the Notes view, the tidy-up and "give it notes".
import fs from 'node:fs'
import path from 'node:path'

import { AGENTS, MEMORY, briefs, caller, check, done, sleep, startPanel, waitFor } from './lib.mjs'

const call = caller()
const state = async () => (await call('GET', '/api/state')).body
const itemOf = async id => (await state()).feed.find(one => one.id === id)
const untilDone = (id, what) =>
  waitFor(async () => {
    const one = await itemOf(id)

    return one && !['queued', 'dispatched', 'pending', 'running', 'waiting'].includes(one.status) ? one : undefined
  }, what, 60)
const panel = startPanel({ session: 'sim-learn' })

// Panels from earlier suites must be gone, so this one runs the missions.
await waitFor(async () => {
  const list = (await state()).link.list

  return list.length === 1 && list[0].id === 'sim-learn'
}, "only this suite's panel linked", 20)

// pm already keeps a note of its own, and its index has Windows line ends: both must survive.
const folder = path.join(MEMORY, 'pm')
const index = path.join(folder, 'MEMORY.md')
const OLD_LINE = '- [Old note](old-note.md) — something it learned.'

fs.mkdirSync(folder, { recursive: true })
fs.writeFileSync(index, `${OLD_LINE}\r\n`)
fs.writeFileSync(path.join(folder, 'old-note.md'), '---\nname: old-note\ndescription: Something it learned.\n---\n\nBody of the old note.\n')

// A. Rate and teach a finished pm report.
const id = (await call('POST', '/api/missions', { agent: 'pm', text: 'Draft tickets from the chat' })).body.id

check((await call('POST', '/api/feedback/rate', { id, rating: 'up' })).status === 409, 'a mission still at work cannot be rated')
await untilDone(id, 'the pm report')
const down = await call('POST', '/api/feedback/rate', { id, rating: 'down' })

check(down.status === 200 && down.body.reach === 'notes', 'a finished report can be rated, and pm keeps notes', JSON.stringify(down.body))
check((await itemOf(id)).rating === 'down', 'the page sees the rating')
const taught = await call('POST', '/api/feedback/teach', { agent: 'pm', text: 'Keep each ticket title under 80 characters.', fromId: id })

check(taught.status === 201 && taught.body.reach === 'notes', 'a lesson is saved', JSON.stringify(taught.body))
const notesFile = fs.readFileSync(path.join(folder, 'deck-feedback.md'), 'utf8')

check(notesFile.includes('Keep each ticket title under 80 characters.') && notesFile.includes('(about "Draft tickets from the chat")'), 'the lesson is in deck-feedback.md, with what it was about')
check(notesFile.includes('1 report rated: 0 good, 1 not good') && notesFile.includes('· not good · "Draft tickets from the chat"'), 'so is the rating')
const indexText = fs.readFileSync(index, 'utf8')

check(indexText.split(/\r?\n/)[0].includes('](deck-feedback.md)'), 'MEMORY.md points to it on its first line')
check(indexText.includes(OLD_LINE) && indexText.includes('\r\n') && !/[^\r]\n/.test(indexText), "pm's own line and its Windows line ends are kept")
check((await state()).agents.find(one => one.name === 'pm').taught === 1, 'the roster counts its lessons')

// B. The Notes view and reading a note.
const notes = (await call('GET', '/api/notes?agent=pm')).body

check(notes.reach === 'notes' && notes.lessons.length === 1 && notes.record.down === 1 && notes.record.up === 0, 'the Notes view has its lessons and record')
check(notes.files.length === 1 && notes.files[0].file === 'old-note.md' && notes.files[0].about === 'something it learned.', 'and its own notes, described from its index', JSON.stringify(notes.files))
check((await call('GET', '/api/notes/file?agent=pm&file=old-note.md')).body.text.includes('Body of the old note.'), 'a note can be read')
check((await call('GET', `/api/notes/file?agent=pm&file=${encodeURIComponent('../pm.md')}`)).status === 404, 'nothing outside its folder can be read')
check((await call('GET', '/api/notes/file?agent=docs-writer&file=MEMORY.md')).status === 404, 'nor the notes of an agent without a folder')

// C. pm drops the line from its index: its next mission puts it back, and the mission text is unchanged.
fs.writeFileSync(index, `${OLD_LINE}\r\n`)
await call('POST', '/api/missions', { agent: 'pm', text: 'Second pm run' })
const secondBrief = await waitFor(() => briefs().find(one => one.text.startsWith('Second pm run')), 'the second pm brief')

check(fs.readFileSync(index, 'utf8').includes('](deck-feedback.md)'), 'the line is back in MEMORY.md before the mission starts')
check(secondBrief.text === 'Second pm run', 'pm reads its notes, so its mission text is left alone')

// D. An agent without notes: the lessons ride along with each mission from the deck.
check((await call('POST', '/api/feedback/teach', { agent: 'docs-writer', text: 'Use short sentences.' })).body.reach === 'brief', 'docs-writer keeps no notes')
const docsId = (await call('POST', '/api/missions', { agent: 'docs-writer', text: 'Update the README' })).body.id
const docsBrief = await waitFor(() => briefs().find(one => one.text.startsWith('Update the README')), 'the docs-writer brief')

check(docsBrief.text.includes('\n---\nLessons from the user') && docsBrief.text.includes('- Use short sentences.'), 'its mission carries the lessons')
check((await itemOf(docsId)).text === 'Update the README', 'the page still shows only your words')
check(!fs.existsSync(path.join(MEMORY, 'docs-writer')), 'and no notes folder is made for it')

// E. An agent on another model gets the lessons in its instructions.
check((await call('POST', '/api/feedback/teach', { agent: 'local-llama', text: 'Answer in one line.' })).body.reach === 'prompt', 'local-llama gets lessons with each question')
const llamaId = (await call('POST', '/api/missions', { agent: 'local-llama', text: 'Quick question' })).body.id
const llama = await untilDone(llamaId, 'the local-llama answer')

check((await call('GET', `/api/report?id=${llamaId}`)).body.text.includes('I was given lessons.'), 'its instructions held the lessons', llama.status)

// F. Wrong input.
check((await call('POST', '/api/feedback/teach', { agent: 'pm', text: '   ' })).status === 400, 'an empty lesson is refused')
check((await call('POST', '/api/feedback/teach', { agent: 'pm', text: 'x'.repeat(601) })).status === 400, 'a lesson over 600 characters is refused')
check((await call('POST', '/api/feedback/teach', { agent: 'nobody', text: 'Hello' })).status === 400, 'a lesson for an unknown agent is refused')
check((await call('POST', '/api/feedback/rate', { id, rating: 'great' })).status === 400, 'only up, down or nothing')
check((await call('POST', '/api/feedback/rate', { id: 'no-such-id', rating: 'up' })).status === 404, 'an unknown report cannot be rated')

// G. Removing: the lesson first, then the rating; with nothing left the file and its line go, the rest stays.
check((await call('POST', '/api/feedback/forget', { id: taught.body.lesson.id })).status === 200, 'a lesson can be removed')
check(!fs.readFileSync(path.join(folder, 'deck-feedback.md'), 'utf8').includes('80 characters'), 'and it leaves deck-feedback.md')
await call('POST', '/api/feedback/rate', { id, rating: '' })
check(!fs.existsSync(path.join(folder, 'deck-feedback.md')), 'with no feedback left, deck-feedback.md is gone')
const cleaned = fs.readFileSync(index, 'utf8')

check(!cleaned.includes('deck-feedback') && cleaned.includes(OLD_LINE), "so is its line, and pm's own note stays")
check((await call('POST', '/api/feedback/rate', { id, rating: 'up' })).status === 200 && fs.readFileSync(path.join(folder, 'deck-feedback.md'), 'utf8').includes('1 good'), 'a thumbs-up is written too')

// H. Tidy-up: now, and every Friday, ten minutes apart.
const tidy = await call('POST', '/api/notes/tidy', { agent: 'pm' })
const tidyBrief = await waitFor(() => briefs().find(one => one.agent === 'pm' && one.text.startsWith('Weekly tidy-up of your notes')), 'the tidy brief')

check(tidy.status === 201 && tidyBrief.title === 'Tidy your notes', 'pm can be asked to tidy its notes now')
check((await call('POST', '/api/notes/tidy', { agent: 'docs-writer' })).status === 400, 'an agent without notes cannot')
const weeklyPm = await call('POST', '/api/notes/weekly', { agent: 'pm', on: true })
const weeklyDev = await call('POST', '/api/notes/weekly', { agent: 'dev', on: true })

check(weeklyPm.body.weekly?.id === 'tidy-pm' && weeklyPm.body.weekly.days.join() === '5' && weeklyPm.body.weekly.from === '15:00', 'pm tidies every Friday from 15:00', JSON.stringify(weeklyPm.body))
check(weeklyDev.body.weekly?.from === '15:10', 'dev ten minutes later', weeklyDev.body.weekly?.from)
check((await call('GET', '/api/notes?agent=pm')).body.weekly?.id === 'tidy-pm', 'the Notes view shows the weekly tidy-up')
await call('POST', '/api/notes/weekly', { agent: 'pm', on: false })
const left = (await state()).schedules.map(one => one.id)

check(!left.includes('tidy-pm') && left.includes('tidy-dev'), 'and it can be turned off', left.join())

// I. Give an agent of yours a notes folder: one line in its file, line ends kept.
const crlf = path.join(AGENTS, 'crlf-agent.md')

check((await call('GET', '/api/notes?agent=crlf-agent')).body.canGiveNotes === true, 'crlf-agent has no notes yet and can get them')
check((await call('POST', '/api/notes/give', { agent: 'docs-writer' })).status === 404, 'an agent whose file is not yours cannot be changed')
const given = await call('POST', '/api/notes/give', { agent: 'crlf-agent' })
const crlfText = fs.readFileSync(crlf, 'utf8')

check(given.status === 200 && /\r\nmemory: user\r\n/.test(crlfText) && !/[^\r]\n/.test(crlfText), 'its file gets "memory: user", Windows line ends kept')
check((await call('GET', '/api/notes?agent=crlf-agent')).body.reach === 'notes', 'and the deck now writes its feedback to its notes')

panel.kill()
done()
