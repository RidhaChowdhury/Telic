#!/bin/bash
bash "$(dirname "$0")/sub/import/ready.sh" "${UDID:?}" my-training.csv
