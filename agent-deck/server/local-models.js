// Local model apps on this PC: which are installed, which are running, and the models each one
// serves. Only this computer is asked (127.0.0.1); nothing is sent anywhere. Each running app
// speaks the OpenAI-style chat API, so an agent on one of its models works like any API agent.

import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const HOME = os.homedir()
const LOCAL = process.env.LOCALAPPDATA ?? path.join(HOME, 'AppData', 'Local')

// The apps, the port each listens on by default, and where each is usually installed. LOCAL_MODEL_HOST
// moves every probe to another host (tests use it); LOCAL_MODEL_PORTS overrides ports ("ollama=1,lmstudio=2").
export const APPS = [
  {
    id: 'ollama',
    name: 'Ollama',
    port: 11434,
    provider: 'ollama',
    installed: [path.join(LOCAL, 'Programs', 'Ollama', 'ollama.exe'), '/Applications/Ollama.app', '/usr/local/bin/ollama', '/usr/bin/ollama'],
    onPath: 'ollama',
    start: 'Start Ollama from the Start menu (or run: ollama serve).',
    empty: 'Ollama has no models yet. Get one in a terminal, for example: ollama pull llama3.2',
  },
  {
    id: 'lmstudio',
    name: 'LM Studio',
    port: 1234,
    installed: [path.join(LOCAL, 'Programs', 'LM Studio'), path.join(LOCAL, 'Programs', 'lm-studio'), path.join(HOME, '.lmstudio'), '/Applications/LM Studio.app'],
    onPath: 'lms',
    start: 'Open LM Studio, load a model, and start its server (Developer tab, or run: lms server start).',
    empty: 'LM Studio is running, but no model is loaded. Load one in LM Studio.',
  },
  {
    id: 'jan',
    name: 'Jan',
    port: 1337,
    installed: [path.join(LOCAL, 'Programs', 'jan'), path.join(LOCAL, 'Programs', 'Jan'), '/Applications/Jan.app'],
    start: "Open Jan and turn on its Local API Server (Settings, Local API Server).",
    empty: 'Jan is running, but has no model ready. Download or start one in Jan.',
  },
  {
    id: 'gpt4all',
    name: 'GPT4All',
    port: 4891,
    installed: [path.join(LOCAL, 'nomic.ai', 'GPT4All'), path.join(HOME, 'gpt4all'), '/Applications/gpt4all'],
    start: 'Open GPT4All and turn on "Enable Local API Server" in its settings.',
    empty: 'GPT4All is running, but has no model. Download one in GPT4All.',
  },
  { id: 'llamacpp', name: 'llama.cpp server', port: 8080, installed: [], onPath: 'llama-server', start: 'Start it with: llama-server -m <model.gguf>', empty: '' },
  { id: 'koboldcpp', name: 'KoboldCpp', port: 5001, installed: [], start: 'Start KoboldCpp with a model.', empty: '' },
  { id: 'vllm', name: 'vLLM', port: 8000, installed: [], start: 'Start it with: vllm serve <model>', empty: '' },
]

const host = () => process.env.LOCAL_MODEL_HOST || '127.0.0.1'

const portOf = app => {
  const custom = new Map(
    String(process.env.LOCAL_MODEL_PORTS ?? '')
      .split(',')
      .map(pair => pair.split('=').map(part => part.trim()))
      .filter(([id, port]) => id && /^\d{2,5}$/.test(port ?? '')),
  )

  return Number(custom.get(app.id) ?? app.port)
}

export const baseUrlOf = app => `http://${host()}:${portOf(app)}/v1`

const getJson = async url => {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1500) })

    if (!response.ok || !(response.headers.get('content-type') ?? '').includes('json')) {
      return undefined
    }

    return await response.json()
  } catch {
    return undefined
  }
}

const onPathHas = name =>
  new Promise(resolve => {
    if (!name) {
      resolve(false)

      return
    }
    execFile(process.platform === 'win32' ? 'where' : 'which', [name], { timeout: 4000, windowsHide: true }, error => resolve(!error))
  })

const isInstalled = async app => app.installed.some(where => fs.existsSync(where)) || (await onPathHas(app.onPath))

// The models one running app serves, or undefined when nothing that looks like it answers.
const modelsOf = async app => {
  if (app.id === 'ollama') {
    const tags = await getJson(`http://${host()}:${portOf(app)}/api/tags`)

    return Array.isArray(tags?.models) ? tags.models.map(one => ({ id: String(one.name ?? one.model ?? ''), size: Number(one.size) || 0 })).filter(one => one.id) : undefined
  }
  const list = await getJson(`${baseUrlOf(app)}/models`)

  // Only an OpenAI-style answer counts: another program on the same port (a web app's dev server) doesn't.
  return Array.isArray(list?.data) ? list.data.map(one => ({ id: String(one.id ?? ''), size: 0 })).filter(one => one.id) : undefined
}

// Every app: installed or not, running or not, its models, and what to do next.
export const scanLocalModels = async () => {
  const apps = await Promise.all(
    APPS.map(async app => {
      const [models, installed] = await Promise.all([modelsOf(app), isInstalled(app)])
      const running = models !== undefined

      return {
        id: app.id,
        name: app.name,
        provider: app.provider ?? '',
        baseUrl: baseUrlOf(app),
        installed: installed || running,
        running,
        models: (models ?? []).slice(0, 200),
        hint: running ? (models.length === 0 ? app.empty : '') : installed ? app.start : '',
      }
    }),
  )

  return { apps: apps.filter(one => one.installed || one.running), scannedAt: Date.now() }
}
