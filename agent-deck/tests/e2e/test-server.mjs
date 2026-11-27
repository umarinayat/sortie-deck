// A test copy of the deck server: its own port, its own home (token, history, flows) and a copy of
// the agent files, all given by run.mjs, so the real deck and its panel never see it.
process.env.DECK_PORT ??= '7341'

if (!process.env.DECK_HOME || !process.env.DECK_AGENTS_DIR) {
  throw new Error('Start the test server through tests/e2e/run.mjs.')
}
await import('../../server/server.js')
