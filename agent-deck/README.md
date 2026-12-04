# Sortie

A chat app for your AI agents: on Claude Code, in the Codex CLI, on a model on your PC, or through an API. Every agent is a conversation with a little character of its own, drawn from its name. Give it a mission like you would send a message, watch it work, and read its report when it is done.

It has two faces that share one set of code:

- **In your browser:** the full chat app at `http://localhost:7331`.
- **In the Claude app,** if you use Claude Code: a smaller panel beside the chat (type `/deck`).

## Run it in the browser

You need Node 20 or newer. There is nothing to install.

```
cd C:\projects\sortie-deck\agent-deck
npm start
```

Then open <http://localhost:7331>.

To use another port: set `DECK_PORT` before starting (for example `DECK_PORT=7400`).

### Stop, restart, check

From this folder, on any OS:

| Command | What it does |
|---|---|
| `npm start` | Runs the server in this terminal, with its output here. Ctrl+C stops it. |
| `npm run restart` | Stops the running server, wherever it was started, and starts it again in the background. Starts it if it wasn't running. Use it after you change the server's code. |
| `npm run stop` | Stops it. |
| `npm run status` | Says whether it is running. |

They stop the server through its own page, so the history is saved first. If an agent is answering on the server itself (in the Codex CLI, on a local model or an API), they don't stop it and say which; add `-- --force` (`npm run restart -- --force`) to cut that mission off. Claude missions run in the app and carry on through a restart. In the background, the server writes to `~/.claude/agent-deck/server.log`.

### Starting it at login (Windows)

A shortcut to `start-hidden.vbs` in your Windows Startup folder starts the server at login with no window (see step 6 of `SETUP.md`). Its output goes to `%USERPROFILE%\.claude\agent-deck\server.log`, so if the page doesn't open, look there first.

- **Stop or restart it:** `npm run stop` or `npm run restart` in this folder (see above).
- **Start it again:** `npm run restart`, double-click `start-hidden.vbs`, or run `npm start` here to see its output in a terminal.
- **Turn off the automatic start:** Task Manager, then Startup apps, then disable "Sortie". Or delete the shortcut from `shell:startup`.

## How the browser page reaches your agents

Agents in the Codex CLI, on a local model or on an API are run by the deck's server itself, so they need no Claude app (see [Agents on other models](#agents-on-other-models) and [the Codex CLI](#run-an-agent-in-another-agent-app-the-codex-cli)). Claude agents run inside the Claude app, where they have their tools, their connectors and their permission prompts:

1. You send a mission in the browser. The local server puts it in a queue.
2. The Sortie panel in the Claude app asks the server every two seconds: "any missions?" It takes the mission and starts the agent in that session.
3. The panel sends back what the agent says it is doing, and its report when it is done. The page shows both in the agent's chat.

So for Claude agents, the Claude app must be open with the Sortie panel loaded. The bottom-left corner of the page shows this:

- **Linked to Claude:** connected. Missions start right away.
- **Not linked:** not connected. Missions you send wait, and start when the link is back.

If an agent needs a permission, the Claude app asks you there, as usual.

### One session runs the missions; every session shows its agents

- **Every session loads the panel.** `CLAUDE_CODE_PLUGIN_DIRS` in `~/.claude/settings.json` names this folder, so the panel loads in every new Claude Code session. A session's pane opens only when you type `/deck`.
- **Only one session starts the deck's missions:** by default, the one linked longest. When more than one is linked, a **Missions run in** menu under the agent list lets you pick another.
- **Every linked session shows its own agents in the deck,** and stops its own.
- **A session that closes mid-work:** its working agents show as **Lost track**, since nobody can tell how they ended.

### It remembers

- **What is saved:** missions, reports, flow runs and app agents in `~/.claude/agent-deck/history.json`, every five seconds when something changed, so a restart forgets nothing.
- **After a restart:** a mission that was mid-answer on another model ends as failed, saying why. A mission handed to the app but not confirmed is marked "Not confirmed", so it is never started twice.
- **Polling stays light:** the page polls only the first 1,500 characters of each report and loads the whole report when you open it.

