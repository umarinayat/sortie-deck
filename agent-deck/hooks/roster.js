// The roster's fixed parts, shared by the panel in the Claude app, the local server and the
// browser page: the color words, the built-in agent types, the quick missions, and the reader
// of an agent file's frontmatter. Plain JavaScript with no imports, so all three can load it.

// The color word in an agent file, as a friendly body color.
export const COLORS = {
  red: '#ff6b6b',
  blue: '#4dabf7',
  green: '#69db7c',
  yellow: '#ffd43b',
  purple: '#b197fc',
  orange: '#ffa94d',
  pink: '#f783ac',
  cyan: '#3bc9db',
}

// The agent types Claude Code ships, which no file declares.
export const BUILT_INS = [
  {
    name: 'general-purpose',
    description: 'All-rounder for research, code search and multi-step tasks.',
    source: 'built-in',
    color: '#b197fc',
  },
  {
    name: 'Explore',
    description: 'Fast read-only search across the codebase. It finds things and changes nothing.',
    source: 'built-in',
    color: '#4dabf7',
  },
  {
    name: 'Plan',
    description: 'Software architect. Designs a step-by-step plan for a change.',
    source: 'built-in',
    color: '#ffd43b',
  },
  {
    name: 'claude-code-guide',
    description: 'Answers questions about Claude Code, the Agent SDK and the Claude API.',
    source: 'built-in',
    color: '#69db7c',
  },
]

// The Claude models an agent can run on: the alias its file's `model:` line takes, and how it
// compares. Prices are the API list price per million tokens, in / out (Nov 2026). An empty id
// leaves the line out, so the agent runs on whatever model the Claude session uses.
export const MODELS = [
  { id: '', label: "The session's model", short: 'Session', tag: 'same as Claude', note: 'follows the model your Claude session is on', price: '' },
  { id: 'haiku', label: 'Haiku 5.5', short: 'Haiku', tag: 'cheapest', note: 'cheapest and fastest, for light work', price: '$0.10 / $0.50' },
  { id: 'sonnet', label: 'Sonnet 5.5', short: 'Sonnet', tag: 'balanced', note: 'balanced, for everyday work', price: '$2 / $10' },
  { id: 'opus', label: 'Opus 5.5', short: 'Opus', tag: 'strong', note: 'strong, for hard coding and testing', price: '$4 / $20' },
  { id: 'fable', label: 'Fable 5.2', short: 'Fable', tag: 'most capable', note: 'most capable, costs the most', price: '$8 / $40' },
]

// How hard an agent thinks before it answers: its file's `effort:` line. Lower effort means fewer,
// shorter steps and fewer tokens. An empty id leaves the line out: the model's own default.
export const EFFORTS = [
  { id: '', label: 'Default', note: "the model's own default" },
  { id: 'low', label: 'Low', note: 'quick and cheap, for simple jobs' },
  { id: 'medium', label: 'Medium', note: 'a balance of care and cost' },
  { id: 'high', label: 'High', note: 'careful, for most real work' },
  { id: 'xhigh', label: 'Extra high', note: 'very careful, for hard coding' },
  { id: 'max', label: 'Max', note: 'the most thought; costs the most' },
]

// One press fills the mission box. A text that ends in a space waits for the rest.
export const MISSIONS = {
  pm: [
    { label: 'Thread to tickets', text: 'Read this chat thread or report and draft a ticket for each separate problem: ' },
    { label: 'Errors to tickets', text: 'Check production errors for the last 24 hours and draft tickets for anything new: ' },
    { label: 'Create the drafts', text: 'Create these drafted tickets in the tracker: ' },
  ],
  'daily-update': [
    { label: 'Start of day (draft)', text: "Draft today's start-of-day focus." },
    { label: 'End of day (draft)', text: "Draft today's end-of-day summary." },
    { label: 'Post start of day', text: "Post the start of day: draft today's focus and post it where my updates go." },
    { label: 'Post end of day', text: "Post the end of day: draft today's summary and post it where my updates go." },
  ],
  dev: [
    { label: 'Implement a ticket', text: 'Implement this ticket: ' },
    { label: 'Fix a bug ticket', text: 'Fix the bug in this ticket: ' },
    { label: 'Commit it', text: 'Commit the staged change with the proposed message.' },
    { label: 'Push + open PR', text: 'Push the branch and open the pull request into the base branch.' },
  ],
  'pr-reviewer': [
    { label: 'Review a PR', text: 'Review this pull request against its ticket and list your suggestions: ' },
    { label: 'Review a branch', text: 'Review the changes on this branch against the main branch: ' },
    { label: 'Review again', text: 'Review the pull request again after the new commits, and check each earlier finding: ' },
    { label: 'Post the comments', text: 'Post the review comments you drafted on the pull request.' },
  ],
  'senior-qa': [
    { label: 'Test a PR', text: 'Test this pull request against its ticket: ' },
    { label: 'Short regression', text: 'Run a short regression of the integration branch against production: ' },
    { label: 'Full regression', text: 'Run a full regression of the integration branch against production: ' },
    {
      label: 'Prod check',
      text: 'Check production after the latest deploy: regression of the new build, then a read-only look at live telemetry.',
    },
  ],
  'video-producer': [
    { label: 'Video ideas', text: 'Give me ranked video ideas for this channel, each with a title, hook and thumbnail idea: ' },
    { label: 'Titles + thumbnails', text: 'Write three titles and three thumbnail briefs for an A/B test of this video: ' },
    { label: 'Write the script', text: "Write the script for this video in the channel's format: " },
    { label: 'Upload pack', text: 'Prepare the upload pack (title, description, tags, chapters, end screen, A/B variants) for: ' },
    { label: 'How is it doing', text: 'Read the channel numbers for the latest videos and tell me what to change: ' },
  ],
  'store-optimizer': [
    { label: 'Audit the listing', text: 'Audit the Play Store listing and ranks of this app and name the top three changes: ' },
    { label: 'Rewrite the listing', text: 'Rewrite the store listing of this app, old and new side by side: ' },
    { label: 'Plan an experiment', text: 'Plan one listing experiment for this app, with hypothesis and how long to run it: ' },
    { label: 'Read the experiment', text: 'Read the result of this listing experiment from the Play Console export: ' },
    { label: 'Release notes', text: 'Write release notes for the new version of this app from the commits since the last release: ' },
  ],
  'social-media': [
    { label: 'Cross-post this', text: 'Write the TikTok, Instagram and Facebook posts for this video: ' },
    { label: 'Week of posts', text: 'Plan a week of posts for this brand: ' },
    { label: 'LinkedIn post', text: 'Draft a LinkedIn post in my voice about this work: ' },
    { label: 'How is it doing', text: 'Read the numbers on each platform for this brand over the last two weeks: ' },
  ],
  'freelance-bd': [
    { label: 'Hunt jobs', text: 'Hunt new Upwork jobs that fit my real projects and draft a ranked proposal queue.' },
    { label: 'Proposal for a job', text: 'Write a proposal for this job from my real projects: ' },
    { label: 'Sync replies', text: 'Sync my Upwork proposal statuses and draft answers to any client replies.' },
    { label: 'Review leads', text: 'Review the lead tool output for this city or niche and tighten the best drafts: ' },
  ],
  'market-researcher': [
    { label: 'Is it worth it', text: 'Research whether this product or idea can make money, with sourced numbers and a verdict: ' },
    { label: 'Competitors', text: 'Map the top competitors in this niche, with prices and what they do well and badly: ' },
    { label: 'Prices + margins', text: 'Work out the selling price, landed cost, fees and margin for: ' },
    { label: 'Suppliers', text: 'Find suppliers for this product, with minimum orders, prices and lead times: ' },
  ],
  'general-purpose': [{ label: 'Research', text: 'Research this and report back: ' }],
  Explore: [{ label: 'Find code', text: 'Find where this is handled in the codebase: ' }],
  Plan: [{ label: 'Plan a change', text: 'Plan how to implement this: ' }],
  'claude-code-guide': [{ label: 'How do I', text: 'How do I ' }],
}

