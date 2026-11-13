// Scripted, keyless OpenAI-compatible router for checking Open Bench in a real browser.
// It streams fixed tool calls (calc -> add to kit -> answer; "send" -> read -> submit) and
// makes no model call. Run: node dev/mock_router.mjs 8094, then in AI model settings set
// Provider URL http://127.0.0.1:8094/v1, Model mock-bench-1 and any key.
import http from "node:http";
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
    const tools = msgs.filter((m) => m.role === "tool");
    const lastUser = [...msgs].reverse().find((m) => m.role === "user")?.content || "";
    console.log("turn", JSON.stringify(String(lastUser).slice(0, 60)), "toolResults", tools.length);
    if (!lastUser || /^(ping|hi|test)/i.test(String(lastUser))) return reply(res, text("OK"));
    if (/send/i.test(lastUser)) {
      if (tools.length === 0) return reply(res, call("website_get_bench_state", {}));
      if (tools.length === 1) { const st = JSON.parse(tools[0].content).result; return reply(res, call("website_submit_kit_request", { name: "Mina Park", bench: 7, expectedVersion: st.kitVersion })); }
      const r = JSON.parse(tools[1].content); return reply(res, text(r.status === "succeeded" && r.result.ok ? `Sent. Your pickup code is **${r.result.code}**. ${r.result.pickup}` : `Nothing was sent (${r.status}).`));
    }
    if (tools.length === 0) return reply(res, call("website_calc_led_resistor", { supplyVolts: 5, ledId: "led-red", milliamps: 15 }));
    if (tools.length === 1) { const r = JSON.parse(tools[0].content).result; return reply(res, call("website_add_to_kit", { id: r.stockedResistor.id, quantity: 2 })); }
    if (tools.length === 2) return reply(res, call("website_add_to_kit", { id: "led-red", quantity: 2 }));
    const calc = JSON.parse(tools[0].content).result;
    return reply(res, text(`${calc.formula}. The next E12 value is ${calc.standardE12Label}; use the stocked ${calc.stockedResistor.name} (${calc.stockedResistor.actualMilliamps} mA, ${calc.stockedResistor.powerNote}) I added 2 resistors and 2 red LEDs to your kit.`));
  });
}).listen(port, "127.0.0.1", () => console.log("mock router on", port));
