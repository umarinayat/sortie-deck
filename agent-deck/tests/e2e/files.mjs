// Attachments: upload images and documents, attach them to a mission, and the agent gets their paths
// with its brief. An agent on another model gets text files pasted in and nothing else. A report can
// name a picture on this PC, and the deck shows it, but only a picture that report names.
import fs from 'node:fs'
import path from 'node:path'

import { HOME, bridgeOf, briefs, caller, check, done, startPanel, waitFor } from './lib.mjs'

const call = caller()
const { url, token } = bridgeOf(HOME)
const state = async () => (await call('GET', '/api/state')).body
const itemOf = async id => (await state()).feed.find(one => one.id === id)
const untilDone = (id, what) =>
  waitFor(async () => {
    const one = await itemOf(id)

    return one && !['queued', 'dispatched', 'pending', 'running', 'waiting'].includes(one.status) ? one : undefined
  }, what, 60)

// One raw upload, as the page sends it.
const upload = async (name, bytes, headers = {}) => {
  const response = await fetch(`${url}/api/uploads`, {
    method: 'POST',
    headers: { 'x-deck-token': token, 'x-file-name': encodeURIComponent(name), 'content-type': 'application/octet-stream', ...headers },
    body: bytes,
  })

  return { status: response.status, body: await response.json() }
}
const fetchFile = route => fetch(`${url}${route}`, { headers: { 'x-deck-token': token } })

// A real 1x1 PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64')
const panel = startPanel({ session: 'sim-files' })

await waitFor(async () => {
  const list = (await state()).link.list

  return list.length === 1 && list[0].id === 'sim-files'
}, "only this suite's panel linked", 20)

// A. Uploads that are allowed.
const png = await upload('screen shot.png', PNG)
const pdf = await upload('ticket.pdf', Buffer.from('%PDF-1.4\n%test file\n'))
const txt = await upload('notes.txt', Buffer.from('Line one.\nTEXTMARKER-42 is in this file.\n'))
const docx = await upload('spec.docx', Buffer.from('PK fake word file'))

check(png.status === 201 && png.body.kind === 'image' && png.body.name === 'screen shot.png', 'an image uploads', JSON.stringify(png.body))
check(pdf.body.kind === 'pdf' && txt.body.kind === 'text' && docx.body.kind === 'doc', 'so do a PDF, a text file and a Word file')
const sneaky = await upload('..\\..\\evil.txt', Buffer.from('x'))

check(sneaky.status === 201 && sneaky.body.name === 'evil.txt', 'a name with folders in it keeps only the file name', sneaky.body.name)

// B. Uploads that are refused.
check((await upload('tool.exe', Buffer.from('MZ'))).status === 400, 'a program is refused')
check((await upload('page.html', Buffer.from('<script>'))).status === 400, 'an HTML page is refused')
check((await upload('logo.svg', Buffer.from('<svg/>'))).status === 400, 'an SVG is refused')
check((await upload('empty.txt', Buffer.alloc(0))).status === 400, 'an empty file is refused')
check((await upload('big.pdf', Buffer.alloc(21 * 1024 * 1024, 1))).status === 413, 'a file over 20 MB is refused')
const noToken = await fetch(`${url}/api/uploads`, { method: 'POST', headers: { 'x-file-name': 'a.txt' }, body: 'x' })

check(noToken.status === 401, 'an upload without the token is refused')

// C. A file comes back as it was.
const back = await fetchFile(`/api/uploads/file?id=${png.body.id}`)

check(back.status === 200 && back.headers.get('content-type') === 'image/png' && Buffer.from(await back.arrayBuffer()).equals(PNG), 'an uploaded picture comes back unchanged')
check((await fetchFile('/api/uploads/file?id=fnothing')).status === 404, 'an unknown file is not found')
check((await fetch(`${url}/api/uploads/file?id=${png.body.id}`)).status === 401, 'a file cannot be read without the token')

// D. A mission with files: the agent gets their paths, the chat keeps your words.
const sent = await call('POST', '/api/missions', { agent: 'pm', text: 'Look at these', files: [png.body.id, pdf.body.id, txt.body.id] })