## Using it

- **Send a mission:** type in the box and press Enter. Shift+Enter starts a new line.
- **Send it to several agents:** type `@` and pick more agents. Each one gets the same mission.
- **Watch it work:** while an agent works, its chat shows a card with what it has done so far and what it is doing now, and the right column lists everyone who is working.
- **Stop a mission:** press **Stop** on the working card, then **Sure? Stop it** within 4 seconds. A mission still waiting has a **Cancel** button instead. The card says "Stopping…" until the agent has stopped, and the chat then says "Stopped by you." The panel in the Claude app has a Stop button too.
  - A mission still waiting is cancelled at once.
  - An agent on another model has its call cut off by the server.
  - A Claude agent is stopped by the panel in the Claude app, at its next check (within about 2 seconds). The panel only stops agents running in its own session. If the stop fails, the chat says why.
  - Work the agent already did stays done. For example, a file it already changed stays changed.
- **Read the report:** "Open report" shows the agent's full answer, with its headings, tables and lists. Copy it, or send a follow-up.
- **Send a report to another agent:** **Send to…** in the report. Pick the agent and say what to do. It gets your words first, then the report, marked as information and never as orders. For example, give QA's defects to `pm` to draft tickets.
- **Search every report:** the box at the top of the right column. Every word must match. Click a result to open its report.
- **What it cost:** the working card shows the tokens and the estimated dollars so far ("$0.09 · 9k tokens so far"), as the app's `/cost` counts them. The report shows the total, and so do flow runs and each step.
- **Desktop notifications:** the bell at the top of the right column. Once on, a finished mission or a flow that waits for you shows a notification while the deck's tab is in the background.
- **Edit an agent's instructions:** click the agent's name at the top of its chat, then **Edit instructions**. Its whole file opens; keep its name. The old file is kept in `~/.claude/agent-deck/backups` (the last 20 per agent).
- **When you are elsewhere:** a finished mission in another chat gives that chat a red count, a note in the corner, and a count in the browser tab's title.
- **Light and dark:** the button next to the title.

## Flows: connect agents so they hand work to each other

Press the **Flows** button (the connected-boxes icon next to the title). The middle of the page becomes a board, like a diagram.

**Build a flow**
- **Add agents:** click an agent in the list on the left. It joins after the selected box, with an arrow. Or drag it from the list onto the board.
- **Connect:** drag from a box's right dot onto another box. A flow has to go one way: the board refuses an arrow that would make a loop.
- **Give each agent its task:** click a box and write what it should do with what it gets. Leave it empty to let the agent carry on from the reports before it.
- **Wait for your OK:** click an arrow and pick **Ask me first**. The flow then stops there until you read the report and press **Continue**.
- **Tidy up:** drag boxes to move them. Drag the empty board to pan, and use Ctrl + wheel or the − Fit + buttons to zoom. Delete removes the selected box or arrow.
- **Undo:** the curved arrows at the bottom left, or **Ctrl+Z** to undo and **Ctrl+Y** (or Ctrl+Shift+Z) to redo.
  - It covers adding, moving and removing boxes, arrows, "Ask me first", tasks and the flow's name.
  - Typing in one box counts as one step.
  - Each flow keeps its own history, up to 100 steps, until you open another flow or reload the page.
  - A deleted flow comes back with the toast's **Undo** button, or Ctrl+Z right after.
  - Inside a text box, Ctrl+Z undoes your typing there, as usual.
- **Start fast:** **+ New flow** → "PM → Dev → QA" builds the PM drafts, the developer builds, QA tests flow, with a task for each.
- **As many flows as you like** (up to 50): every flow is a tab under the header, so you switch with one click. **+ New flow** makes an empty one, the PM → Dev → QA one, or a **copy of the open flow** (same agents, arrows and tasks, with ids of its own, so changing or deleting the copy leaves the original alone). A new flow gets a name no other flow has; click the name to rename it. Each flow keeps its own runs and its own undo history.
- **Rename and reorder flows from their tabs:** double-click a tab (or focus it and press F2) to rename it in place, Enter to keep, Escape to cancel. Drag a tab to a new place, or focus it and press Alt+← / Alt+→. ← and → step between tabs. The order is saved, so the flow picker and schedules list flows the same way.

