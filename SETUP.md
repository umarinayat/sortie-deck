# Sortie: setting it up

This repo holds three things:

| Folder | What it is | Where it goes |
|---|---|---|
| `agent-deck/` | The deck itself: the browser page, its local server, and the panel for the Claude app | Stays in the repo, for example `C:\projects\sortie-deck\agent-deck` |
| `agents/` | The agents. For software work: pm, dev, pr-reviewer, senior-qa, daily-update. For running your own products: video-producer, store-optimizer, social-media, freelance-bd, market-researcher | Copied to `%USERPROFILE%\.claude\agents\` |
| `deck-data/` | Starter flows, schedules, the example key file and the agents on other models | Copied to `%USERPROFILE%\.claude\agent-deck\` (optional) |

Not in the repo, on purpose: the deck's secret token (a new one is made on first start), your mission history and reports, backups, logs, API keys, and the notes the agents have learned (`%USERPROFILE%\.claude\agent-memory\`).

The files in `agents/` and `deck-data/` are the source copies. After you change one here, copy it again (steps 2 and 3). If you edit an agent in the deck instead, copy it back here before committing.

## What you need

- **Node.js 20 or newer.** Check with `node --version`.
- **At least one place for agents to run:**
  - **the Claude desktop app** with Claude Code, for Claude agents (their missions run in a Claude session there);
  - **the Codex app or the Codex CLI, signed in,** to run any agent on OpenAI's models with its own tools: pick "Codex CLI" in the agent's **Runs on** menu. Sortie finds it by itself;
  - **a local model app** (Ollama, LM Studio, Jan, GPT4All, llama.cpp, KoboldCpp or vLLM), or **an API key** (DeepSeek, OpenRouter, OpenAI or any OpenAI-style API), for agents that write answers only.
- **The GitHub CLI (`gh`), signed in,** for the agents that read and write issues and pull requests on GitHub.
- **Google Chrome with Claude in Chrome** (optional), for trackers, code hosts and chats that have no CLI or connector.

## Steps

1. **Clone or unzip** this repo, for example to `C:\projects\sortie-deck`. Run the commands below from that folder.

2. **Copy the agents** into your Claude agents folder:

   ```powershell
   New-Item -ItemType Directory -Force "$env:USERPROFILE\.claude\agents"
   Copy-Item .\agents\*.md "$env:USERPROFILE\.claude\agents\"
   ```

3. **Optional: copy the flows and schedules**, and the agents on other models:

   ```powershell
   New-Item -ItemType Directory -Force "$env:USERPROFILE\.claude\agent-deck\agents"
   Copy-Item .\deck-data\flows.json, .\deck-data\schedules.json, .\deck-data\keys.env.example "$env:USERPROFILE\.claude\agent-deck\"
   Copy-Item .\deck-data\outside-agents\* "$env:USERPROFILE\.claude\agent-deck\agents\"
   ```

   For an agent on another model that needs a key, copy `keys.env.example` to `keys.env` in the same folder and put the key there.

4. **If you use Claude Code: load the panel in every Claude session.** Skip this step if your agents run only in the Codex CLI, on a local model or on an API. In `%USERPROFILE%\.claude\settings.json`, add the deck folder to `env`:

   ```json
   {
     "env": {
       "CLAUDE_CODE_PLUGIN_DIRS": "C:\\projects\\sortie-deck\\agent-deck"
     }
   }
   ```

   If the file already has an `env` section, add the line to it. Use your own folder path, with double backslashes. Then start a new Claude session.

5. **Start the deck server** in the `agent-deck` folder:

   ```powershell
   npm start
   ```

   Open `http://localhost:7331`. When a Claude session with the panel is open, the page shows "Linked to Claude". Without Claude, it shows "Not linked": Codex, local and API agents still run.

6. **Optional: start it at login, with no window.** Double-click `agent-deck\start-hidden.vbs` to try it. To run it at login, put a shortcut to it in your Startup folder (Win+R, then `shell:startup`). It uses `node` from your PATH. If Node isn't on the PATH, open the file and set `node` to the full path of `node.exe`. Its output goes to `%USERPROFILE%\.claude\agent-deck\server.log`.

7. **Check it works** (optional). These tests run on a throwaway copy and never touch your real deck or agents:

   ```powershell
   npm run test:e2e
   ```

## Before you use the agents

The agents are generic: they work on any repo, learn each project's conventions the first time (from `CLAUDE.md`, `README`, `CONTRIBUTING`, the build and CI configs) and keep what they learn in their notes. To make them sharper on your own projects:

- add a `CLAUDE.md` to each repo with how to build, test and run it, and its branch, commit and ticket conventions;
- on its first run, tell the `daily-update` agent which repos to read and where your updates go;
- sign in to `gh`, and to Chrome for anything without a CLI or connector.

The agents for running your own products (video-producer, store-optimizer, social-media, freelance-bd, market-researcher) keep your channels, apps, brands, portfolio and research projects in their notes, not in their instructions. On first use each one asks where things are and writes it down in `projects.md` in its notes folder (`%USERPROFILE%\.claude\agent-memory\<agent>\`). You can also write that file yourself: one section per channel, app or brand, with its folder, its knowledge base if it has one, how to run its tools, and any rules ("no music on this channel").

**Optional: check each agent's tools.** `node %USERPROFILE%\.claude\agent-deck\tools\agent-check.mjs` checks what each agent relies on (Node, git, `gh`, the deck's helper tools, Python) and says how to fix what is missing. To have it check your own folders and tools too, copy `deck-data\agent-check.json.example` to `%USERPROFILE%\.claude\agent-deck\agent-check.json` and edit it.

You can edit any agent in the deck too: click an agent's face at the top, then **Edit instructions**.

## On macOS or Linux

The deck is built and tested on Windows 11. The server, the page and the panel are plain Node and web code and should work elsewhere, but that isn't tested yet. Use `~/.claude` where these steps say `%USERPROFILE%\.claude`, `cp` for `Copy-Item`, forward slashes in the settings path, and skip `start-hidden.vbs` (start the server in the background with `npm run restart`, or with a launchd or systemd entry). Reports of what works are welcome.

The README in `agent-deck/` explains every feature: flows, schedules, models, the Teach box, attachments and the rest.
