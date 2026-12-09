<div align="center">

<img src="https://github.com/vjk7989/hyper-ui/releases/download/v2.2.2/hyper-ui-icon.png" width="96" alt="Hyper UI">

# Hyper UI

**Design on your real code. Let your own AI build it.**

[![Latest release](https://img.shields.io/github/v/release/vjk7989/hyper-ui?color=7c3aed)](https://github.com/vjk7989/hyper-ui/releases/latest)
[![License](https://img.shields.io/github/license/vjk7989/hyper-ui?color=7c3aed)](LICENSE)
![Platforms](https://img.shields.io/badge/platforms-Windows%20%7C%20macOS%20%7C%20Linux-8b5cf6)
[![Downloads](https://img.shields.io/github/downloads/vjk7989/hyper-ui/total?color=7c3aed)](https://github.com/vjk7989/hyper-ui/releases)

[Download](https://github.com/vjk7989/hyper-ui/releases/latest) · [Install](#install) · [Features](#features) · [Build from source](#build-from-source)

</div>

Hyper UI is a free, open-source desktop app for designing on your real code. Your running web app appears on an infinite canvas of live Frames. You arrange and compare them, and your own AI coding agent writes the code.

[![Watch the launch video](https://github.com/vjk7989/hyper-ui/releases/download/v2.2.2/hyper-ui-launch-preview.gif)](https://github.com/vjk7989/hyper-ui/releases/download/v2.2.2/hyper-ui-launch.mp4)

*Click to watch the launch video, or see [the 30-second film](https://github.com/vjk7989/hyper-ui/releases/download/v2.2.2/hyper-ui-launch-film.mp4).*

## Install

Windows (PowerShell):

```powershell
irm https://raw.githubusercontent.com/vjk7989/hyper-ui/main/install.ps1 | iex
```

macOS (Terminal):

```bash
curl -fsSL https://raw.githubusercontent.com/vjk7989/hyper-ui/main/install.sh | bash
```

Or download an installer from the [latest release](https://github.com/vjk7989/hyper-ui/releases/latest):

| OS | Chip | File |
|---|---|---|
| Windows | Intel / AMD (x64) | `Hyper.UI-<version>-x64.exe` |
| Windows | ARM | `Hyper.UI-<version>-arm64.exe` |
| macOS | Apple silicon | `Hyper.UI-<version>-arm64.dmg` |
| macOS | Intel | `Hyper.UI-<version>-x64.dmg` |
| Linux | x64 | `Hyper.UI-<version>-x86_64.AppImage` or `Hyper.UI-<version>-amd64.deb` |
| Linux | ARM | `Hyper.UI-<version>-arm64.AppImage` or `Hyper.UI-<version>-arm64.deb` |

Builds are unsigned, so your system may warn about an unknown developer.

- **Windows:** in SmartScreen, choose **More info**, then **Run anyway**.
- **macOS:** the install script clears the block for you. If you install by hand, run this before the first launch:

  ```bash
  xattr -dr com.apple.quarantine "/Applications/Hyper UI.app"
  ```

## Features

### A live canvas of your running app

Hyper UI runs your own dev server and shows the app in live Frames on an infinite canvas. Put mobile, tablet and desktop sizes side by side, compare ideas, and edit any of them.

<img src="https://github.com/vjk7989/hyper-ui/releases/download/v2.2.2/screenshot-canvas.png" width="100%" alt="The Hyper UI canvas with a live Frame and the chat panel">

### Bring your own AI

Sign in with a Claude or ChatGPT subscription, or use a coding agent already on your computer. Hyper UI detects the ones it supports. You can also paste an API key.

<img src="https://github.com/vjk7989/hyper-ui/releases/download/v2.2.2/screenshot-agents.png" width="100%" alt="The agent picker with subscriptions, detected CLIs and API keys">

### Start build

One click in chat. The agent studies the designs on your canvas and recommends a tech stack for your use case. It waits for you to confirm, then builds the working app and shows it running next to your designs.

<img src="https://github.com/vjk7989/hyper-ui/releases/download/v2.2.2/screenshot-start-build.png" width="100%" alt="The chat menu with Start build">

### Test your connection

Settings → Coding agents lists the agents Hyper UI found on your computer. Press Test to check that one works before you rely on it.

<img src="https://github.com/vjk7989/hyper-ui/releases/download/v2.2.2/screenshot-settings.png" width="100%" alt="Settings, Coding agents, with Test buttons">

### Use your own AI from the first run

Onboarding asks which AI you want to use and connects it. No Hyper UI account is needed.

<img src="https://github.com/vjk7989/hyper-ui/releases/download/v2.2.2/screenshot-onboarding.png" width="100%" alt="First run: use your own AI">

### Agents can drive Hyper UI

A built-in MCP tool and a command-line helper let a coding agent click buttons, type, read the screen, take screenshots and read errors.

```bash
node "%APPDATA%\Hyper UI\hyperui-cli.mjs" snapshot
```

See [apps/studio/src/main/mcp/README.md](apps/studio/src/main/mcp/README.md) for setup.

### Also

- Artifacts for quick HTML sketches outside your repo, exported as HTML, PNG, JPEG or PDF.
- Parallel projects as tabs.
- Import a GitHub repo, or start a new codebase from scratch.

## How it works

Hyper UI is an Electron app with three parts, each with one job.

1. **Main** is the background process. It is the only part that touches files, programs and the network.
2. **The renderer** draws the screens. It asks main for anything outside itself through a fixed bridge.
3. **Frames** run your own app. Hyper UI's script inside a Frame draws outlines and reads the page, and talks only to the renderer.

Your agent works in a git worktree copy of your folder, never in your original folder. Hyper UI refuses to start an agent anywhere that is not a registered worktree.

## Supported agents

| Kind | Options |
|---|---|
| Subscriptions | Claude, ChatGPT |
| Coding agents on your computer | Claude Code, Codex, Gemini CLI, Kimi, Qwen Code, OpenCode, Copilot, Pi |
| API keys | Anthropic, OpenAI, Gemini, any Anthropic-compatible or OpenAI-compatible endpoint |

## Build from source

You need Git, [Node.js](https://nodejs.org) 24 or later and [Bun](https://bun.sh) 1.4.2 or newer. No account, cloud keys or `.env` file is needed.

```bash
git clone https://github.com/vjk7989/hyper-ui.git
cd hyper-ui
bun install
bun dev
```

| Command | What it does |
|---|---|
| `bun dev` | Dev server and Electron window with hot reload |
| `bun run build` | Production build |
| `bun run verify` | Every check a pull request must pass |
| `bun run test` | Unit and pty tests |
| `bun run build:windows` | Windows installer |
| `bun run build:dmg` | macOS installers |
| `bun run build:linux` | Linux AppImage and deb |

[SOURCE_BUILD.md](SOURCE_BUILD.md) has the full macOS walkthrough.

## Tech stack

| Layer | Stack |
|---|---|
| Desktop | [Electron](https://www.electronjs.org/) · [React 19](https://react.dev/) · [Astryx](https://astryx.atmeta.com/) · [React Flow](https://reactflow.dev/) · [Zustand](https://zustand.docs.pmnd.rs/) · [CodeMirror](https://codemirror.net/) |
| Your project | [Git](https://git-scm.com/) worktrees · [node-pty](https://github.com/microsoft/node-pty) for your dev server and shells |
| Tooling | [Bun](https://bun.sh/) · [Turborepo](https://turbo.build/) |
| Export | HTML · PNG and JPEG ([capturePage](https://www.electronjs.org/docs/latest/api/web-contents#contentscapturepagerect-opts)) · PDF ([printToPDF](https://www.electronjs.org/docs/latest/api/web-contents#contentsprinttopdfoptions), [pdf-lib](https://pdf-lib.js.org/)) |

## Contributing

Fork the repo and open a pull request, or browse [open issues](https://github.com/vjk7989/hyper-ui/issues). See [CONTRIBUTING.md](CONTRIBUTING.md) for instructions and the code of conduct.

To report a security issue, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## Privacy and usage data

Hyper UI runs on your computer, and your code stays there. Telemetry is off by default. A build includes it only when built with `STUDIO_TELEMETRY=1`.

## License

Hyper UI is distributed under the Apache 2.0 License. See [LICENSE](LICENSE) and [NOTICE](NOTICE).

## Credits

Made by [Buckleson](https://buckleson.com), [Hyper 0x](https://hyper0x.org) and [Pavii](https://pavii.tech) · [info@pavii.tech](mailto:info@pavii.tech) · © 2026
