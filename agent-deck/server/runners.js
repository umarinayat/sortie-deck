// Other agent apps an agent can run on instead of Claude: today the Codex CLI. Each is a full agent
// with its own tools and sandbox, signed in with the user's own account; Sortie only starts it with
// the agent's instructions and the mission, follows its events, and keeps its last message as the report.
//
// CODEX_PATH names one Codex to use (a codex.exe, a codex binary, or the npm package's codex.js);
// without it, Sortie picks the newest of the Codex desktop app's copy and the `codex` on the PATH.

import { execFile, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const isWindows = process.platform === 'win32'

// How to start a candidate: a .js file runs under this Node; anything else runs as it is.
const launcherOf = file => (/\.m?js$/.test(file) ? { cmd: process.execPath, pre: [file], file } : { cmd: file, pre: [], file })

const versionText = launcher =>
  new Promise(resolve => {
    execFile(launcher.cmd, [...launcher.pre, '--version'], { timeout: 15000, windowsHide: true }, (error, stdout) => resolve(error ? '' : String(stdout).trim()))
  })

const versionOf = text => (/(\d+)\.(\d+)\.(\d+)/.exec(text) ?? []).slice(1).map(Number)

const isNewer = (a, b) => {
  for (let at = 0; at < 3; at += 1) {
    if ((a[at] ?? 0) !== (b[at] ?? 0)) {
      return (a[at] ?? 0) > (b[at] ?? 0)
    }
  }

  return false
}

// Every Codex this PC has, as files that exist.
const codexCandidates = async () => {
  if (process.env.CODEX_PATH) {
    return [process.env.CODEX_PATH]
  }
  const found = []

  if (isWindows) {
    // The Codex desktop app ships its own, usually newer, CLI. Windows won't list the WindowsApps
    // folder, but it tells where an installed app lives.
    const location = await new Promise(resolve => {
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', "(Get-AppxPackage -Name 'OpenAI.Codex' | Sort-Object Version -Descending | Select-Object -First 1).InstallLocation"],
        { timeout: 20000, windowsHide: true },
        (error, stdout) => resolve(error ? '' : String(stdout).trim()),
      )
    })

    if (location !== '') {
      found.push(path.join(location, 'app', 'resources', 'codex.exe'))
    }
  }

  for (const dir of String(process.env.PATH ?? '').split(path.delimiter).filter(Boolean)) {
    if (isWindows) {
      // An npm install puts a codex.cmd shim on the PATH; its codex.js runs under Node, with no shell.
      if (fs.existsSync(path.join(dir, 'codex.cmd'))) {
        found.push(path.join(dir, 'node_modules', '@openai', 'codex', 'bin', 'codex.js'))
      }
      found.push(path.join(dir, 'codex.exe'))
    } else {
      found.push(path.join(dir, 'codex'))
    }
  }

  return [...new Set(found)].filter(file => {
    try {
      return fs.statSync(file).isFile()
    } catch {
      return false
    }
  })
}

// The newest Codex that answers --version, or undefined.
export const findCodex = async () => {
  const checked = await Promise.all(
    (await codexCandidates()).map(async file => {
      const launcher = launcherOf(file)
      const text = await versionText(launcher)

      return text === '' ? undefined : { ...launcher, version: versionOf(text), versionText: text.split('\n')[0].slice(0, 80) }
    }),
  )
  let best

  for (const one of checked.filter(Boolean)) {
    if (best === undefined || isNewer(one.version, best.version)) {
      best = one
    }
  }

  return best
}

// The command line for one mission. The prompt goes in on stdin ("-"), so no text is ever quoted.
export const codexArgs = ({ codex, folder, access, outFile, notesDir, model, images }) => [
  ...codex.pre,
  'exec',
  '--json',
  '--skip-git-repo-check',
  '-s',
  access === 'write' ? 'workspace-write' : 'read-only',
  '-C',
  folder,
  '-o',
  outFile,
  ...(access === 'write' && notesDir ? ['--add-dir', notesDir] : []),
  ...(model ? ['-m', model] : []),
  ...images.flatMap(file => ['-i', file]),
  '-',
]

const short = (value, size = 70) => {
  const one = String(value ?? '').replace(/\s+/g, ' ').trim()

  return one.length > size ? `${one.slice(0, size - 1)}…` : one
}

// A shell command as Codex runs it, without the PowerShell or bash wrapper around it.
const plainCommand = command => {
  const text = String(command ?? '')
  const inner = /-Command\s+"([\s\S]*)"\s*$/.exec(text) ?? /-lc\s+'([\s\S]*)'\s*$/.exec(text) ?? /-lc\s+"([\s\S]*)"\s*$/.exec(text)

  return (inner ? inner[1] : text).replace(/\\"/g, '"')
}

// The error text inside Codex's error message, which is often JSON from its API.
const errorText = message => {
  try {
    const data = JSON.parse(message)

    return String(data?.detail ?? data?.error?.message ?? message)
  } catch {
    return String(message ?? '')
  }
}

// One line of Codex's --json output, as what Sortie shows: a progress step, tokens, or an error.
export const readEvent = line => {
  let event

  try {
    event = JSON.parse(line)
  } catch {
    return {}
  }
  const item = event?.item ?? {}

  if (event?.type === 'turn.completed') {
    const usage = event.usage ?? {}

    return { tokens: (Number(usage.input_tokens) || 0) + (Number(usage.output_tokens) || 0) }
  }

  if (event?.type === 'error' || event?.type === 'turn.failed') {
    return { error: short(errorText(event.message ?? event.error?.message), 300) }
  }

  if (event?.type === 'item.started' && item.type === 'command_execution') {
    return { step: `Running: ${short(plainCommand(item.command))}` }
  }

  if (event?.type === 'item.completed' && item.type === 'file_change') {
    const files = (Array.isArray(item.changes) ? item.changes : []).map(change => path.basename(String(change?.path ?? '')))

    return { step: `Changed ${short(files.join(', ') || 'files', 60)}` }
  }

  if (event?.type === 'item.started' && item.type === 'web_search') {
    return { step: `Searching the web: ${short(item.query, 50)}` }
  }

  if (event?.type === 'item.started' && item.type === 'mcp_tool_call') {
    return { step: `Using ${short(`${item.server ?? ''} ${item.tool ?? ''}`, 50)}` }
  }

  if (event?.type === 'item.completed' && item.type === 'agent_message') {
    return { step: `Says: ${short(item.text)}`, message: String(item.text ?? '') }
  }

  if (event?.type === 'item.started' && item.type === 'reasoning') {
    return { step: 'Thinking' }
  }

  return {}
}

// Start Codex for one mission.
export const startCodex = ({ codex, args, folder, prompt }) => {
  const child = spawn(codex.cmd, args, { cwd: folder, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], detached: !isWindows })

  child.stdin.on('error', () => {})
  child.stdin.end(prompt)

  return child
}

// Stop a mission's Codex and everything it started.
export const stopTree = child => {
  if (child.exitCode !== null || child.pid === undefined) {
    return
  }

  try {
    if (isWindows) {
      execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {})
    } else {
      process.kill(-child.pid, 'SIGTERM')
    }
  } catch {
    child.kill()
  }
}
