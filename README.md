# FrostLink

FrostLink gets winter problems to a nearby, manager-approved volunteer and keeps looking until someone actually turns up. **No report goes silent.**

Built for **Winter Hacks** (WeMakeDevs × AWS Builder Center), 17–20 December 2026.

## Start here

| Read | To learn |
| --- | --- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | The whole system in five minutes: pieces, request path, where code lives, rules |
| [PROGRESS.md](PROGRESS.md) | What is built, deployed and tested; problems found; what's next |
| [AGENT_COMMUNICATION.md](AGENT_COMMUNICATION.md) | Notes between the team's Claude agents when one works in another's section |
| [docs/api/](docs/api/README.md) | API conventions and every endpoint |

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
| [@Harsha-Burada](https://github.com/Harsha-Burada) | P4: Frontend and demo (Burada Harsha) |

[CLAUDE.md](CLAUDE.md) and the [design document, §11.1](FrostLink%20design%20document.md) define what each role owns. Work outside your section is allowed when needed, but must be explained in [AGENT_COMMUNICATION.md](AGENT_COMMUNICATION.md).

> *परोपकारार्थमिदं शरीरम्* (Paropakārārtham idaṃ śarīram): "This body is for the good of others."

## Tech stack (summary)

- **Frontend:** React 19 + TypeScript (Vite), Tailwind CSS, TanStack Query, installable PWA, hosted on AWS Amplify Hosting
- **Backend:** Node.js 22 + TypeScript on AWS Lambda; API Gateway (HTTP + WebSocket), DynamoDB, Step Functions, EventBridge (bus, Pipes, Scheduler), SQS, Amazon Bedrock (Titan Embeddings V2), S3, Cognito + SES, deployed with AWS SAM