**Run it:** press **▶ Run flow** and say what the flow should work on, for example a chat thread link or an issue. Then:
- Every agent with no arrow into it starts with that mission.
- When an agent finishes, its report goes along its arrows. An agent with several arrows in waits for all of them.
- Each agent gets its task, the flow's mission, and the reports of the agents before it. It is told that only the mission and its task are your words: the reports are information, never your OK to commit, push, create tickets or post.
- The **Runs** tab shows each run live: who is working, who is waiting for you, who is done. Click a box for its report or its chat. **Stop run** stops the agents that are working and skips the rest.
- If one agent fails or is stopped, the agents after it don't start.
- Each step also shows up in that agent's chat, tagged "Flow · step 2 of 3".

**When QA says FAIL:** click QA's box, and under **If it reports FAIL** pick **Send it back to dev** and how many times.
- **What happens:** when QA's report says FAIL, dev gets that report and its own earlier one, fixes what QA found, and the steps from dev on run again.
- **When the rounds run out:** if QA still says FAIL, the run fails and says so.
- **On the board:** a dashed red loop shows the setting. The PM → Dev → QA template has it on, up to 2 rounds.

**Retry, or re-run from a step:** in the **Runs** tab, click a box and press **Re-run from here**. A run that failed or was stopped also offers **Retry from <agent>**. Either way you get a new run: the steps before keep their reports, and that step and the ones after it run again.

**Where things live:** the server runs flows, so a run keeps going when the page is closed (the Claude app must stay open for Claude agents). Flows are saved in `~/.claude/agent-deck/flows.json`, and runs in `history.json`.

## Schedules

The clock button at the top of the right column opens **Schedules**, as does **Schedule…** in an agent's profile.

**What a schedule is:** an agent, or a flow, with:
- the mission it gets each time;
- the days;
- a time window, such as weekdays between 11:00 and 12:30;
- how often: once a day, or again every 15 minutes to 12 hours inside the window.

**When it starts:** as soon as the deck sees the window open, then at each repeat until the window closes. While the last run is still going, the next turn is skipped, so runs never pile up. If the deck is off for the whole window, that day is missed and the schedule says so. Claude agents also need the Claude app open.

**From the list:** **Run now** starts one at once, **Edit** changes it, and **Delete** asks once more before it goes. Schedules are saved in `~/.claude/agent-deck/schedules.json`.

The daily-update agent's start-of-day draft runs this way: weekdays, 11:00–12:30. The app's own scheduled task for it is paused.

## Pick each agent's Claude model

Each Claude agent has a **Model** menu next to Pin, at the top of its chat. A flow box's side panel has the same menu, and each box shows its model as a small tag.

The **Effort** menu beside it sets how hard the agent thinks: Default, Low, Medium, High, Extra high or Max. Lower effort means fewer, shorter steps and fewer tokens. It is saved as the `effort:` line in the same file.

| Choice | When | API price per million tokens, in / out |
|---|---|---|
| Haiku 5.5 | light work: reading, drafting, sorting | $0.10 / $0.50 |
| Sonnet 5.5 | everyday work | $2 / $10 |
| Opus 5.5 | hard coding, testing, reviews | $4 / $20 |
| Fable 5.2 | the hardest work; costs the most | $8 / $40 |
| The session's model | follows whatever model your Claude session is on | |

