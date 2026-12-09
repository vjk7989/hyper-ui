# Build Hyper UI on a Mac

Hyper UI runs locally without an account, email address, cloud keys or `.env` file. To chat, connect your own Claude Code or Codex account during setup. Those providers have their own account and subscription requirements.

## Prerequisites

- macOS on Apple silicon or Intel.
- Xcode Command Line Tools: run `xcode-select --install` if they aren’t installed.
- Git, Node.js 24 and Bun 1.4.2 or newer on `PATH`. The repository pins 1.4.2 for reproducible checks; newer Bun versions can also build it. Node is needed by packaging tools even though Bun runs the build scripts.
- Internet access to download dependencies and connect your coding agent.

Check your tools with `git --version`, `node --version` and `bun --version`.

If compiling a native dependency reports `unknown architecture arm64e.x1` in a Mac SDK, point the build at a compatible installed SDK before installing or packaging, for example:

```sh
export SDKROOT=/Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk
```

Use that path only if that SDK is installed; otherwise install compatible Xcode Command Line Tools.

## Clone, install and open

```sh
git clone https://github.com/vjk7989/hyper-ui.git
cd hyper-ui
bun install --frozen-lockfile --cpu='*'
bun run build
bun dev
```

The install includes both Mac architectures for packaging. The build needs no keys; leave `STUDIO_CLOUD_BUILD` unset. Every checkout, including a Git worktree, needs its own dependency install.

Installing Electron and rebuilding native dependencies can take several minutes. Add `--verbose` to see their progress or to troubleshoot.

On first launch, setup asks you to connect Claude Code or Codex and create a Project.

## Package an app

```sh
bun run build:dmg
```

This builds both Mac architectures and creates `Hyper UI` apps, DMGs and ZIPs under `release/`. It needs no signing credentials. Without a Developer ID, the result is for your own Mac, not a trusted download for other people. To build app bundles without installers, use `bun run build:dmg --dir`.

Allow about 2.3 GB for `release/` in addition to the checkout and installed dependencies. Packaging also needs temporary space, and output size varies by version. You can delete `release/` when you no longer need the packaged apps and installers.

Installer filenames use the app version in `apps/studio/package.json`, which the packaging command prints. The root `package.json` version belongs to the workspace, not the app.

Open the app matching your Mac:

```sh
# Apple silicon
open 'release/mac-arm64/Hyper UI.app'
# Intel
open 'release/mac/Hyper UI.app'
```

If macOS blocks an unsigned app you built, follow macOS’s Privacy & Security guidance. Don’t disable Gatekeeper globally.

## Identity and data

Hyper UI uses bundle ID `org.hyper0x.hyperui` and stores its data in `~/Library/Application Support/Hyper UI`. It has no update feed. To update, pull the repository, install dependencies again, and rebuild.

## Usage data

Telemetry is off. A build contains no telemetry question, ingestion key, analytics code or replay SDK unless you build with `STUDIO_TELEMETRY=1 bun run build`, and without it nothing is sent, even if a key is supplied at runtime.
