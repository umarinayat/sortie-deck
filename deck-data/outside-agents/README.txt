Agents on other models
======================

Every .md file in this folder is an agent that runs on a model other than Claude.
The Sortie server (in the agent-deck folder) calls that model's API itself, so these agents
show up in the browser deck at http://localhost:7331 with a small badge naming their provider.

What they can do: write answers (Markdown). Follow-ups in the same chat include their last few answers.
What they can't do: read files, run commands, use the browser, Jira or any other tool.

To add one:
  1. Copy one of the .example files below and drop ".example" from the name.
  2. Edit the name, description and the instructions under the second "---".
  3. Put the API key in keys.env in the folder above this one (never in the agent file):
       %USERPROFILE%\.claude\agent-deck\keys.env
     one line per key, for example:
       DEEPSEEK_API_KEY=sk-...
  4. Restart the deck server so it reads the key (Ctrl+C in its terminal, then npm start).

Fields:
  provider     deepseek, openrouter, ollama or openai. Anything else needs base_url.
  model        the provider's model name, for example deepseek-chat or llama3.2
  base_url     optional: any OpenAI-style API, for example http://127.0.0.1:1234/v1 for LM Studio
  api_key_env  optional: the key's name in keys.env. Defaults to DEEPSEEK_API_KEY, OPENROUTER_API_KEY or OPENAI_API_KEY.
               It must end in KEY. Ollama needs none.
  temperature  optional, for example 0.3
  category     optional: groups agents on the deck, for example Docs
  color        optional: red, blue, green, yellow, purple, orange, pink or cyan

Before you send work: whatever you type, plus the agent's instructions and its earlier answers in that chat,
goes to that provider. Keep company code and data out of providers your company has not approved.
A local model through Ollama keeps everything on this PC.
