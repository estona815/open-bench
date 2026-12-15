// Run with Node 24: node --test tests/kit_recovery.test.mjs
// The real desk and local scripted router. No API account, model, or hardware.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { BenchDesk } from "../bench.js";

test("change quantity during review, decline, then approve only the updated kit", {timeout: 10000}, async t => {
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const router = spawn(process.execPath, ["dev/mock_router.mjs", String(port)], {
    cwd: new URL("../", import.meta.url), stdio: ["ignore", "pipe", "inherit"]
  });
  t.after(() => router.kill());
  const ready = await Promise.race([
    once(router.stdout, "data").then(([data]) => String(data)),
    once(router, "exit").then(() => "exited")
  ]);
  assert.match(ready, /mock router on/);

  const desk = new BenchDesk();
  const stock = () => desk.part("res-220").stock;
  const initial = stock();
  const success = result => JSON.stringify({ status: "succeeded", result });
  async function send(...responses) {
    const messages = [{ role: "user", content: "Send my kit request." },
      ...responses.map(content => ({role: "tool", content}))];
    const res = await fetch(`http://127.0.0.1:${port}/v1/chat/completions`, {
      method: "POST", body: JSON.stringify({messages}), signal: AbortSignal.timeout(3000)
    });
    assert.equal(res.status, 200);
    const stream = await res.text();
    assert.match(stream, /data: \[DONE\]/);
    return JSON.parse(stream.split("\n")[0].slice(6)).choices[0].delta;
  }
  async function review() {
    const read = (await send()).tool_calls[0].function;
    assert.equal(read.name, "website_get_bench_state");
    const snapshot = success(desk.getState());
    const action = (await send(snapshot)).tool_calls[0].function;
    assert.equal(action.name, "website_submit_kit_request");
    const args = JSON.parse(action.arguments);
    assert.equal(args.expectedVersion, desk.version);
    return { snapshot, args };
  }

  desk.addToKit("res-220", 2);
  desk.addToKit("led-red", 2);
  const original = await review();
  desk.setQuantity("res-220", 3);
  const stale = desk.submitRequest(original.args);
  assert.equal(stale.field, "expectedVersion");
  const refusal = await send(original.snapshot, "Error from tool 'website_submit_kit_request': " + stale.reason);
  assert.match(refusal.content, /kit changed.*Nothing was sent/);
  const revised = await review();
  const declined = await send(revised.snapshot, JSON.stringify({status: "declined"}));
  assert.match(declined.content, /Nothing was sent/);
  assert.equal(desk.requests.length, 0);
  assert.equal(stock(), initial);
  const approved = await review();
  const receipt = desk.submitRequest(approved.args);
  assert.equal(receipt.code, "OB-1001");
  assert.match((await send(approved.snapshot, success(receipt))).content, /OB-1001/);
  assert.equal(stock(), initial - 3);
  assert.equal(desk.part("led-red").stock, 138);
  assert.equal(desk.submitRequest(approved.args).ok, false);
  assert.equal(desk.requests.length, 1);
  assert.equal(stock(), initial - 3);
  t.diagnostic("2 resistors edited to 3. Stale and declined: 0 issued. Confirmed: OB-1001. Replay: 0 extra.");
});
