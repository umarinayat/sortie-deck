#!/usr/bin/env node
// postcheck: check a post, video or store-listing draft against the platform's limits before
// anyone pastes it: lengths, the part people see before "more", hashtag counts, tag totals.
//
//   node postcheck.mjs <platform> [file|-]
//
// The draft is plain text. A platform with several fields takes "# Field" headings, for example
//   # Title
//   ...
//   # Description
//   ...
//   # Tags
//   one, two, three
// Without headings the whole text is the main field (the caption, post or description).
// Exit code 1 when a hard limit is broken, so a script can stop on it.

import fs from 'node:fs'

// Limits as the platforms publish them (checked Nov 2026). `see` is roughly what shows before
// "more"; `tags` caps hashtags; `soft` is advice, not a rule.
const PLATFORMS = {
  youtube: {
    main: 'description',
    fields: {
      title: { max: 100, see: 70, soft: 'Front-load the hook; about 70 characters show in search.' },
      description: { max: 5000, see: 157, tags: 60, softTags: 3, soft: 'The first ~157 characters show above "more"; more than 60 hashtags makes YouTube ignore all of them.' },
      tags: { max: 500, list: true, soft: 'Tags count with their commas; a tag with a space counts its quotes too.' },
    },
  },
  shorts: {
    main: 'description',
    fields: {
      title: { max: 100, see: 40, soft: 'About 40 characters show on the Shorts player.' },
      description: { max: 5000, tags: 60, softTags: 3 },
    },
  },
  tiktok: { main: 'caption', fields: { caption: { max: 4000, see: 100, tags: 30, softTags: 5, soft: '3 to 5 specific hashtags beat many generic ones.' } } },
  instagram: { main: 'caption', fields: { caption: { max: 2200, see: 125, tags: 30, softTags: 5, soft: 'About 125 characters show before "more"; Instagram allows 30 hashtags but 3 to 5 work better.' } } },
  facebook: { main: 'post', fields: { post: { max: 63206, see: 125, softTags: 3, soft: 'Short posts do best; keep the point in the first line.' } } },
  linkedin: { main: 'post', fields: { post: { max: 3000, see: 210, softTags: 3, soft: 'About 210 characters show before "see more"; up to 3 hashtags.' } } },
  x: { main: 'post', fields: { post: { max: 280, url: 23, softTags: 2, soft: 'Each link counts as 23 characters.' } } },
  play: {
    main: 'full description',
    fields: {
      title: { max: 30, soft: 'The app name: no "best", "#1", prices or emoji (Play policy).' },
      'short description': { max: 80, soft: 'Shown on the listing; no calls to action like "download now".' },
      'full description': { max: 4000, soft: 'Repeat main keywords naturally a few times; no keyword lists.' },
      'release notes': { max: 500 },
    },
  },
}

const ALIASES = { yt: 'youtube', short: 'shorts', ig: 'instagram', fb: 'facebook', twitter: 'x', li: 'linkedin', playstore: 'play', 'google-play': 'play' }

const HELP = `postcheck: check a draft against a platform's limits.

  postcheck <platform> [file|-]

  platforms: ${Object.keys(PLATFORMS).join(', ')}
  Fields use "# Field" headings (youtube: Title, Description, Tags; play: Title, Short description,
  Full description, Release notes). No headings: the whole text is the main field.`

const length = (text, url) => {
  const counted = url ? text.replace(/https?:\/\/\S+/g, 'x'.repeat(url)) : text

  return [...counted].length
}

const BANNED_PLAY = /(\b(best|top|#1|no\.? ?1|free|sale|discount|download now|install now)\b|[\u{1F300}-\u{1FAFF}])/giu

const main = () => {
  const [rawPlatform, file] = process.argv.slice(2)
  const platform = ALIASES[String(rawPlatform ?? '').toLowerCase()] ?? String(rawPlatform ?? '').toLowerCase()
  const spec = PLATFORMS[platform]

  if (!spec) {
    console.log(HELP)
    process.exit(rawPlatform ? 1 : 0)
  }
  const text = fs.readFileSync(file && file !== '-' ? file : 0, 'utf8').replace(/\r\n/g, '\n')
  const fields = {}
  let current = spec.main

  for (const line of text.split('\n')) {
    const head = /^#\s+(.+?)\s*:?\s*$/.exec(line)
    const name = head?.[1].toLowerCase()

    if (name && spec.fields[name]) {
      current = name
      fields[current] ??= []
    } else {
      ;(fields[current] ??= []).push(line)
    }
  }

  const out = [`postcheck ${platform}`]
  let broken = 0

  for (const [name, rule] of Object.entries(spec.fields)) {
    const value = (fields[name] ?? []).join('\n').trim()

    if (!value) continue
    const n = length(value, rule.url)
    const notes = []

    if (n > rule.max) {
      broken += 1
      notes.push(`OVER by ${n - rule.max}`)
    }
    if (rule.see && n > rule.see) notes.push(`seen before "more": "${[...value].slice(0, rule.see).join('').replace(/\n/g, ' ')}…"`)
    const tags = value.match(/(^|\s)#[\p{L}\p{N}_]+/gu) ?? []

    if (rule.tags && tags.length > rule.tags) {
      broken += 1
      notes.push(`${tags.length} hashtags, over the limit of ${rule.tags}`)
    } else if (rule.softTags && tags.length > rule.softTags) notes.push(`${tags.length} hashtags (advice: up to ${rule.softTags})`)
    if (rule.list) {
      const items = value.split(/[,\n]/).map(t => t.trim()).filter(Boolean)
      const total = items.reduce((sum, t) => sum + [...t].length + (t.includes(' ') ? 2 : 0), 0) + Math.max(0, items.length - 1)

      notes.push(`${items.length} tags, ${total} of ${rule.max} counted characters`)
      if (total > rule.max) broken += 1
    }
    if (platform === 'play' && name !== 'release notes') {
      const bad = [...new Set((value.match(BANNED_PLAY) ?? []).map(w => w.toLowerCase()))]

      if (bad.length) notes.push(`policy risk words: ${bad.join(', ')}`)
    }
    out.push(`\n${name}: ${n} / ${rule.max}${n > rule.max ? '  ✗' : '  ✓'}`)
    for (const note of notes) out.push(`  - ${note}`)
    if (rule.soft) out.push(`  · ${rule.soft}`)
  }

  const unknown = Object.keys(fields).filter(name => !spec.fields[name] && fields[name].join('').trim())

  if (out.length === 1) out.push('Nothing to check: the draft is empty.')
  if (unknown.length) out.push(`\nIgnored: ${unknown.join(', ')}`)
  out.push(broken ? `\n${broken} hard limit(s) broken.` : '\nWithin every hard limit.')
  console.log(out.join('\n'))
  process.exit(broken ? 1 : 0)
}

main()
