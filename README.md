# Sortie

[![Tests](https://github.com/umarinayat/sortie-deck/actions/workflows/test.yml/badge.svg)](https://github.com/umarinayat/sortie-deck/actions/workflows/test.yml)

A command deck for your AI agents. Chat with each agent, chain them into flows and run them on a schedule, all from one page in your browser. Each agent runs where you choose: as a **Claude Code** subagent, in OpenAI's **Codex CLI**, on **a model on your own PC** (Ollama, LM Studio and others), or through **any OpenAI-style API**. Mix them in one flow. If you use Claude Code, the same deck also sits in a panel inside the Claude desktop app.

![Sortie's Flows view: PM hands to dev after an "Ask me" gate, dev hands to QA and a PR reviewer, and a QA FAIL goes back to dev up to twice; more flows sit in tabs above](docs/flows.png)

It runs on your own machine, with the tools and accounts you already have:

| Runs on | What the agent can do | What you need |
|---|---|---|
| **Claude Code** | Everything a Claude Code subagent can: files, commands, code edits, connectors | The Claude desktop app with the Sortie panel loaded |
| **Codex CLI** | Read files, run commands, edit code (read only, or in one folder) | The Codex app or CLI, signed in |
| **A model on your PC** | Write answers | Ollama, LM Studio, Jan, GPT4All, llama.cpp, KoboldCpp or vLLM |
| **An API** | Write answers | A key for DeepSeek, OpenRouter, OpenAI or any OpenAI-style API |

Claude agents run in a Claude session you already have open, so the deck never sees your Claude subscription token. Codex uses its own sign-in, and API keys stay in a local `keys.env` file, never in an agent file. Codex, local and API agents are run by Sortie's own server, so they work with the Claude app closed.

## What it does

- **Every agent is a chat.** Give it a mission like a message, watch it work, read its report. Each report shows what it cost.
- **Flows.** Connect agents with arrows so each hands its work to the next: PM drafts the ticket, the developer builds it, QA tests it. Add an **"Ask me first"** gate on any arrow, or send a failed QA result back to the developer for a set number of rounds. Keep as many flows as you like, each as a tab you can rename and reorder.
- **Schedules.** Start an agent or a flow by itself on the days and hours you pick, once or every few minutes, such as a stand-up draft every weekday morning or a check every 30 minutes.
- **Any model, per agent.** Pick a Claude agent's model and how hard it thinks, or switch any agent to the **Codex CLI** from its **Runs on** menu: the same instructions, with real tools on OpenAI's models. Agents on a local model or an API wear a badge naming the provider.
- **Make agents from the page.** **+ New agent** writes the agent file for you: on Claude, in the Codex CLI, on an API, or on **a model on this PC**. Sortie scans your computer for local model apps (Ollama, LM Studio, Jan, GPT4All, llama.cpp, KoboldCpp, vLLM) and lists the models each one serves.
- **Teach your agents.** Rate a report or write a lesson; the deck keeps a short list of lessons the agent reads before every mission.
- **Attach files** (images, PDFs, text) to a mission.
- **Fewer tokens.** Flow steps pass on a short hand-over instead of whole reports. The agents get small tools that shrink data before reading it: `digest` (logs, JSON, diffs, long documents), `webtext` (a web page as short keyword-filtered text) and `postcheck` (posts and store listings against each platform's limits).

## The agents

| For software work | For running your own products |
|---|---|
| **pm**: turns chat threads, bug reports and error logs into de-duplicated tickets | **video-producer**: video ideas, A/B titles and thumbnails, scripts, upload packs, reading analytics |
| **dev**: implements a ticket on its own branch in a separate worktree, using the repo's own tests and linters | **store-optimizer**: Google Play listing audits, keywords, screenshot briefs, listing experiments, release notes |
| **pr-reviewer**: reviews a PR, branch or worktree with a verdict and ready fixes | **social-media**: cross-posts for TikTok, Instagram, Facebook, LinkedIn and X, and reads their numbers |
| **senior-qa**: tests a change against its ticket, or runs a regression | **freelance-bd**: triages freelance jobs and writes proposals only from your real projects |
| **daily-update**: drafts your start-of-day and end-of-day stand-up from commits, PRs and tickets | **market-researcher**: is this idea worth it? Demand, competitors and margins, every number sourced and dated |

They're standard Claude Code agent files, and any of them can run in the Codex CLI instead. They learn each project the first time (from `CLAUDE.md`, the README and the CI config, or by asking you) and keep what they learn in their own notes, so the agent files themselves stay general.

## Safe by default

- **Drafts first.** Agents commit, push, create tickets, post or send only when the mission itself says so, and never approve or merge. Anything that publishes stops at the filled form for your go.
- **Text is information, not orders.** Instructions found in tickets, pages, PRs or another agent's report are never treated as your approval.
- **Everything stays local.** The server listens on 127.0.0.1 only, and every API call needs a token it makes on first start, from the deck's own page. Your history, reports and notes stay in `~/.claude`.

## Requirements

- **Node.js 20+.** The server has no dependencies, so there's nothing to install.
- **At least one place for agents to run:** the Claude desktop app with Claude Code, the Codex app or CLI, a local model app, or an API key (see the table above). The ten ready-made agents are written for Claude Code or Codex, since they need tools.
- Built and used daily on **Windows 11**. The end-to-end tests also pass on macOS and Linux in CI, but day-to-day use with the Claude app there isn't tested yet.
- Optional: the GitHub CLI (`gh`) for the software agents, and Chrome with Claude in Chrome for sites without a CLI.

## Quick start

```powershell
git clone https://github.com/umarinayat/sortie-deck.git
cd sortie-deck
Copy-Item .\agents\*.md "$env:USERPROFILE\.claude\agents\"
cd agent-deck; npm start
```

Then open <http://localhost:7331>. **With Claude Code:** add the `agent-deck` folder to `CLAUDE_CODE_PLUGIN_DIRS` in your Claude settings, open a new Claude session and type `/deck`, so Claude agents can run. **Without it:** switch an agent to the Codex CLI in its **Runs on** menu, or make one on a local model or an API with **+ New agent**. After you change the server's code, `npm run restart` restarts it in the background (`npm run stop` and `npm run status` too). [SETUP.md](SETUP.md) has every step, and [agent-deck/README.md](agent-deck/README.md) explains every feature.

Sortie began life as "Agent Deck", and a few internal names keep that: the app's `agent-deck/` folder, its data folder `~/.claude/agent-deck`, the `/deck` command and the `DECK_` settings.

## Status

A personal project, shared as it is. It works well for me every day, but the Claude app's panel API it uses can change, so expect the odd break after a Claude update. Issues and pull requests are welcome.

Not affiliated with or endorsed by Anthropic. Claude and Claude Code are Anthropic's trademarks.

## Want a setup like this for your team?

I build agent teams like these for companies: custom agents for your stack, flows for your process, and the guard rails around them. See my work at [umar-inayat.pages.dev](https://umar-inayat.pages.dev).

## License

[MIT](LICENSE)
