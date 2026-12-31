# Contracts

The shapes everything else must agree with: records, requests, settings, coach tools, both databases. The shapes are in `src/contracts/`, their checks in `scripts/contracts/`. SCHEMA.md, API_SPEC.md and `openapi.yaml` are generated from them.

What is still in this folder is a draft that lives outside the app until a task moves it:

| From here | To | Then it is | Task |
|---|---|---|---|
| `db/phone/migrations.ts` | `src/data/db/migrations.ts` | step 2 of the phone's database | S2-03 |
| `db/phone/schema.ts` | `src/data/db/schema.ts` | what Drizzle reads | S2-03 |
| `db/server/off/` | `server/migrations-off/` | applied to the Open Food Facts database | S3-02 |
| `db/*/later*` | stay in `docs/contracts/` | drafts, never applied | |

The server's own database has moved: `server/migrations/` is what the deploy applies, `server/src/db/schema.ts` is what Drizzle reads, and a check compares the two.

```bash
npm run contracts:check   # 33 checks, documents match, openapi lint
npm run contracts:write   # after a change: write the documents again
```

**Rules**

- Change the contract first, then run `npm run contracts:write`. Never edit between the "made by" marks in the documents.
- A shipped migration is never edited.
- New fields are `optional()`, so older records still pass.
- A record kind names its feature, release, consent, and whether the coach may read it.
