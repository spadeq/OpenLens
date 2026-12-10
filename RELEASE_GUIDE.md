# Release Guide

OpenLens-NG releases are cut from `master` with the version stored in every workspace
`package.json` (managed by `lerna`).

## Versioning

- `7.0.0` — the first stable release of the OpenLens-NG 7.0 line.
- `7.0.N` (N ≥ 1) — subsequent user-facing updates (feature batches and fixes alike); each
  delivery increments N (e.g. `7.0.1`, `7.0.2`).
- Pre-release suffixes (`-alpha.N`, `-beta.N`, `-rc.N`) are only used again if a major
  (8.0) line is opened.

> **Rule: every user-facing delivery bumps the version.** Each time a new deb is handed
> to testers (feature batch, bug fix, or rebuild with changed contents), the version
> number is incremented. Never re-deliver two different builds under the same version
> number — the running app reports its exact version, and deb upgrades are keyed on it.

## Steps

1. Make sure the working tree is clean (`git status`).

2. Bump all workspace versions:

   ```sh
   npx lerna version 7.0.1 --yes --no-push
   ```

   If lerna's internal install fails with `ERESOLVE`, the version bump has already been applied;
   sync the lockfile and continue:

   ```sh
   npx -y npm@9.6.7 install --package-lock-only --legacy-peer-deps
   ```

3. Commit and tag:

   ```sh
   git add -A
   git commit -m "chore: version 7.0.1"
   git tag v7.0.1
   ```

4. Build the Linux package:

   ```sh
   scripts/build-deb.sh
   ```

   This produces `open-lens/dist/open-lens_<version>_amd64.deb` and prints its SHA256. The script
   verifies the asar version, that no bundled-kubectl configuration or dev hot-update artifacts
   leaked in, that the bundled resources contain only `lens-k8s-proxy`, that `node-pty` is an
   x86-64 ELF, and that the main binary requires no glibc newer than 2.25.

5. Smoke-test on the target platform (currently Kylin V10 SP1 desktop, glibc 2.31):

   ```sh
   sudo dpkg -i open-lens_<version>_amd64.deb
   ```

   Check: cluster connection, metrics (Metrics Server), terminal/Pod Shell (WebSocket
   authentication), port-forward, Helm pages, YAML edit/apply, and that `kubectl`/`helm` are
   resolved from the OS (`which kubectl`, `which helm`).

6. Distribute the deb together with its SHA256.
