# FrostLink

FrostLink gets winter problems to a nearby, manager-approved volunteer and keeps looking until someone actually turns up. **No report goes silent.**

Built for **Winter Hacks** (WeMakeDevs × AWS Builder Center), 17–20 December 2026.

## Status

Monorepo skeleton in place. Services follow the layout in the design document (§10).

## Getting started

Needs Node 22 (see `.nvmrc`). pnpm comes through corepack.

```bash
corepack enable          # once; on Windows run the terminal as administrator, or use "corepack pnpm …" instead
pnpm install
pnpm check               # lint, typecheck, unit tests, formatting
```

Work on a branch named `<type>/<topic>` (see [CODING_GUIDELINES.md §11](CODING_GUIDELINES.md)) and open a pull request using the template.

## Documents

| Document | What it covers |
| --- | --- |
| [FrostLink functional requirements](FrostLink%20functional%20requirements%20(1).md) ([PDF](FrostLink%20functional%20requirements%20(1).pdf)) | What the product must do: scope, roles, incident lifecycle, requirement IDs, tests |
| [FrostLink design document](FrostLink%20design%20document.md) | How we build it on AWS: tech stack, architecture diagrams, data model, key flows, security, UI, team split, demo plan |
| [Coding guidelines](CODING_GUIDELINES.md) | SOLID, reuse, folder layout, naming (camelCase / PascalCase / UPPER_SNAKE_CASE / kebab-case), testing, Git workflow |
| [CLAUDE.md](CLAUDE.md) | Rules and context for Claude Code when working in this repo |

## Team

| GitHub | Role |
| --- | --- |
| [@Mokshgnaism](https://github.com/Mokshgnaism) | P1: Platform, auth and trust (maintainer) |
| [@GouravSarraf](https://github.com/GouravSarraf) | P2: Incident engine |
| [@MAHIREDDY87](https://github.com/MAHIREDDY87) | P3: Events, notifications and duplicates |
| *to be named* | P4: Frontend and demo |

[CLAUDE.md](CLAUDE.md) and the [design document, §11.1](FrostLink%20design%20document.md) define what each role owns. Don't change another person's section without asking them first.

> *परोपकारार्थमिदं शरीरम्* (Paropakārārtham idaṃ śarīram): "This body is for the good of others."

## Tech stack (summary)

- **Frontend:** React 19 + TypeScript (Vite), Tailwind CSS, TanStack Query, installable PWA, hosted on AWS Amplify Hosting
- **Backend:** Node.js 22 + TypeScript on AWS Lambda; API Gateway (HTTP + WebSocket), DynamoDB, Step Functions, EventBridge (bus, Pipes, Scheduler), SQS, Amazon Bedrock (Titan Embeddings V2), S3, Cognito + SES, deployed with AWS SAM
