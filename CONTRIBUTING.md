# Contributing to OpenLens-NG

## Before you start

- Read [INIT.md](./INIT.md) for the architecture overview and [CODE_AUDIT.md](./CODE_AUDIT.md)
  before changing security-sensitive code (proxy, IPC, command execution).
- Development environment details (Node version, npm, mirrors, native modules) are in
  [DEV-ENV-NOTES.md](./DEV-ENV-NOTES.md).

## Workflow

1. Create a topic branch from `master`.
2. Make focused changes. Match the surrounding code style (TypeScript strict mode, DI via
   `@ogre-tools/injectable`, observable state via MobX).
3. Add or update tests. Run the relevant suites from `packages/core`:

   ```sh
   cd packages/core
   npx jest <path> --coverage=false
   ```

4. Build before pushing:

   ```sh
   PATH="$HOME/local/node22/bin:$PATH" npx lerna run build --scope=@openlens/core --stream
   ```

5. Commit with a conventional-commit style subject (`fix:`, `feat:`, `build:`, `docs:`,
   `chore:`), using `fix:`/`feat:` for user-visible changes.

## Security-sensitive areas

The following require extra care and tests:

- `packages/core/src/main/lens-proxy` — request authentication, host/origin validation.
- `packages/core/src/main/routes` — anything that turns request parameters into a command line.
- `packages/core/src/main/resource-applier` and `main/helm` — command argument validation.

Never pass untrusted values into a shell; use argument arrays and validate names (DNS-1123
labels/subdomains, CLI-safe values).
