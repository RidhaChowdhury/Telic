# Contracts

The shapes everything else must agree with: records, requests, settings, coach tools, both databases. SCHEMA.md, API_SPEC.md and `openapi.yaml` are generated from here.

This folder is a draft that lives outside the app until tasks move it. `docs/build/patches/S0-06.sh` does the first part, and was rehearsed:

| From here | To | Then it is | Task |
|---|---|---|---|
| `src/` | `src/contracts/` | imported by the app and the Worker | S0-06 |
| `db/phone/migrations.ts` | `src/data/db/migrations.ts` | step 2 of the phone's database | S2-03 |
| `db/phone/schema.ts` | `src/data/db/schema.ts` | what Drizzle reads | S2-03 |
| `db/server/migrations/` | `server/migrations/` | applied by the deploy | S2-02 |
| `db/server/schema.ts` | `server/src/db/schema.ts` | what Drizzle reads | S2-02 |
| `db/server/off/` | `server/migrations-off/` | applied to the Open Food Facts database | S3-02 |
| `db/tables.ts`, `scripts/` | `scripts/contracts/` | `npm run contracts:check` | S0-06 |
| `lint/boundaries.js` | `scripts/lint/` | loaded by `scripts/lint/index.js` | S0-06 |
| `db/*/later*` | stay in `docs/contracts/` | drafts, never applied | |

```bash
npm install
npm run check   # types, 33 checks, documents match, openapi lint
npm run docs    # after a change: write the documents again
```

**Rules**

- Change the contract first, then run `npm run docs` (after S0-06: `npm run contracts:write`). Never edit between the "made by" marks in the documents.
- A shipped migration is never edited.
- New fields are `optional()`, so older records still pass.
- A record kind names its feature, release, consent, and whether the coach may read it.
