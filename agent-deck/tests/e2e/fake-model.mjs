// A fake OpenAI-style model API for testing the deck's agents on other models. Local only.
// "needs-key" wants the test key; "broken" answers 500; anything else streams thinking, then a Markdown answer.
import http from 'node:http'

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const send = (res, data) => res.write(`data: ${JSON.stringify({ choices: [{ delta: data }] })}\n\n`)

http
  .createServer(async (req, res) => {
    // What a local model app answers when the deck scans this PC: an OpenAI-style model list
    // (LM Studio and the like) and Ollama's own list.
    if (req.method === 'GET' && req.url === '/v1/models') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ object: 'list', data: [{ id: 'fake-local-7b' }, { id: 'fake-coder' }] }))

      return
    }

    if (req.method === 'GET' && req.url === '/api/tags') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ models: [{ name: 'fake-llama:3b', size: 2000000000 }] }))

      return
    }

    if (req.method !== 'POST' || !req.url.endsWith('/chat/completions')) {
      res.writeHead(404)
      res.end()

      return
    }
    let body = ''

    for await (const chunk of req) {
      body += chunk
    }
    const json = JSON.parse(body)
    const auth = req.headers.authorization ?? ''

    console.log(`call model=${json.model} messages=${json.messages.length} key=${auth === 'Bearer test-key-123' ? 'right' : auth ? 'wrong' : 'none'} stream=${json.stream}`)

    if (json.model === 'needs-key' && auth !== 'Bearer test-key-123') {
      res.writeHead(401, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: { message: 'Authentication Fails, your api key is invalid' } }))

      return
    }

    if (json.model === 'broken') {
      res.writeHead(500, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: { message: 'model overloaded, try later' } }))

      return
    }
    const user = json.messages.at(-1).content
    const turns = json.messages.length
    const taught = json.messages[0].content.includes('Lessons from the user') ? ' I was given lessons.' : ''
    const answer = `## Answer from ${json.model}\n\nYou asked: **${user}**\n\nI saw ${turns} messages. My instructions begin: "${json.messages[0].content.slice(0, 50)}"${taught}\n\n| Check | Result |\n|---|---|\n| Streaming | Pass |\n| Earlier answers | ${turns > 2 ? 'Used' : 'None yet'} |\n\n- One point\n- Another point`

    res.writeHead(200, { 'content-type': 'text/event-stream' })
    const think = json.model === 'slow' ? 2000 : 220

    for (const word of 'Let me think about this carefully first'.split(' ')) {
      if (res.destroyed) {
        console.log(`caller hung up (model=${json.model})`)

        return
      }
      send(res, { reasoning_content: `${word} ` })
      await sleep(think)
    }

    for (const piece of answer.split(/(?<=\s)/)) {
      send(res, { content: piece })
      await sleep(70)
    }
    res.write('data: [DONE]\n\n')
    res.end()
  })
  .listen(7351, '127.0.0.1', () => console.log('fake model API on http://127.0.0.1:7351/v1'))
