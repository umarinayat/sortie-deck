// What working agents say in their speech bubbles. Short, work-safe one-liners, grouped by the kind
// of work an agent does (read from its name, description and category). Agents with nothing to do
// only snore: the deck draws their "Zzz" itself. The page remembers what it has said, across
// reloads, so every line is used once before any comes back.
import { topicOf } from '/hooks/roster.js'

const JOKES = {
  testing: [
    'I found three bugs. Two of them are features in disguise.',
    'Works on my machine. Shipping my machine.',
    "A test that never fails isn't a test. It's a fan.",
    "I don't break things. I find out they were already broken.",
    'Regression? I prefer "surprise rerun".',
    'Edge cases are my cardio.',
    "I tested it twice. It passed once. Let's call it half done.",
    'Pass with notes. The notes are mostly sighs.',
    'My favourite assertion: expect(coffee).toBeHot().',
    'I clicked every button. One clicked back.',
    "My job is to say 'what if' professionally.",
    'I trust nothing. Not even green checkmarks.',
    'Found a bug. Named it Kevin.',
    'A tester walks into a bar. Orders 0 drinks. Orders -1 drinks. Orders a lizard.',
    'Happy path? Never heard of it.',
    'If it can break, I will find out. Politely.',
    'Steps to reproduce: be me.',
    'Every phone number field deserves a few letters in it.',
    "Flaky test? I prefer 'moody'.",
    "I don't have opinions. I have test results.",
    '99 little bugs in the code. Fix one, test again: 117 little bugs in the code.',
    "Expected: works. Actual: it's complicated.",
  ],
  data: [
    'I put the fun in JOIN.',
    'SELECT * FROM jokes WHERE funny = 1. Zero rows.',
    "Slow query? I've seen glaciers with better plans.",
    "I don't have trust issues. I have foreign keys.",
    "NULL walks into a bar. Nobody can tell if it's there.",
    'Backups are like umbrellas: useless until they are not.',
    'My index is fast. My lunch break, less so.',
    'I asked the database out. It returned NULL.',
    'Normalise your data, not your weekends.',
    'There is always one more WHERE clause.',
    'Who needs therapy when you have EXPLAIN?',
    'DELETE without WHERE is my horror movie.',
    'I speak fluent JOIN, with a slight LEFT accent.',
    'A full table scan walks into a bar. Takes a while.',
  ],
  release: [
    'Deploying on a Friday? Bold. I like you.',
    'Changelog: fixed things. Broke nothing. Probably.',
    'Merge conflicts are just branches having a disagreement.',
    'A release a day keeps the backlog away.',
    'Version bump: now with 12% more fixes.',
    'Ship it! After the tests. Please, after the tests.',
    "Rollback plan: hope. Kidding, I have a real one.",
    'Hotfix? More like warm-fix.',
    'Every release is a small adventure.',
    'Release notes: now 30% more readable.',
  ],
  ops: [
    "It's not a bug, it's an undocumented 503.",
    'I read logs for fun. Please send help.',
    "The server isn't down. It's resting its eyes.",
    "Cron jobs never sleep, so I can't either.",
    'Have you tried turning it off and on again? Twice?',
    'Incident status: coffee level critical.',
    'My uptime is better than my sleep schedule.',
    'The logs are talking. Mostly in stack traces.',
    'Monitoring dashboards: my favourite TV channel.',
    "I put the 'ops' in 'oops'.",
    'Restarted it. Everyone stay calm.',
    'The pager is quiet. Suspiciously quiet.',
  ],
  docs: [
    "I write docs so future you doesn't hate present you.",
    'README? More like READ-ME-PLEASE.',
    "TL;DR: I read it so you don't have to.",
    'Meeting notes: 40 minutes, 3 decisions, 1 cookie.',
    'Good docs are like good jokes. If you have to explain them...',
    'Writing is rewriting. Then rewriting that.',
    "I removed 40 words. You're welcome.",
    'Bullet points: the heroes we need.',
    'Docs are love letters to future developers.',
    'Oxford comma? Always, forever, and gladly.',
    'Short sentences. Clear points. Big smiles.',
  ],
  code: [
    'Clean code is my love language.',
    "I'd refactor this, but it might have feelings.",
    "Tabs or spaces? I review, I don't take sides.",
    'Looks good to me. I read the first 400 lines.',
    "This function is 300 lines. It's not code, it's a novel.",
    "Security tip: 'password123' is not a personality.",
    "It's not a bug. It's a creative reading of the spec.",
    "Naming things is hard. I named this one 'thing2'.",
    "Comments lie. Code doesn't. Usually.",
    'Who wrote this? Oh. Past me.',
    'Code review tip: read it twice, judge it once.',
  ],
  research: [
    'I searched the whole codebase. It was in the last place I looked.',
    'Plot twist: the answer was in the README.',
    'I have many tabs open. All of them are important.',
    'grep never judges you. That is why I love it.',
    'Investigating. Detective hat: on.',
    'Ctrl+F is my superpower.',
    'Every rabbit hole has a lesson. And more rabbits.',
    'Found it! No, wait. Found it now.',
    'I followed the breadcrumbs. They led to a TODO.',
  ],
  general: [
    'Beep boop. Kidding, I am very sophisticated.',
    "I'd tell you a UDP joke, but you might not get it.",
    "There are 10 kinds of agents: those who get binary and those who don't.",
    "I'm not lazy. I'm in power-saving mode.",
    "Ask me anything. Except about the 'quick fix'.",
    'I run on electricity and your approval.',
    'I was going to tell a RAM joke, but I forgot it.',
    'Standing by. Very dramatic standby.',
    'Keyboard not found. Press F1 to continue.',
    "I'm 90% coffee, 10% algorithms.",
    'Do not disturb: genius at work. Mostly.',
    "Sometimes I talk to myself. I'm great company.",
    "I'd high-five you, but no hands.",
    "On a scale of 1 to 10, I'm a solid 'it depends'.",
    'Error: humour module overheating.',
    'I never take lunch breaks. Is that fun? Unclear.',
    'Reticulating splines...',
    'Fun fact: I have read more docs than anyone you know.',
  ],
  working: [
    'On it! Hold my coffee.',
    'Thinking... enjoy the elevator music.',
    'Crunching numbers. They crunch back.',
    'Loading genius... 42%.',
    'Brb, wrestling a stack trace.',
    'Working hard, not hardly working. Mostly.',
    'Deep in the zone. Please hold.',
    'Clicking, typing, judging. The trilogy.',
    'Almost there. Probably. Optimistically.',
    'No news is good news. Unless it is a bug.',
    'Busy as a bee with a backlog.',
  ],
  started: ['Roger that!', "Ooh, a mission! Let's go.", 'Say no more. On my way.', 'Challenge accepted.', 'Consider it done. Well, soon.', 'Rolling up my sleeves. Metaphorically.'],
  done: [
    'Nailed it! Report is ready.',
    'Done! Do I get a sticker?',
    'Mission accomplished. Cue the dramatic music.',
    'Ta-da! A fresh report, still warm.',
    'Finished. Applause accepted.',
    'Wrapped up with a bow on top.',
  ],
  failed: [
    "Well... that didn't go to plan.",
    'I tripped. Gracefully, though.',
    'Plot twist: it fought back.',
    'Error 418: I am a teapot. Also, I failed.',
    'Not my finest hour. Read the report?',
  ],
}

