# Security Policy

## Supported versions

| Version | Supported    |
| ------- | ------------ |
| 0.1.x   | Yes          |
| < 0.1   | Not released |

## Reporting a vulnerability

Please do not open a public issue for a security problem. Report it privately through
[GitHub Security Advisories](https://github.com/guijheel/devguard-cli/security/advisories/new).

Include:

- the affected DevGuard version and Node.js version;
- the operating system;
- the command that was run;
- a minimal project layout that reproduces the problem, with secrets removed;
- the impact you believe the problem has.

You will receive an acknowledgement as soon as possible. Once the report is confirmed, a fix is
prepared and released, and the advisory is published after the fixed version is available.

## How DevGuard handles your project

- DevGuard is read-only. It never writes to the inspected project, never installs or removes
  dependencies, and never executes project scripts.
- DevGuard makes no network requests. It does not query the npm registry or any package-size
  service.
- DevGuard does not read `.env` files or any other environment file. Reports contain file paths,
  line numbers, package names and configuration text excerpts — never environment values.
- Reports may reference configuration files (CI workflows, Dockerfiles, tool configs) by path. Do not
  run DevGuard in a repository whose configuration files contain secrets committed inline.
- `node_modules` is read only to measure installed package sizes and to check whether a package
  ships a binary.

## Scope

In scope:

- reading files outside the project root;
- modifying project files;
- exposing secrets or environment values in output;
- executing code from the inspected project;
- denial of service through crafted projects (for example unbounded recursion or memory use).

Out of scope:

- findings that are wrong but do not cause harm (report them as a regular bug);
- a project's own bad configuration.
