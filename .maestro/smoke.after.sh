#!/bin/bash
# Nobody was asked about backup in smoke.yml, so by its end the app must never have called the server.
bash scripts/ci/nothing-sent.sh "${UDID:?}" never
