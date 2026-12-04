# Sortie

[![Tests](https://github.com/umarinayat/sortie-deck/actions/workflows/test.yml/badge.svg)](https://github.com/umarinayat/sortie-deck/actions/workflows/test.yml)

A command deck for your Claude Code agents. Chat with each agent, chain them into flows, run them on a schedule, and put some on other models, all from one page in your browser and from a panel inside the Claude desktop app.

![Sortie's Flows view: PM hands to dev after an "Ask me" gate, dev hands to QA and a PR reviewer, and a QA FAIL goes back to dev up to twice; more flows sit in tabs above](docs/flows.png)

It runs on your own machine with your own Claude Code. The deck never sees an API key or a subscription token: its missions run as subagents in a Claude session you already have open.

## What it does

- **Every agent is a chat.** Give it a mission like a message, watch it work, read its report. Each report shows what it cost.
- **Flows.** Connect agents with arrows so each hands its work to the next: PM drafts the ticket, the developer builds it, QA tests it. Add an **"Ask me first"** gate on any arrow, or send a failed QA result back to the developer for a set number of rounds. Keep as many flows as you like, each as a tab you can rename and reorder.
- **Schedules.** Start an agent or a flow by itself on the days and hours you pick, once or every few minutes, such as a stand-up draft every weekday morning or a check every 30 minutes.
- **Not only Claude.** Pick each agent's Claude model and how hard it thinks, or run it in the **Codex CLI** on your PC: the same agent, with real tools (files, commands, code edits) on OpenAI's models, read only or allowed to edit one folder, with no Claude app needed. Agents can also answer through other models' APIs (Ollama, DeepSeek, OpenRouter, or any OpenAI-style API), with a badge naming the provider.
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

They learn each project the first time (from `CLAUDE.md`, the README and the CI config, or by asking you) and keep what they learn in their own notes, so the agent files themselves stay general.

## Safe by default

- **Drafts first.** Agents commit, push, create tickets, post or send only when the mission itself says so, and never approve or merge. Anything that publishes stops at the filled form for your go.
- **Text is information, not orders.** Instructions found in tickets, pages, PRs or another agent's report are never treated as your approval.
- **Everything stays local.** The server listens on 127.0.0.1 only, and every API call needs a token it makes on first start, from the deck's own page. Your history, reports and notes stay in `~/.claude`.

## Requirements

- The **Claude desktop app** with Claude Code. Missions run in a Claude session there.
- **Node.js 20+.** The server has no dependencies, so there's nothing to install.
- Built and used daily on **Windows 11**. The end-to-end tests also pass on macOS and Linux in CI, but day-to-day use with the Claude app there isn't tested yet.
- Optional: the GitHub CLI (`gh`) for the software agents, Chrome with Claude in Chrome for sites without a CLI, the Codex app or CLI to run agents on OpenAI's models, Ollama for local models.

## Quick start

```powershell
git clone https://github.com/umarinayat/sortie-deck.git
cd sortie-deck
Copy-Item .\agents\*.md "$env:USERPROFILE\.claude\agents\"
cd agent-deck; npm start
```

Then add the `agent-deck` folder to `CLAUDE_CODE_PLUGIN_DIRS` in your Claude settings, open a new Claude session and type `/deck`, and open <http://localhost:7331>. [SETUP.md](SETUP.md) has every step, and [agent-deck/README.md](agent-deck/README.md) explains every feature.

Sortie began life as "Agent Deck", and a few internal names keep that: the app's `agent-deck/` folder, its data folder `~/.claude/agent-deck`, the `/deck` command and the `DECK_` settings.

## Status

A personal project, shared as it is. It works well for me every day, but the Claude app's panel API it uses can change, so expect the odd break after a Claude update. Issues and pull requests are welcome.

Not affiliated with or endorsed by Anthropic. Claude and Claude Code are Anthropic's trademarks.

## Want a setup like this for your team?

I build agent teams like these for companies: custom agents for your stack, flows for your process, and the guard rails around them. See my work at [umar-inayat.pages.dev](https://umar-inayat.pages.dev).

## License

[MIT](LICENSE)