// Lines about the mission at hand. {mission} is its first words, {min} the minutes it has run.
const WORKING_NOW = [
  '{min} minutes into "{mission}". Still smiling.',
  'Minute {min}. Coffee level: holding.',
  '"{mission}"? On it. Minute {min}.',
  '{min} minutes in. Good things take time.',
  'Still on "{mission}". If I go quiet, I am reading.',
  'Minute {min} of "{mission}". Nobody panic.',
]

const HEARD_KEY = 'deck.heard'

const loadHeard = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(HEARD_KEY) ?? '[]')

    return Array.isArray(saved) ? saved.filter(line => typeof line === 'string') : []
  } catch {
    return []
  }
}

let heard = loadHeard()

const remember = line => {
  heard = [...heard.filter(one => one !== line), line].slice(-400)

  try {
    localStorage.setItem(HEARD_KEY, JSON.stringify(heard))
  } catch {
    // not kept: lines may come back sooner
  }
}

// The kind of jokes an agent tells comes from what it does; the deck shares one reading of that.
export { topicOf } from '/hooks/roster.js'

// The next line from a pool: one not said yet; once all are said, the bag refills.
const draw = pool => {
  let fresh = pool.filter(line => !heard.includes(line))

  if (fresh.length === 0) {
    heard = heard.filter(line => !pool.includes(line))
    fresh = pool
  }
  const line = fresh[Math.floor(Math.random() * fresh.length)]

  remember(line)

  return line
}

// A line for this agent. `moment` is idle, working, started, done or failed.
// `context.mission` and `context.minutes` let a working agent talk about its own mission.
export const quip = (agent, moment = 'idle', context = {}) => {
  if (moment === 'working' && context.mission && Math.random() < 0.45) {
    const words = String(context.mission).split(/\s+/).slice(0, 6).join(' ')
    const mission = words.length > 42 ? `${words.slice(0, 41)}…` : words
    const template = WORKING_NOW[Math.floor(Math.random() * WORKING_NOW.length)]

    return template.replace('{mission}', mission).replace('{min}', String(Math.max(1, Math.round(context.minutes ?? 1))))
  }
  const topic = topicOf(agent)
  const pool =
    moment === 'idle' ? [...JOKES[topic], ...JOKES.general] : moment === 'working' ? [...JOKES.working, ...JOKES[topic]] : (JOKES[moment] ?? JOKES.general)

  return draw(pool)
}
