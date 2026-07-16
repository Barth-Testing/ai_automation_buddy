# Playwright Buddy 🤖

Interactive Playwright test builder — describe actions in natural language, generate Playwright tests on the fly.

## How it works

1. You describe what to do (e.g. `open google.com`, `click "Login"`)
2. Playwright Buddy executes the action in a live browser and asks you to confirm
3. Each confirmed step is recorded
4. Run the full workflow or export it as a Playwright test file

## Commands

### Actions (natural language)
| Command | Example |
|---------|---------|
| `open <url>` / `go to <url>` | `open saucedemo.com` |
| `click <element>` | `click "Login"` |
| `type/fill <value> into <field>` | `type "admin" into "Username"` |
| `press <key>` | `press Enter` |
| `select <option> from <dropdown>` | `select "Option 1" from "Sort"` |
| `check/uncheck <element>` | `check "Remember me"` |
| `wait <n>` | `wait 3` |
| `verify/assert <text> is visible` | `assert "Welcome" is visible` |
| `scroll` / `scroll to <el>` | `scroll to "Footer"` |
| `screenshot` | `screenshot` |

### Session management
| Command | Alias | Description |
|---------|-------|-------------|
| `run` / `play` | — | Execute the recorded workflow in the browser |
| `show` / `test` | — | Display the generated Playwright test code |
| `save` | `save to <name>` | Save test to `sessions/<name>.spec.js` |
| `export` | — | Save with prompted filename |
| `list` / `steps` | — | List all recorded steps |
| `step <n>` | — | Show details of step n |
| `undo` / `back` | — | Remove the last step |
| `reset` / `clear` / `new` | — | Clear all steps and start fresh |

### Page inspection
| Command | Alias | Description |
|---------|-------|-------------|
| `elements` | `els`, `show elements` | List detected interactive page elements |
| `pageinfo` | `page` | Show current URL and page title |
| `status` | `s` | Show session status |

### System
| Command | Alias |
|---------|-------|
| `help` | `h`, `?` |
| `end` / `quit` | `exit`, `q` |

## AI model configuration

Configure the AI model in `config/buddy.json`:

```json
{
  "headless": false,
  "viewport": { "width": 1280, "height": 720 },
  "timeout": 30000,
  "slowMo": 100,
  "ai": {
    "enabled": true,
    "endpoint": "http://localhost:11434",
    "model": "gemma4:26b-a4b-it-qat",
    "timeout": 180000
  }
}
```

| Setting | Description |
|---------|-------------|
| `enabled` | Set to `false` to use rule-based interpretation only |
| `endpoint` | Ollama API endpoint (default: `http://localhost:11434`) |
| `model` | Any model served by your Ollama instance (e.g. `llama3.2`, `gemma3`, `mistral`) |
| `timeout` | AI request timeout in milliseconds |
| `headless` | `false` = visible browser (recommended), `true` = no GUI |
| `slowMo` | Delay between actions in ms (slower = more stable) |

The AI interprets natural language commands and generates Playwright code. Without AI, the tool falls back to rule-based matching.

## Project structure

```
├── cli.js               # Entry point + CLI loop
├── config/buddy.json    # Browser + AI configuration
├── sessions/            # Saved test files (*.spec.js) and HTML reports
└── src/
    ├── ai_client.js     # Ollama HTTP client for AI interpretation
    ├── analyzer.js      # Page element extraction + fuzzy matching
    ├── browser.js       # Playwright browser controller
    ├── generator.js     # Test code and HTML report generation
    ├── interpreter.js   # Natural language → step interpretation
    ├── runner.js        # Step-by-step execution with reporting
    └── session.js       # In-memory step session management
```
