#!/usr/bin/env bash
# Task S0-06: moves the contracts into the app. Run once from the repository root, after S0-02.
# The database files stay in docs/contracts/db: S2-02 moves the server's, S2-03 the phone's.
set -euo pipefail
test -d docs/contracts/src || { echo 'Already moved.'; exit 0; }

mkdir -p scripts/contracts
git mv docs/contracts/src src/contracts
git mv docs/contracts/scripts/check.ts docs/contracts/scripts/docs.ts docs/contracts/scripts/compat.ts docs/contracts/db/tables.ts scripts/contracts/
git mv docs/contracts/lint/boundaries.js scripts/lint/boundaries.js
git rm -q docs/contracts/package.json docs/contracts/tsconfig.json

sed -i "s#'\.\./db/tables'#'./tables'#; s#'\.\./db/#'../../docs/contracts/db/#; s#'\.\./src'#'../../src/contracts'#; s#'\.\./src/common'#'../../src/contracts/common'#" scripts/contracts/*.ts
sed -i "s#path.resolve(import.meta.dirname, '\.\.')#path.resolve('docs/contracts')#; s#'docs/contracts/src/api'#'src/contracts/api'#" scripts/contracts/*.ts
sed -i 's#docs/contracts/scripts/docs.ts from src/api#scripts/contracts/docs.ts from src/contracts/api#; s#Made from docs/contracts/src/api#Made from src/contracts/api#' scripts/contracts/docs.ts
sed -i 's#`docs/contracts/src/api`#`src/contracts/api`#; s#come from `docs/contracts`. Change the contract, then run `npm run docs`#come from `src/contracts` and `docs/contracts/db`. Change the contract, then run `npm run contracts:write`#' docs/API_SPEC.md docs/SCHEMA.md
sed -i 's#scripts/check.ts checks#scripts/contracts/check.ts checks#' docs/contracts/redocly.yaml

npm pkg set \
  scripts.contracts:check='tsx scripts/contracts/check.ts && tsx scripts/contracts/docs.ts && redocly lint docs/openapi.yaml --config docs/contracts/redocly.yaml' \
  scripts.contracts:write='tsx scripts/contracts/docs.ts --write'
npm install --save-exact zod@4.6.7
npm install --save-dev --save-exact tsx@4.21.0 yaml@2.8.2 @redocly/cli@2.99.0
for _ in 1 2; do npx prettier --write --log-level warn "src/contracts/**/*.ts"; done  # one file settles only on the second pass
npm run contracts:write
npm run contracts:check
npx --no -- tsc --noEmit
