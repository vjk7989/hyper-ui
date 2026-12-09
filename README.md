<div align="center">
<img width="128" alt="Hyper UI" src="assets/brand/icon.svg">
<h3 align="center">Hyper UI</h3>
  <p align="center">
    <strong>The developer tool for Designers</strong>
    <br />
    Hyper UI is a free, local-first editor where designers craft exceptional experiences in code
  </p>
</div>

## Install

Windows (PowerShell):

```powershell
irm https://raw.githubusercontent.com/vjk7989/hyper-ui/main/install.ps1 | iex
```

macOS (Terminal):

```bash
curl -fsSL https://raw.githubusercontent.com/vjk7989/hyper-ui/main/install.sh | bash
```

Prefer to download it yourself? Get the latest build from the [Releases page](https://github.com/vjk7989/hyper-ui/releases/latest).

Builds are unsigned, so Windows or macOS may warn about an unknown developer. The macOS script clears that block for you. If you install by hand on a Mac, run `xattr -dr com.apple.quarantine "/Applications/Hyper UI.app"` before the first launch.

# An Open-Source, Visual-First Canvas for Code

Craft websites, prototypes, and designs with AI on a canvas built for creative work. See
your real app running live, shape it visually, and let your own agent write the code. An
open-source alternative to Figma, V0, Replit Agent, Base 44, Webflow, etc.

## Why Hyper UI

- 🎨 **Built for design.** Hyper UI is the open-source developer tool for designers. You see your real app running live on a canvas, explore ideas side by side, and shape the interface visually instead of from a terminal. Design apps, websites, posters, graphics, and more with your local fonts and assets. 
- 🤖 **Bring your own agent.** We don't ship our own model. Connect the Claude Code or ChatGPT/Codex account you already have, and that agent does the work inside your project. Plug in more tools through MCP connectors to bring all of the context you need to your creative workflow. Work on multiple design tasks at once across repos and pages.
- 📁 **Works on your real repo.** Hyper UI opens any Git repository on your machine and runs your own dev server, so what you design is your actual product, not a mockup that someone has to rebuild later.
- 🖥️ **A desktop app, local-first.** Hyper UI runs on your computer. Your code stays on your computer, and the build needs no account, cloud keys, or `.env` file.
- 📤 **Share what you make.** Export artifacts as self-contained HTML, PNG, JPEG, or PDF to hand off, review, or post.
- 🧡 **Open source.** Apache 2.0. Read it, fork it, and customize it yourself (we'd love to hear how you customize it!)

## What you can do with Hyper UI

- [x] Design on your real codebase
  - [x] Live app on an infinite canvas
  - [x] Mobile, tablet, and desktop frames side by side
  - [x] Safe worktree copy, so your folder is never touched
  - [x] Parallel projects as tabs
- [x] Design with your own agent
  - [x] Bring your own Claude Code or ChatGPT/Codex plan
  - [x] Ask about any element on the canvas
  - [x] Agent arranges the canvas for you (variations, states, flows)
  - [x] Reference images on the canvas
- [x] Sketch and share
  - [x] Artifacts for quick HTML sketches outside your repo
  - [x] Export to HTML, PDF, PNG, and JPEG
- [x] Ship it
  - [x] Import a GitHub repo
  - [x] Start entirely new codebases from scratch
  - [x] One-press pull requests, from checks to merge

## Getting Started

Build from source: [SOURCE_BUILD.md](SOURCE_BUILD.md) covers building and running Hyper UI on a Mac. No account or cloud keys needed.

## How it works

1. **Open a project.** Point Hyper UI at any Git repository on your computer, or import one. Your code stays where it is.
2. **Hyper UI runs your app.** It starts your own dev server locally, the same way you would from a terminal.
3. **See it live on a canvas.** Your running app appears in frames on an open canvas, so you can look at pages, sizes, and ideas side by side.
4. **Design with your agent.** Describe what you want in chat. Hyper UI hands the request to the Claude Code or ChatGPT/Codex account you connected, and that agent edits the real files in your repo.
5. **Watch it update.** Changes show up on the canvas as your dev server reloads, and Git keeps track of everything that changed.
6. **Share the result.** Export artifacts as self-contained HTML, PNG, JPEG, or PDF.

Because Hyper UI runs your project with its own tooling, it works with all web frameworks or languages your dev server already supports.

## An example workflow

1. Start a new empty project by clicking the "New Draft" button in the upper left corner of the projects page.
2. Use the input box in the lower right corner of the screen to write what you'd like to be designed in Hyper UI.
3. Answer clarifying questions from the agent, and wait for it to build
4. Click to select individual frames for context in follow-up prompts, or double-click on a specific element to use the inline chat and guide the AI to edit that specific element.
5. Prompt more ideas on one or multiple designs until you're ready to share your work with a colleague.
6. Select the frame you'd like to share, and ask the agent to convert it into an Artifact for exporting.
7. Export the artifact as HTML/CSS or as a PNG using the export button in the upper right corner of the frame. 
8. Paste the exported artifact in Slack, email, or any messaging tool. 


## Our Tech Stack

| Layer | Stack |
|---|---|
| Desktop | [Electron](https://www.electronjs.org/) · [React 19](https://react.dev/) · [Astryx](https://astryx.atmeta.com/) (Design system)· [React Flow](https://reactflow.dev/) · [Zustand](https://zustand.docs.pmnd.rs/) · [CodeMirror](https://codemirror.net/) |
| Your project | [Git](https://git-scm.com/) for working directly on your repo · [node-pty](https://github.com/microsoft/node-pty) for running your dev server and shells |
| Tooling | [Bun](https://bun.sh/) · [Turborepo](https://turbo.build/) |
| Export | HTML · PNG & JPEG ([Electron capturePage](https://www.electronjs.org/docs/latest/api/web-contents#contentscapturepagerect-opts)) · PDF ([Electron printToPDF](https://www.electronjs.org/docs/latest/api/web-contents#contentsprinttopdfoptions)) & [pdf-lib](https://pdf-lib.js.org/) |


## Contributing

If you have a suggestion that would make this better, please fork the repo and
create a pull request. You can also browse [open issues](https://github.com/vjk7989/hyper-ui/issues).

See the [CONTRIBUTING.md](CONTRIBUTING.md) for instructions and code of conduct.

To report a security issue, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## Links

- Pavii: [https://pavii.tech](https://pavii.tech)
- Hyper 0x: [https://hyper0x.org](https://hyper0x.org)
- Buckleson: [https://buckleson.com](https://buckleson.com)
- Repository: [https://github.com/vjk7989/hyper-ui](https://github.com/vjk7989/hyper-ui)
- Contact: [info@pavii.tech](mailto:info@pavii.tech)

## Usage data

Telemetry is off by default. A build includes it only when built with `STUDIO_TELEMETRY=1`.

## License

Hyper UI is distributed under the Apache 2.0 License. See [LICENSE](LICENSE) for details.

Hyper UI is a modified version of [Onlook](https://github.com/onlook-dev/onlook), licensed under Apache-2.0, and credits Onlook upstream. See [NOTICE](NOTICE) for the modification notice and third-party notices.

The license covers source code, not every asset in this repository. See [ASSETS.md](ASSETS.md) for what is covered and what is still to be replaced.
