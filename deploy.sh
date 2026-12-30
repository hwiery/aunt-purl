#!/bin/sh
# Usage: ORG=my-org ./deploy.sh   (after `fly auth login`)
# First, turn on the managed OpenRouter connector, for this Sprite only (no key, no OpenRouter account):
#   fly sprites api -o "$ORG" /v1/oauth/connections/provision -X POST -H 'Content-Type: application/json' -d '{"provider":"openrouter"}'
#   fly sprites api -o "$ORG" /v1/oauth/connections/<id> -X PUT -H 'Content-Type: application/json' -d '{"access_policy":{"name_prefix":"aunt-purl"}}'
set -eu
: "${ORG:?set ORG to your Fly.io organization slug}"; S=${SPRITE:-aunt-purl}; APP=/home/sprite/aunt-purl
cd "$(dirname "$0")"
fly sprites list -o "$ORG" | grep -qw "$S" || fly sprites create "$S" -o "$ORG" --skip-console
T=$(mktemp -d); tar -czf "$T/app.tgz" package.json *.mjs public
fly sprites file push -o "$ORG" -s "$S" "$T/app.tgz" /tmp/app.tgz
fly sprites exec -o "$ORG" -s "$S" -- sh -lc "mkdir -p $APP /home/sprite/purl-data && tar -xzf /tmp/app.tgz -C $APP && node --version && sprite-env connectors find openrouter"
fly sprites services register -o "$ORG" -s "$S" http --port 8080 -- /bin/sh -lc "cd $APP && AUNT_DATA=/home/sprite/purl-data exec node server.mjs"
# Midnight in the last time zone on Earth: missed promises become holes, then the Sprite goes back to sleep.
fly sprites automations create -o "$ORG" "$S" drop-stitches --cron '5 12 * * *' --timezone UTC --exec --after sleep_if_woken --timeout 2m -- /bin/sh -lc "cd $APP && AUNT_DATA=/home/sprite/purl-data node tick.mjs"
fly sprites config update -o "$ORG" "$S" --url-auth public
fly sprites url -o "$ORG" "$S"