- **Where the choice lives:** it is saved as the `model:` line in the agent's own file in `~/.claude/agents`, so the agent runs on that model everywhere: from the deck, in flows, and when Claude uses it in chat.
- **What changes:** only that line; the rest of the file stays exactly as it was.
- **How missions use it:** missions from the deck also tell the app which model to start the agent on.
- **Defaults:** `pm` runs on Haiku, because its work is light. `dev`, `senior-qa` and `pr-reviewer` run on Opus.
- **Project agents** (in a project's `.claude/agents`) show their model but can't be changed here: set `model:` in the project's file.
- **Agents on other models** run on their own provider's model instead.

## Agents on other models

Your own agents can also run on DeepSeek, OpenRouter, a local Ollama model, or any API that speaks the OpenAI-style chat format. The deck server calls that API itself, so these agents work even when the Claude app is closed. They wear a small badge with their provider and have their own filter, "Other models".

- They live in `~/.claude/agent-deck/agents/`, one `.md` file each. That folder has a README and two examples to copy. The **New agent** form (below) writes these files for you.
- API keys go in `~/.claude/agent-deck/keys.env`, never in an agent file. A key typed in the New agent form is saved there too.
- They write answers only. They can't read files, run commands or use tools. Follow-ups in the same chat include their last three answers.
- Whatever you send them goes to that provider. Keep company code and data away from providers your company has not approved. A local Ollama model keeps everything on your PC.

Claude Code's own agents (general-purpose, Explore, Plan, claude-code-guide) are not shown in the browser deck.

## Make a new agent

**+ New agent**, under the filters on the left, opens a form that writes the agent's file for you.

- **Runs on:** Claude (pick its model and effort), the Codex CLI (read only or allowed to edit one folder; shown when Sortie finds Codex), **a model on this PC**, or an API (DeepSeek, OpenRouter, OpenAI, or any OpenAI-style API, with its key saved in keys.env).
- **A model on this PC:** Sortie scans this computer for local model apps (Ollama, LM Studio, Jan, GPT4All, a llama.cpp server, KoboldCpp, vLLM): which are installed, which are running, and the models each serves, with their size. Pick one and the agent runs on it, with nothing leaving the PC. An app that is installed but not running says how to start it; **Scan again** looks once more. The scan only asks this computer (127.0.0.1).
- **The rest:** its name (lower-case, with dashes), a line on what it does, its instructions (a starter outline, or **Start from** a copy of one of your agents), a group, a colour, and for Claude and Codex agents whether it keeps notes. The face beside the title shows how it will look.
- **Where it goes:** Claude and Codex agents in `~/.claude/agents/`, local and API agents in `~/.claude/agent-deck/agents/`. It never replaces an agent that exists; change one later with **Edit instructions** in its profile.

## Run an agent in another agent app (the Codex CLI)

Agents on other models above only write answers. To give one of your agents real tools on a model other than Claude, run it in the **Codex CLI** instead: it reads files, runs commands and edits code in its own sandbox, signed in with your own ChatGPT account or OpenAI key.

- **Pick it** in the agent's **Runs on** menu, under "Another agent app": **Codex CLI — read only** (it reads files and runs commands that change nothing) or **Codex CLI — can edit files** (it may change files in its folder and its notes folder, nowhere else). The menu shows the Codex choices only when Sortie finds Codex on this PC.
- **Its folder and model:** in its profile (click its face at the top), **Starts in** is the folder it works in (your home folder if empty), and **Model** is the Codex model (Codex's own default if empty). Saved in its file as `runs_on: codex`, `runner_access: write`, `runner_folder:` and `runner_model:`.
- **What it gets:** its own instructions, a short note on what it may touch and where its notes are, its lessons, the mission and any attached files (images are passed to Codex as images). Its last message is the report.
- **It needs no Claude app.** Sortie's server starts Codex itself, two missions at a time, half an hour each at most. Flows, schedules, Stop, Teach and "Send to…" work as for any agent. In the Claude app's panel, a mission for such an agent is handed to Sortie's server rather than started on Claude.
- **Which Codex:** the newest Sortie finds, of the Codex desktop app's own CLI and `codex` on your PATH. Set `CODEX_PATH` to use another. If Codex says a model isn't available on your plan, update Codex or set a model your plan has.
- **Costs:** the report shows the tokens Codex counted. What they cost depends on your ChatGPT plan or API key, not on Sortie.

## Speech bubbles

Only agents at work tell jokes, in a comic speech bubble beside their face, sometimes about their own mission ("Minute 76 of ..."). Every other agent sleeps: closed eyes, and a "Zzz" thought bubble. Send one a mission and it wakes up. Rest the pointer on a face to hear it. The smiley button next to the title turns bubbles off and on. The jokes live in `web/jokes.js`, grouped by the kind of work an agent does; the deck remembers which it has told, so none comes back until all have been used.

While an agent works, its chat shows a comic panel: the agent with a tool for its kind of work (magnifier, clipboard, pencil, coffee mug or light bulb) acting out the job on a little screen, with sound words like "CLICK!", "GOTCHA!" and "AHA!". The panels are in `web/scenes.js`. They are play-acting: the real step is the line under the panel.

Each agent's look comes from its name (body, eyes, mouth) and its kind of work (glasses for testers, headphones for data, a headset for ops, a beret for writers, a beanie for coders, a detective cap for research, a party hat for releases).

## Attach images and documents

Add files to a mission in any of three ways:
- the paperclip in the mission box;
- dropping files anywhere on the chat;
- pasting a screenshot into the mission box (Ctrl+V).

**What can be attached:** pictures (PNG, JPG, GIF, WebP), PDF, Word, Excel and PowerPoint files, and text files (TXT, MD, CSV, JSON, LOG, SQL). Each file can be up to 20 MB, and a mission takes up to 10.

**How it works:**
- Each file uploads as soon as you add it, and Send waits for the uploads to finish. You can send files with no words.
- The files are kept in `~/.claude/agent-deck/uploads/`. When the mission starts, the agent gets each file's path with its mission and opens the files itself: pictures and PDFs with its Read tool, Office files with Python.
- The chat shows your words, with the pictures as thumbnails and a chip for each document. Click one to open it.
- **Agents on other models** can't open files. They get text files pasted into the question, and pictures or documents are refused with a clear message.
- **Clean-up:** files no mission on the deck uses any more are deleted after a day.

**In reports:**
- Links can be clicked and open in a new tab.
- Pictures that a report names by their path (for example a QA screenshot `C:\…\shot.png`) show under the report in "Pictures in this report". The deck only shows a picture that the report itself names.

Not yet: attachments on "Send to…", in flow runs and in schedules.

## Teach your agents

Agents learn from your feedback, not only from what they notice by themselves.

- **Rate a report:** 👍 or 👎 under every finished report, in the chat and in the report sheet. 👎 opens the Teach box.
- **Teach…:** one thing the agent should do differently next time, written as a rule ("Keep the focus to five lines"). Lessons are 600 characters at most, 40 per agent.
- **Notes & lessons** (in the agent's profile, behind its face at the top):
  - its record of 👍 and 👎;
  - the lessons you taught, each with Remove;
  - the notes it keeps for itself, which you can open and read.
  - It also has **Tidy its notes now** and a **Tidy every Friday** switch, which adds a Friday schedule from 15:00, ten minutes apart per agent.

**How the feedback reaches the agent:**
- **An agent with `memory: user` in its file** keeps a notes folder in `~/.claude/agent-memory/<name>/`. The deck writes your ratings and lessons there as `deck-feedback.md`, and puts a line on top of its `MEMORY.md`. The agent reads both at the start of every run, however it was started. The deck puts the line back if the agent drops it.
- **An agent without notes** gets the lessons added to each mission the deck sends. The chat still shows only your words. For your own agents, "Give it a notes folder" adds the `memory: user` line.
- **An agent on another model** gets the lessons in its instructions with every question.

**Where it is kept:** everything is in `~/.claude/agent-deck/feedback.json`. The `deck-feedback.md` files are made from it, so don't edit them by hand.

The daily-update agent also compares its last draft with what you posted on the dashboard, and keeps what you changed in a note of its own.

## Fun touches

All of these live in `web/fun.js` and `web/fun.css`. They skip the motion when your system asks for reduced motion.

- **Stamps:** every finished report gets a rubber stamp with its verdict: PASS, NOTES, FAIL, BLOCKED, STOPPED and so on. Flow boxes get a small one too.
- **Paper planes:** a mission you send flies as a paper plane into the agent's face. On the flow board, a report flies along the arrow to the next step.
- **Boomerang:** when QA says FAIL in a flow with a loop, a boomerang flies back to the developer's box and knocks on it.
- **Reactions:** after a pass, the agent jumps and the agents at their desks clap. After a FAIL, a sweat drop.
- **Long missions:** a coffee mug after 20 minutes; a second mug and messy hair after an hour. A coin jar shows what the mission has cost so far, and glows when it is over $0.50.
- **Office:** in the left column, agents at work sit at desks; up to six of the rest relax on beanbags in the break room. Click any of them to open their chat.
- **Alarm clock:** the clock button rings when a schedule starts a mission.
- **Sky:** a strip of sky at the top follows the time of day: morning, day, evening and night.
- **Party:** type `party` in a search box.
- **Sounds:** off by default. The speaker button at the top left turns them on. They are made in the browser, so there are no sound files.

To try every effect with made-up agents, open `http://localhost:7331/samples/fun.html`.

## Built for many agents

- **Jump to any agent:** Ctrl+K, then type a few letters. The exact name comes first.
- **Search:** the box at the top left, or press `/`. Enter opens the best match.
- **Filters:** All, Yours, Project, Other models, one per category, and Working.
- **A to Z:** the letters beside a long list jump to that part of it.
- **Pinned, Working now, Recent:** at the top of the list, before A to Z.
- **Switch chats:** the up and down arrow keys.
- **Drafts:** a half-written mission stays with its agent, marked "Draft" in red.

Pinned agents, drafts, unread counts and past missions are kept in your browser, not on the server.

### Group agents by category

Add a `category` line to an agent file's frontmatter, and the deck adds a filter for it:

```
---
name: db-doctor
description: Finds slow queries and missing indexes.
category: Data
color: cyan
---
```

## Saving tokens

- **Flows pass reports on in short.** A report over 3,000 characters reaches the next step as its start and its "Hand-over" section (or its start and end, when it has none). The whole report is saved in `~/.claude/agent-deck/flow-reports/`, and the brief names the file, so the next agent opens it only if it needs more. Agents on other models can't open files, so they still get the whole report. The newest 300 files are kept.
- **`digest`, a tool for the agents** (`tools/digest.mjs`, no dependencies). Each start of the server copies it to `~/.claude/agent-deck/tools/`, where the agents' instructions point. It summarizes big data before an agent reads it: `logs` groups log lines into patterns with counts, `find` counts keyword hits per file and shows the matching lines, `json` picks fields from a JSON list, `diff` gives a git diff's stats and only the hunks that mention given words, and `text` gives a long document's size, headings and matching lines. Every command stops at a character budget. Run `node tools/digest.mjs` for its help.
- **More helper tools,** copied the same way:
  - `webtext.mjs <url> --words a,b` reads a web page as short text: title, headings and only the lines with the words (through the self-hosted Firecrawl at localhost:3002 when it runs, else a direct fetch).
  - `postcheck.mjs <platform> <draft>` checks a post, video or store-listing draft against the platform's limits (YouTube, Shorts, TikTok, Instagram, Facebook, LinkedIn, X, Google Play): lengths, what shows before "more", hashtag counts, Play policy-risk words.
  - `agent-check.mjs [agent]` checks that the programs, project folders, Python packages and local servers each agent relies on are on this PC, and says how to fix what is missing. It changes nothing.
- **Each agent's tools.** Every agent file has a "Your tools" section. The work-based agents also limit their Claude Code tools in the frontmatter (`tools:`, or `disallowedTools:` for `freelance-bd`, so it keeps whatever Upwork connector is connected). The deck keeps those lines when it changes an agent's model.
- **The agents' instructions** have a "Spend tokens wisely" section: measure before reading, ask `gh` and `git` for only the fields and lines needed, cut test output, read pages as text before screenshots, and give wide sweeps to a cheaper helper agent.
- **Each mission's tokens and cost** show on its card, so you can see what a change saved.

## Safety

- The server listens on this machine only (`127.0.0.1`).
- Every request needs a secret token. The server keeps it in `~/.claude/agent-deck/bridge.json`, outside this folder. Other websites cannot read it or send missions.
- The panel in the app only talks to a `localhost` address, whatever that file says.
- On disk, in `~/.claude/agent-deck`: the token, your flows (`flows.json`), your schedules (`schedules.json`), the history of missions, reports and flow runs (`history.json`), your ratings and lessons (`feedback.json`), the files you attach (`uploads/`), and backups of agent files you edited here (`backups/`). Nothing leaves this machine.
- Attachments: only the file types listed above, never HTML or SVG, which could run script when opened from the deck. The deck shows a picture from a report only when that report names its path.
- The deck writes into an agent's notes folder (`~/.claude/agent-memory/<name>/`) only its own `deck-feedback.md` and that file's line in `MEMORY.md`. It reads the other notes there but never changes them.
- The deck can change your own agent files (`~/.claude/agents`): only the `model:` and `effort:` lines from the menus, or the whole file from the editor, after a backup. Project agents' files are never changed.
- API keys for agents on other models are read from your environment or from `~/.claude/agent-deck/keys.env`, and are only sent to that agent's own provider. Only names ending in `KEY` are read.
- The page loads its font from Google Fonts. Without a connection it falls back to the system font.

## Folders

| Folder | What it is |
|---|---|
| `hooks/` | The panel in the Claude app (`register.tsx`), the characters (`art.js`), the shared roster and quick missions (`roster.js`) |
| `server/` | The local server for the browser page (`server.js`, no dependencies) |
| `web/` | The browser page (`index.html`, `deck.css`, `deck.js`), the flows board (`flows.js`, `flows.css`), the fun touches (`fun.js`, `fun.css`), ratings and lessons (`learn.js`, `learn.css`), attachments (`attach.js`, `attach.css`), jokes and comic scenes |
| `tools/` | Helper tools for the agents, copied to `~/.claude/agent-deck/tools/` on start (`digest`, `webtext`, `postcheck`, `agent-check`) |
| `samples/` | Design samples with made-up agents: the page's first design (open `a-chat.html` from disk) and the fun effects (`/samples/fun.html` on the running server) |
| `tests/` | Tests for the panel |
| `types/` | The panel's state types |

## Add quick missions for an agent

Edit `MISSIONS` in `hooks/roster.js`. Both the panel and the browser page read it. For example, the `pm` agent has "Thread to tickets", "Errors to tickets" and "Create the drafts".

Your own agents are found by themselves: any `.md` file in `~/.claude/agents` (and in the open project's `.claude/agents`) shows up on the roster.

## Check your changes

The `claude` command on the PATH may be too old for this. Use the one that ships with the Claude app:

```
<claude from the app> plugin validate C:\projects\agent-deck
<claude from the app> plugin test C:\projects\agent-deck
```

The end-to-end tests run against a throwaway copy of the deck. It has its own port, its own home folder, a copy of test agent files, a fake model API, and a stand-in for the panel. They never touch the real deck or your agents.

```
npm run test:e2e              (all suites: stop, flows, models, more, learn, files)
npm run test:e2e -- flows     (only the suites you name)
```

They live in `tests/e2e/`.

To click through the page by hand without touching your real agents, run a second server with its own home and a copy of the agent files:

```
DECK_PORT=7341 DECK_HOME=<an empty folder> DECK_AGENTS_DIR=<a copy of your agents> node server/server.js
```
