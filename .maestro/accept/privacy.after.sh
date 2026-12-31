#!/bin/bash
# [DATA-001] This phone said no to each thing it was asked, so by the end of the flow it must never have called the server.
# Run privacy.yml before any flow on the same Mac that needs the server.
bash scripts/ci/nothing-sent.sh "${UDID:?}" never
