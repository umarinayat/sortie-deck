/** One agent on the roster: a definition file's, or one Claude Code ships. */
export type DeckAgent = {
  name: string
  description: string
  source: 'user' | 'project' | 'built-in'
  color: string
  /** A word from the agent file that groups agents on the deck; empty when it names none. */
  category?: string
  /** The Claude model its file names (alias or full id); empty when it runs on the session's model. */
  claudeModel?: string
  /** Its file's effort level (low to max); empty for the model's default. */
  claudeEffort?: string
}

/** One mission in the session, as `$.agent.list()` last told it. */
export type DeckOp = {
  id: string
  type: string
  description: string
  status: string
  label: string
  startTime: number
  /** Tokens it has used so far, all kinds counted. */
  tokens?: number
  /** Its estimated cost so far, in US dollars, as /cost counts it. */
  cost?: number
  /** The model it runs on, as the app names it. */
  model?: string
  /** Its effort level, when it has one of its own. */
  effort?: string
}

/** What the deck itself remembers: the agent picked, the mission drafted, the browser link, the roster's filter. */
export type DeckView = {
  selected: string
  draft: string
  isLinked: boolean
  filter: string
  isExpanded: boolean
}

declare module 'claude-code' {
  interface PluginState {
    'agent-deck': {
      agents: Shaped<DeckAgent[]>
      ops: Shaped<DeckOp[]>
      view: Shaped<DeckView>
    }
  }
}
