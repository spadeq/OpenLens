# Security Policy

## Reporting a Vulnerability

Please report vulnerabilities privately through the repository's GitHub
"Security → Report a vulnerability" advisory flow, or by contacting the maintainers directly.

Include:

- the OpenLens-NG version and the operating system,
- the affected component (cluster connection, terminal, Helm, file handling, …),
- reproduction steps and any relevant logs with secrets removed.

Please do not open a public issue for an unpatched vulnerability.

## Scope

The application runs with the privileges of the local user and handles cluster credentials, so
the following areas are treated as security-sensitive and audited in
[CODE_AUDIT.md](./CODE_AUDIT.md):

- the local lens-proxy HTTP/WebSocket endpoint (authentication, host/origin validation),
- IPC between the Electron main and renderer processes,
- command execution for `kubectl`, `helm` and shell sessions,
- binary downloads and packaged resources.
