# Aunt Purl

A personal agent who knits your promises into one ugly sweater. It never comes out.

Tell her you will call your dad by Friday. She picks a motif, two yarns that hate each other, and casts on a row. Keep the promise and the row gets fairy lights. Break it and the row gets holes and skulls. Say nothing and she drops the stitches herself once the day is over, while you sleep. You can beg her to unravel it. She has no tool for that.

**Try her: https://aunt-purl-casr4.sprites.app**

Made for [Fly.io Hack-mas](https://fly.io/hackmas/), with the Ugliest Sweater Award firmly in mind.

## Why a Sprite

| What she needs | What does it |
|---|---|
| To remember every row for good | The Sprite's durable disk: one JSON file per sweater |
| To think without holding a key | A Sprites connector (OpenRouter). The server asks the gateway which connector it has and calls that URL. There is no key in the code, the environment or the disk |
| To notice a missed promise when nobody is there | A Sprites automation that wakes her once a day and runs `tick.mjs` |
| To cost nothing between confessions | The Sprite sleeps, and wakes on the next visit |

## How it works

The model has four tools: `cast_on_promise`, `bind_off_promise`, `knit_keepsake` and `remember`. It asks, and plain code decides:

- A settled row cannot change, whatever the model or the visitor says.
- Models are bad at calendars. She gets a two-week calendar in her prompt, and the tool checks that "Friday" really is a Friday. If not, it hands back the right date and she tries again.
- A promise is only broken when its day is over in every time zone.
- Missed promises are found without a model, so nobody can sweet-talk their way out.

The sweater is drawn stitch by stitch on a canvas. No dependencies, no build step.

## Run it

```sh
npm test
ORG=my-org ./deploy.sh        # needs flyctl, logged in, and the OpenRouter connector (two commands, in deploy.sh)
```

Without a Sprite, point it at any endpoint that speaks the OpenAI chat format:

```sh
AUNT_LLM_BASE=http://127.0.0.1:11434/v1 AUNT_MODEL=gemma4:26b AUNT_REASONING=none npm start
```

| Variable | Default | |
|---|---|---|
| `AUNT_MODEL` | three free OpenRouter models | Models with tool calling, separated by commas, tried in order |
| `AUNT_DATA` | `./data` | Where sweaters are kept |
| `AUNT_DAILY` | `150` | Messages per day for the whole demo |

## Limits

- Your sweater belongs to one browser cookie. There are no accounts. Lose the cookie and you lose the sweater.
- What you type goes to a free model provider, which may log it, and stays on the Sprite. Do not tell her secrets.
- 20 messages for each visitor, so that the demo survives the holidays.

Built with Claude Code. MIT licence.
