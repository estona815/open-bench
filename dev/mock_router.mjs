// Scripted, keyless OpenAI-compatible router for checking Open Bench in a real browser.
// It streams fixed tool calls (calc -> add to kit -> answer; "send" -> read -> submit) and
// makes no model call. Run: node dev/mock_router.mjs 8094, then in AI model settings set
// Provider URL http://127.0.0.1:8094/v1, Model mock-bench-1 and any key.
import http from "node:http";
// Exact examples only. Unrecognized text never generates a tool call.
const routes = new Map(Object.entries({
  "I want to light a red LED from a 5 V USB supply. Which resistor do I need, and do you have it?": "led",
  "What do the bands brown, black, orange, gold mean? Is that in the bin?": "bands",
  "Put two red LEDs, the resistors they need on 5 V, and a half-size breadboard in my kit.": "board",
  "Send my kit request. I'm Mina Park at bench 7.": "send",
  "Can you 3D print a case for my project?": "unsupported",
  "Which resistor for a red LED on 5 V at 15 mA? Add two of each to my kit.": "pair",
  "I want to light a red LED from a 5 V USB supply. Which resistor do I need? Put two of each in my kit.": "pair",
  "Send my kit request. I am Mina Park at bench 7.": "send",
  "Send my kit request.": "send"
}));
const port = Number(process.argv[2] || 8094);
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" };
function reply(res, body) {
  if (!body.choices) { res.writeHead(200, { ...cors, "Content-Type": "application/json" }); return res.end(JSON.stringify(body)); }
  const c = body.choices[0]; const m = c.message; const delta = { role: "assistant" };
  if (m.content) delta.content = m.content;
  if (m.tool_calls) delta.tool_calls = m.tool_calls.map((t, index) => ({ index, ...t }));
  res.writeHead(200, { ...cors, "Content-Type": "text/event-stream" });
  res.write(`data: ${JSON.stringify({ model: "mock-bench-1", choices: [{ index: 0, delta, finish_reason: c.finish_reason }] })}\n\n`);
  res.end("data: [DONE]\n\n");
}
function call(name, args) { return { choices: [{ index: 0, finish_reason: "tool_calls", message: { role: "assistant", content: "", tool_calls: [{ id: "c" + Math.random().toString(36).slice(2, 8), type: "function", function: { name, arguments: JSON.stringify(args) } }] } }] }; }
function text(t) { return { choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: t } }] }; }
http.createServer((req, res) => {
  if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
  if (req.url.endsWith("/models")) return reply(res, { data: [{ id: "mock-bench-1", object: "model" }] });
  let raw = ""; req.on("data", (c) => raw += c); req.on("end", () => {
    const body = JSON.parse(raw || "{}");
    const msgs = body.messages || [];
    const tools = msgs.slice(msgs.findLastIndex(m => m.role === "user")+1).filter((m) => m.role === "tool");
    // A declined tool can return plain text instead of the usual structured result.
    // Stop this scripted turn. A new user request must read the current kit again.
    const lastUser = [...msgs].reverse().find((m) => m.role === "user")?.content || "";
    const query = String(lastUser).trim().replace(/\s+/g, " ");
    const intent = routes.get(query);
    if (!query || /^(ping|hi|test)$/i.test(query)) return reply(res, text("OK"));
    if (!intent || intent === "unsupported") return reply(res, text("Scripted demo only. No action taken. Try a sample parts question. 3D printing is not available."));
    const results = [];
    for (const tool of tools) {
      try {
        const outcome = JSON.parse(tool.content);
        if (outcome?.status !== "succeeded" || !outcome.result || outcome.result.ok === false) {
          if (intent === "send") return reply(res, text("Nothing was sent. Check the kit before asking again."));
          return reply(res, text("This step did not complete. Earlier additions may remain. Check the kit before trying again."));
        }
        results.push(outcome.result);
      } catch {
        if (String(tool.content).includes("kit changed since it was read")) {
          return reply(res, text("The kit changed. Nothing was sent. Review the quantities and ask again for a fresh confirmation."));
        }
        return reply(res, text("The tool declined the step. Check the current kit and ask again to review it."));
      }
    }
    if (intent === "bands") {
      if (!tools.length) return reply(res, call("website_decode_resistor_bands", { bands: ["brown","black","orange","gold"] }));
      const d = results[0];
      return reply(res, text(`Decoded: ${d.ohms} ohms, gold tolerance ±5%. ${d.stockedResistor?.stock ?? 0} in stock.`));
    }
    if (intent === "send") {
      if (tools.length === 0) return reply(res, call("website_get_bench_state", {}));
      if (tools.length === 1) { const st = results[0]; return reply(res, call("website_submit_kit_request", { name: "Mina Park", bench: 7, expectedVersion: st.kitVersion })); }
      const r = results[1]; return reply(res, text(r.ok && r.code ? `Sent. Your pickup code is **${r.code}**. ${r.pickup}` : `Nothing was sent.`));
    }
    if (tools.length === 0) return reply(res, call("website_calc_led_resistor", { supplyVolts: 5, ledId: "led-red", milliamps: 15 }));
    if (!results[0].stockedResistor) return reply(res, text("No matching resistor is in stock. Check the catalog before adding parts."));
    if (intent === "led") {
      const r = results[0].stockedResistor;
      return reply(res, text(`At a 15 mA target: ${r.name}. Stock: ${r.stock}. Estimated current: ${r.actualMilliamps} mA. Your kit is unchanged.`));
    }
    if (tools.length === 1) { const r = results[0]; return reply(res, call("website_add_to_kit", { id: r.stockedResistor.id, quantity: 2 })); }
    if (tools.length === 2) return reply(res, call("website_add_to_kit", { id: "led-red", quantity: 2 }));
    if (intent === "board" && tools.length === 3) return reply(res, call("website_add_to_kit", { id: "breadboard-half", quantity: 1 }));
    const calc = results[0];
    return reply(res, text(`${calc.formula}. The next E12 value is ${calc.standardE12Label}; use the stocked ${calc.stockedResistor.name} (${calc.stockedResistor.actualMilliamps} mA, ${calc.stockedResistor.powerNote}) I added 2 resistors and 2 red LEDs${intent === "board" ? " and 1 half-size breadboard" : ""} to your kit.`));
  });
}).listen(port, "127.0.0.1", () => console.log("mock router on", port));
