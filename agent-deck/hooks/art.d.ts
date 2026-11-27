/** How a face looks: awake, working, pleased, let down, or asleep while nobody needs it. */
export type Mood = 'idle' | 'busy' | 'happy' | 'sad' | 'sleepy'

/** Friendly body colors for agents whose file names none. */
export const PALETTE: string[]
/** A steady number from a name, so the same agent always looks the same. */
export function hashOf(name: string): number
/** The agent's body color: its own when it is a plain hex, else one picked by its name. */
export function tint(name: string, color?: string): string
/** The faces' motion rules, for a page that draws many faces with `look.bare` and carries these once. */
export const FACE_CSS: string
/** One agent's face as an SVG document, drawn from its name. `look.ink` is the outline color. */
export function face(
  agent: { name: string; color?: string; description?: string; category?: string },
  mood?: Mood,
  look?: { ink?: string; bare?: boolean },
): string
