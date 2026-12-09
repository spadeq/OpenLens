# OpenLens-NG

OpenLens-NG is a maintained fork of [OpenLens](https://github.com/Open-Lens/lens) 6.5.3 — an
open-source Kubernetes IDE built with Electron and React. It keeps the original architecture
and focuses on dependency modernization, security hardening and features the upstream project
stopped shipping.

## Status

Current version: **7.0.0-beta.2**. See [INIT.md](./INIT.md) for the full project status,
completed milestones and roadmap, and [CODE_AUDIT.md](./CODE_AUDIT.md) for the security and
functionality audit with per-file references.

## Features

- **Kubernetes IDE**: cluster catalog, namespaced resource views, YAML editing, Helm releases,
  port forwarding, node/pod shells and pod logs.
- **Metrics** with automatic provider detection: **Metrics Server is detected first** (no extra
  setup beyond installing metrics-server), Prometheus providers as fallback, plus an in-memory
  history sampler that renders real curves.
- **Gateway API** views (10 kinds: GatewayClass, Gateway, HTTPRoute, GRPCRoute, TCP/UDP/TLSRoute,
  ReferenceGrant, BackendTLSPolicy, ListenerSet), shown only when the CRDs are installed.
- **Built-in node/pod menus** (Shell, Attach, Logs, Cordon/Uncordon, Drain) — no extension needed.
- **No extension installation machinery**: the fork ships what it needs and does not execute
  third-party plugin installers.
- **OS-provided kubectl and helm**: the app resolves them from `PATH` (or a path configured in
  Preferences) and gives a clear message when they are missing. Only the K8s auth proxy binary is
  bundled.
- **Kylin/UOS-friendly Linux build**: x86_64 deb built against glibc 2.31 (Kylin V10 SP1 desktop),
  validated on real hardware.

## Install (Linux, x86_64)

```sh
sudo dpkg -i open-lens_<version>_amd64.deb
```

The package installs to `/opt/OpenLens` and requires system `kubectl` and `helm` for the
corresponding features.

## Development

### Prerequisites

- Node.js 22 (`>=16 <=22` is enforced by the workspace)
- npm 9.6.7 (the repo scripts invoke it through `npx`)
- Docker (only for building the Linux deb)

```sh
npm run all:install   # install workspace dependencies
npm run start-dev     # run the app in development (webpack dev server + Electron)
```

On a network where the prebuilt Kubernetes proxy cannot be downloaded, skip that step with:

```sh
LENS_SKIP_DOWNLOAD_BINARIES=true npm run start-dev
```

Environment-specific notes (proxies, mirrors, native module rebuilds, known pitfalls) live in
[DEV-ENV-NOTES.md](./DEV-ENV-NOTES.md).

### Build the application

```sh
npm run build
cd open-lens && npm run build:app
```

### Build the Linux deb

```sh
scripts/build-deb.sh
```

The script runs the whole pipeline inside the `openlens-deb` builder image: source sync,
dependency install, Electron/sharp setup, 39-package build, cross-compiled x64 `node-pty`,
`electron-builder --linux dir --x64`, `dpkg-deb` assembly and package verification. The result
is written to `open-lens/dist/open-lens_<version>_amd64.deb`.

The native module build is isolated in `scripts/build-pty-x64.sh` and cached under
`.cache/pty/`.

## Repository layout

| Path | Purpose |
| --- | --- |
| `packages/core` | the application (main process, renderer, shared code) |
| `packages/kube-object` | Kubernetes object models and API abstractions |
| `packages/technical-features`, `packages/utility-features`, `packages/business-features` | feature packages wired through the DI container |
| `packages/infrastructure` | shared webpack/TypeScript/Jest configuration |
| `open-lens` | the Electron application shell, packaging config and tray/splash assets |
| `build/deb` | deb packaging templates (control, postinst, desktop entry, icon) |
| `scripts` | build and release automation |

## Release process

See [RELEASE_GUIDE.md](./RELEASE_GUIDE.md).

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md).

## License

MIT — see [LICENSE](./LICENSE). OpenLens-NG is a fork of OpenLens, which is MIT licensed.
