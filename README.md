# Open Bench — an open agentic parts desk for school makerspaces

**Live site:** https://estona815.github.io/open-bench/

Open Bench is a small, complete [open agentic website](https://github.com/cognizant-ai-labs/agentic-web):
the parts desk of a school makerspace. Students can browse the shared parts bin with live
shelf stock, size an LED resistor or a voltage divider, decode resistor color bands, build
a parts kit and send it to the lab technician.

Every one of those things can also be done by an **agent network that runs in the
visitor's browser**, on the visitor's own LLM key, by calling the page's own functions —
the same functions the buttons use. The assistant never does circuit arithmetic in its
head: it calls the calculators and reports their numbers, so a beginner gets the same
answer from the chat as from the page.

![Parts bin](docs/screenshot-parts.jpg)

## Why

In a school makerspace, beginners lose time (and LEDs) on the same questions: *which
resistor do I need, do we have it, what do these color bands mean, how do I ask for
parts?* The technician answers them one at a time. Open Bench puts those answers next
to the real inventory, and lets an agent — this site's, or another site's agent, such as
a course page or a project tutorial — ask the desk on the student's behalf.

## What is in the bundle (spec checklist)

| Requirement | File |
| --- | --- |
| Public, conforming `.json` network describing the agent network and its capabilities | [`open_bench.network.json`](open_bench.network.json) (built from [`open_bench.hocon`](open_bench.hocon)), declared by [`agent-manifest.json`](agent-manifest.json) |
| Runtime that runs the network in the browser | [`runtime/`](runtime) (nsdeploy browser runtime as patched by the spec repo's agentify-website skill, Apache-2.0, unchanged) |
| Interface for users to interact with the network | "Ask Open Bench" chat on [`index.html`](index.html), mounted by [`site.js`](site.js) |
| Interface for agents to call the network | Discovery files [`.well-known/nsdeploy.json`](.well-known/nsdeploy.json), [`.well-known/nsdeploy-agent.json`](.well-known/nsdeploy-agent.json), [`agent-mcp.json`](agent-mcp.json), [`links.json`](links.json) and the action bridge [`bridge/`](bridge). GitHub Pages serves them with `Access-Control-Allow-Origin: *`. |
| Optional LLM/key configuration | "⚙ AI model settings" (bring your own key: hosted Otari by default, or Google AI Studio / Groq free tiers, OpenAI, Anthropic, OpenRouter, a local Ollama…) |
| Agent network interacts with the website | 8 `website_*` tools in [`site-actions.js`](site-actions.js) wrapping `App.page` in [`bench.js`](bench.js) |

## The agent network

One front agent, `bench_assistant`, owns the site tools:

| Tool | Effect | What it does |
| --- | --- | --- |
| `website_get_bench_state` | read | Catalog with live stock and per-kit limits, the kit and its version, desk rules, today's date, latest receipt |
| `website_search_parts` | read | Search by words and category |
| `website_calc_led_resistor` | read | Exact R, next E12 value, smallest stocked safe resistor, real current and power |
| `website_calc_voltage_divider` | read | Unloaded Vout, current, resistor power |
| `website_decode_resistor_bands` | read | 4/5-band color code → ohms, tolerance, and whether the bin has it |
| `website_add_to_kit` / `website_set_kit_quantity` | write | Change the visible kit (undoable on the page) |
| `website_submit_kit_request` | irreversible | Send the kit to the technician — the browser shows a confirmation dialog with the real parts, name and bench first; a stale `expectedVersion` is refused |

Grounding rules in the network forbid invented stock, values or codes; the site's own
functions refuse bad input with a reason, and the agent relays it.

![Confirmation dialog](docs/screenshot-confirm.jpg)
![Chat](docs/screenshot-chat.jpg)

## Try it

1. Open the live site, scroll to **Ask Open Bench**, open **⚙ AI model settings** and paste
   a key for a provider that allows browser calls (the panel lists free-tier options).
2. Ask: *"I want to light a red LED from a 5 V USB supply. Which resistor do I need? Put
   two of each in my kit."* then *"Send my kit request. I'm Mina Park at bench 7."*

Stock and requests live in page memory; reloading resets them, and nothing is really
packed. Your messages and the page data the agent reads go to the provider you pick.

### Without a key (developers)

[`dev/mock_router.mjs`](dev/mock_router.mjs) is a tiny scripted, OpenAI-compatible
streaming router. It lets you exercise the whole in-browser loop — tool calls, page
writes and the confirmation dialog — without an LLM account:

```bash
node dev/mock_router.mjs 8094
# serve the folder (any static server), then in AI model settings:
#   Provider URL http://127.0.0.1:8094/v1, Model mock-bench-1, any key
```

## Tests

```bash
node --test "tests/*.test.mjs"
```

The original 7 tests run the real runtime with a scripted model: network validation, every manifest
tool registered as local-only, a full `runAgent` turn, calculator values checked by hand
(5 V red LED at 15 mA → 200 Ω → 220 Ω stocked, 13.64 mA, 40.9 mW), kit limits, the
irreversible tool hidden without a confirmation handler, decline/approve/stale-version
paths, and the dialog's details and refusals.

## How it was made

Built during the Open Agentic Web Challenge submission period (November 2026) by
[@estona815](https://github.com/estona815), a mechatronics student, with heavy help from an AI coding assistant (Claude),
following the spec repo's `agentify-website` workflow. The page logic, network, actions
and tests are new; `runtime/` is the upstream Apache-2.0 runtime, unmodified.

## License

Apache-2.0 (see [LICENSE](LICENSE)). `runtime/` keeps its own Apache-2.0 notice in
[`runtime/LICENSE.txt`](runtime/LICENSE.txt).


### Reproduce a stock change

The final regression test simulates nine requests for 20 units each. After the last unit leaves the shelf, the theoretical E12 result stays at 220 ohms. The calculator now finds the next available value (330 ohms), while the exact band lookup reports no match on the shelf. Both registered read actions use the same simulated inventory as the page. A new receipt marks previous calculator stock results for rechecking. An empty resistor shelf yields no recommendation. The recorded walkthrough predates this change. No actual inventory or orders are involved.
