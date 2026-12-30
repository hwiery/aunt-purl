#!/bin/sh
# Update the code of a Sprite that deploy.sh already set up: ORG=my-org ./push.sh
set -eu
: "${ORG:?set ORG}"; S=${SPRITE:-aunt-purl}; APP=/home/sprite/aunt-purl; cd "$(dirname "$0")"; T=$(mktemp -d); tar -czf "$T/app.tgz" package.json *.mjs public
fly sprites file push -o "$ORG" -s "$S" "$T/app.tgz" /tmp/app.tgz
fly sprites exec -o "$ORG" -s "$S" -- sh -lc "tar -xzf /tmp/app.tgz -C $APP"
fly sprites services restart -o "$ORG" -s "$S" http
