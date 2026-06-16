# WhatsApp Bot (Baileys)

A WhatsApp group admin bot built with Baileys that handles commands like `.kick`, `.promote`, `.everyone`, and more — enforcing admin-only access for privileged actions.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server + WhatsApp bot (port 8080)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)
- WhatsApp: `@whiskeysockets/baileys`

## Where things live

- `artifacts/api-server/src/bot/index.ts` — Bot connection & auth (QR, reconnect)
- `artifacts/api-server/src/bot/commands.ts` — All command handlers
- `artifacts/api-server/src/bot/utils.ts` — Group metadata cache, permission helpers
- `auth_info_baileys/` — Session files (auto-created on first login, do NOT delete while bot is running)

## Architecture decisions

- Baileys is externalized from the esbuild bundle (`build.mjs`) because it uses dynamic requires and protobufjs file traversal.
- Auth state stored in `auth_info_baileys/` relative to the api-server artifact root (persists across restarts once scanned).
- Group metadata is cached for 30 seconds to avoid spamming WhatsApp's API on every command.
- Both the bot AND sender must be admins before any privileged command executes.
- Bot only handles messages from groups (DMs are ignored for commands).

## Product

Bot commands (all prefix `.`):

| Command | Who can use | What it does |
|---|---|---|
| `.kick @user` / `.ban @user` | Admin only | Remove participant |
| `.add <number>` | Admin only | Add participant by phone number |
| `.promote @user` | Admin only | Make participant admin |
| `.demote @user` | Admin only | Remove admin from participant |
| `.everyone [msg]` / `.tagall` | Admin only | Tag all group members |
| `.mute` | Admin only | Mute group (admins-only chat) |
| `.unmute` | Admin only | Unmute group |
| `.info` | Anyone | Show group info |
| `.help` | Anyone | Show command list |

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- Delete `auth_info_baileys/` and restart to re-scan QR code (e.g. after logout).
- Bot must be group admin for `.kick`, `.add`, `.promote`, `.demote`, `.mute`, `.unmute` to work.
- `@whiskeysockets/baileys` and `@hapi/boom` are marked external in `build.mjs` — do not try to bundle them.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
