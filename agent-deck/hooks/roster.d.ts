import type { DeckAgent } from '../types'

/** One press of a quick mission: its button's words, and the text it puts in the mission box. */
export type Mission = { label: string; text: string }

/** An agent file's `color` word, as a friendly body color. */
export const COLORS: Record<string, string>
/** The agent types Claude Code ships. */
export const BUILT_INS: DeckAgent[]
/** Quick missions by agent name. */
export const MISSIONS: Record<string, Mission[]>
/** A Claude model an agent can run on: its alias (empty: the session's model) and how it compares. */
export type ModelChoice = { id: string; label: string; short: string; tag: string; note: string; price: string }
/** The models the deck offers, cheapest first after "same as the session". */
export const MODELS: ModelChoice[]
/** A `model:` value as the deck reads it: an alias, a full Claude model id, or empty. */
export function modelOf(raw: unknown): string
/** An effort level an agent can run at; empty: the model's default. */
export type EffortChoice = { id: string; label: string; note: string }
/** The effort levels the deck offers, lowest first after "default". */
export const EFFORTS: EffortChoice[]
/** An `effort:` value as the deck reads it, or empty. */
export function effortOf(raw: unknown): string
/** The kind of work an agent does: testing, data, release, ops, docs, code, research or general. */
export function topicOf(agent: { name: string; description?: string; category?: string }): string
/** Reads an agent file's frontmatter; undefined when it has none, or no name. */
export function parseAgent(text: string, source: DeckAgent['source']): DeckAgent | undefined