check(sent.status === 201, 'a mission takes attached files')
const brief = await waitFor(() => briefs().find(one => one.text.startsWith('Look at these')), 'the brief with files')
const paths = brief.text.match(/: (.+\.(?:png|pdf|txt))$/gm)?.map(line => line.slice(2)) ?? []

check(brief.text.includes('Attached files') && paths.length === 3, 'the brief lists each file with its path', String(paths.length))
check(paths.every(one => path.isAbsolute(one) && fs.existsSync(one)) && fs.readFileSync(paths[0]).equals(PNG), 'and each path is a real file on this PC')
const item = await itemOf(sent.body.id)

check(item.text === 'Look at these' && item.files.map(one => one.kind).join() === 'image,pdf,text', 'the page shows your words and the files', JSON.stringify(item.files))

// E. Files with no words, and wrong attachments.
const bare = await call('POST', '/api/missions', { agent: 'pm', text: '', files: [docx.body.id] })

check(bare.status === 201 && (await itemOf(bare.body.id)).text === 'Look at the attached files.', 'files alone make a mission')
check((await call('POST', '/api/missions', { agent: 'pm', text: 'x', files: ['fnothing'] })).status === 400, 'an unknown file id is refused')
check((await call('POST', '/api/missions', { agent: 'pm', text: 'x', files: Array.from({ length: 11 }, (_, index) => `f${index}`) })).status === 400, 'more than ten files are refused')
check((await call('POST', '/api/missions', { agent: 'pm', text: '  ', files: [] })).status === 400, 'no words and no files is still empty')

// F. An agent on another model: text files are pasted in; pictures and documents are refused.
const llamaPic = await call('POST', '/api/missions', { agent: 'local-llama', text: 'What is this?', files: [png.body.id] })

check(llamaPic.status === 400 && /can't open images or documents/.test(llamaPic.body.error), 'a picture for an agent on another model is refused', llamaPic.body.error)
const llama = await call('POST', '/api/missions', { agent: 'local-llama', text: 'Sum up the notes', files: [txt.body.id] })

await untilDone(llama.body.id, 'the local-llama answer')
check((await call('GET', `/api/report?id=${llama.body.id}`)).body.text.includes('TEXTMARKER-42'), 'it got the text file pasted into the question')

// G. A picture named in a report is shown; nothing else is.
const shots = path.join(HOME, 'shots')

fs.mkdirSync(shots, { recursive: true })
const shot = path.join(shots, 'qa-shot.png')
const other = path.join(shots, 'other.png')

fs.writeFileSync(shot, PNG)
fs.writeFileSync(other, PNG)
const shotId = (await call('POST', '/api/missions', { agent: 'dev', text: `Test it SHOWIMG ${shot}` })).body.id

await untilDone(shotId, 'the report with a screenshot')
const shown = await fetchFile(`/api/report/image?id=${shotId}&path=${encodeURIComponent(shot)}`)

check(shown.status === 200 && shown.headers.get('content-type') === 'image/png', 'a picture the report names is shown')
check((await fetchFile(`/api/report/image?id=${shotId}&path=${encodeURIComponent(other)}`)).status === 404, 'a picture the report does not name is not')
check((await fetchFile(`/api/report/image?id=${shotId}&path=${encodeURIComponent(paths[0])}`)).status === 404, 'nor is an upload, through a report')
check((await fetchFile(`/api/report/image?id=nope&path=${encodeURIComponent(shot)}`)).status === 404, 'nor anything for an unknown report')
const goneId = (await call('POST', '/api/missions', { agent: 'dev', text: `Test it SHOWIMG ${path.join(shots, 'missing.png')}` })).body.id

await untilDone(goneId, 'the report with a missing screenshot')
check((await fetchFile(`/api/report/image?id=${goneId}&path=${encodeURIComponent(path.join(shots, 'missing.png'))}`)).status === 404, 'a named picture that is not on disk is not found')

panel.kill()
done()