const unquote = raw => {
  const text = raw.trim()
  const first = text.charAt(0)
  const isQuoted = text.length > 1 && (first === '"' || first === "'") && text.endsWith(first)

  return isQuoted ? text.slice(1, -1) : text
}

// The kind of work an agent does, read from its name, description and category. It picks the
// agent's accessory, its jokes and the scene it plays while working.
const TOPICS = [
  ['testing', /\b(qa|tests?|tester|regress\w*|bugs?|smoke|flaky|i18n|accessib\w*)\b|testing/],
  ['data', /\b(db|sql|query|queries|data|schema|migrat\w*|index\w*|backup\w*|tables?)\b/],
  ['release', /\b(release\w*|changelog|deploy\w*|version|dependenc\w*|config)\b/],
  ['ops', /\b(logs?|incident\w*|cron|ops|telemetry|perf\w*|monitor\w*|biotime|uptime)\b/],
  ['docs', /\b(docs?|notes?|writ\w+|email\w*|summar\w*|stand-?up|onboard\w*|drafts?)\b/],
  ['code', /\b(review\w*|code|codes|coding|coders?|developers?|refactor\w*|security|ui|polish\w*|api)\b/],
  ['research', /\b(search\w*|explore|research\w*|find\w*|triag\w*|jira|tickets?|questions?)\b/],
]

export const topicOf = agent => {
  const hay = `${String(agent.name ?? '').replace(/[-_]/g, ' ')} ${agent.description ?? ''} ${agent.category ?? ''}`.toLowerCase()

  return TOPICS.find(([, pattern]) => pattern.test(hay))?.[0] ?? 'general'
}

// A `model:` value the deck understands: one of the aliases, or a full Claude model id. Anything
// else, `inherit` included, means the session's model.
export const modelOf = raw => {
  const value = String(raw ?? '').trim().toLowerCase()

  return MODELS.some(one => one.id === value && value !== '') || /^claude-[a-z0-9.-]{1,50}$/.test(value) ? value : ''
}

// An `effort:` value the deck understands, or empty for the model's default.
export const effortOf = raw => {
  const value = String(raw ?? '').trim().toLowerCase()

  return EFFORTS.some(one => one.id === value) ? value : ''
}

// An agent file's frontmatter, read for the fields the deck shows.
export const parseAgent = (text, source) => {
  const block = /^---\r?\n([\s\S]*?)\r?\n---/.exec(String(text))

  if (block === null) {
    return undefined
  }
  const fields = new Map()

  for (const line of (block[1] ?? '').split(/\r?\n/)) {
    const pair = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line)

    if (pair !== null) {
      fields.set(pair[1] ?? '', unquote(pair[2] ?? ''))
    }
  }
  const name = fields.get('name') ?? ''

  if (name === '') {
    return undefined
  }

  return {
    name,
    description: fields.get('description') ?? '',
    source,
    // No color in the file: left empty, and the face picks one from the name.
    color: COLORS[fields.get('color') ?? ''] ?? '',
    // Optional: a word that groups agents on the deck, such as Testing or Data.
    category: (fields.get('category') ?? '').slice(0, 40),
    // The Claude model the file names (an alias such as haiku, or a full id); empty: the session's.
    claudeModel: modelOf(fields.get('model') ?? ''),
    // How hard it thinks: low to max; empty: the model's default.
    claudeEffort: effortOf(fields.get('effort') ?? ''),
  }
}
