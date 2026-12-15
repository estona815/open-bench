// Checks that Open Bench's network, manifest and site actions work together, with the
// real browser runtime and a scripted model. No LLM provider is called.
// Run: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ActionRegistry } from "../runtime/actions.js";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";
import { buildToolTable, dispatchToolCall, runAgent } from "../runtime/runner.js";
import { TraceBus } from "../runtime/trace.js";
import { ScriptedModel } from "./scripted_model.mjs";
import { App, BenchDesk, nextE12 } from "../bench.js";
import { registerActions } from "../site-actions.js";
import { AssistantMount } from "../site.js";

const BASE = "http://localhost:8080";
const NETWORK = "open_bench";
const scope = { base: BASE, network: NETWORK };
const approve = async () => true;
const decline = async () => false;

async function load() {
  const config = JSON.parse(await readFile(new URL(`../${NETWORK}.network.json`, import.meta.url), "utf8"));
  const manifest = JSON.parse(await readFile(new URL("../agent-manifest.json", import.meta.url), "utf8"));
  return { config, manifest, network: new AgentNetwork(config, NETWORK) };
}

async function registry() {
  const reg = new ActionRegistry();
  await registerActions({ register: reg.register.bind(reg, scope) });
  return reg;
}

function context(loaded, reg, model, confirm) {
  return {
    network: loaded.network, manifest: loaded.manifest, actions: reg, baseOrigin: BASE,
    displayOrigin: new URL(BASE).host, trace: new TraceBus(), isTop: true,
    frontMan: loaded.network.findFrontMan(), history: [], llm: model, confirmWebsiteActions: confirm,
  };
}

async function tool(loaded, ctx, name) {
  const spec = loaded.network.getAgentSpec(loaded.network.findFrontMan());
  const table = await buildToolTable(ctx, spec, [], null);
  return table.toolByName.get(`website_${name}`);
}

function reset() {
  App.page.catalog = new BenchDesk().catalog;
  App.page.kit.clear();
  App.page.version = 0;
  App.page.latestReceipt = null;
}

test("network validates and every agent tool is a registered local-only action", async () => {
  const loaded = await load();
  assert.deepEqual(validateNetwork(loaded.network).errors, []);
  const reg = await registry();
  const names = new Map(reg.catalog(scope).map((entry) => [entry.name, entry]));
  for (const name of loaded.manifest.actions.agentTools) {
    assert.ok(names.has(name), `${name} registered`);
    assert.equal(names.get(name).availability ?? "local-only", "local-only");
  }
});

test("the front agent reads live state through runAgent", async () => {
  reset();
  const loaded = await load();
  const model = new ScriptedModel([{ tool: "website_get_bench_state", arguments: {} }, { text: "Here is what I found." }]);
  const ctx = context(loaded, await registry(), model, approve);
  const result = await runAgent(ctx, ctx.frontMan, "What is on the shelf?", null, []);
  assert.ok(model.toolNames(0).includes("website_get_bench_state"));
  const receipt = model.toolResults(1)[0];
  assert.equal(receipt.status, "succeeded");
  assert.equal(receipt.result.catalog.find((p) => p.id === "led-white").stock, 0);
  assert.match(result.text, /found/);
});

test("LED resistor: 5 V red LED at 15 mA needs 200 Ω, next E12 220 Ω, stocked 220 Ω", () => {
  reset();
  const r = App.page.ledResistor(5, "led-red", 15);
  assert.equal(r.exactOhms, 200);
  assert.equal(r.standardE12Ohms, 220);
  assert.equal(r.stockedResistor.id, "res-220");
  assert.equal(r.stockedResistor.actualMilliamps, 13.64); // 3 V / 220 Ω
  assert.equal(r.stockedResistor.powerWatts, 0.0409); // 3² / 220
  assert.equal(r.stockedResistor.powerOk, true);
  // 3.3 V blue LED cannot work (Vf 3.0 V at 20 mA → 15 Ω; no stocked resistor that small is the 220 Ω)
  assert.equal(App.page.ledResistor(3.3, "led-blue", 20).exactOhms, 15);
  assert.equal(App.page.ledResistor(2.0, "led-red", 10).ok, false);
  assert.equal(App.page.ledResistor(5, "led-red", 25).ok, false);
  assert.equal(nextE12(1000), 1000);
  assert.equal(nextE12(1001), 1200);
  assert.equal(nextE12(8300), 10000);
});

test("voltage divider and color bands", () => {
  const d = App.page.voltageDivider(5, 10000, 4700);
  assert.equal(d.voutVolts, 1.599); // 5 × 4700 / 14700
  assert.equal(d.currentMilliamps, 0.34);
  const b = App.page.decodeBands(["brown", "black", "orange", "gold"]);
  assert.equal(b.ohms, 10000);
  assert.equal(b.tolerance, "±5%");
  assert.equal(b.stockedResistor.id, "res-10k");
  const five = App.page.decodeBands(["yellow", "violet", "black", "brown", "brown"]);
  assert.equal(five.ohms, 4700);
  assert.equal(App.page.decodeBands(["black", "black", "red", "gold"]).ok, false);
  assert.equal(App.page.decodeBands(["red", "red", "brown"]).ok, false);
});

test("add_to_kit changes the kit at once and refuses limits without changing anything", async () => {
  reset();
  const loaded = await load();
  const reg = await registry();
  const ctx = context(loaded, reg, new ScriptedModel([]), approve);
  const add = await tool(loaded, ctx, "add_to_kit");
  const ok = await dispatchToolCall(ctx, add, { id: "led-red", quantity: 2 }, null, []);
  assert.equal(ok.status, "succeeded");
  assert.deepEqual(ok.result.kit, [{ id: "led-red", name: "LED 5 mm red", quantity: 2 }]);
  assert.equal(ok.result.kitVersion, 1);
  const before = App.page.getState();
  const over = await dispatchToolCall(ctx, add, { id: "led-red", quantity: 9 }, null, []);
  assert.equal(over.result.ok, false);
  const out = await dispatchToolCall(ctx, add, { id: "led-white", quantity: 1 }, null, []);
  assert.match(out.result.reason, /out of stock/);
  assert.deepEqual(App.page.getState(), before);
  await assert.rejects(dispatchToolCall(ctx, add, { id: "flux-capacitor", quantity: 1 }, null, []), /Invalid arguments/);
});

test("submit_kit_request is hidden without confirmation, declining changes nothing, approving sends", async () => {
  reset();
  const loaded = await load();
  const reg = await registry();
  assert.equal(await tool(loaded, context(loaded, reg, new ScriptedModel([]), undefined), "submit_kit_request"), undefined);
  App.page.addToKit("led-red", 2);
  App.page.addToKit("res-220", 2);
  const args = { name: "  Mina Park ", bench: 7, note: "for lab 3", expectedVersion: App.page.version };
  const declined = context(loaded, reg, new ScriptedModel([]), decline);
  const before = App.page.getState();
  const no = await dispatchToolCall(declined, await tool(loaded, declined, "submit_kit_request"), args, null, []);
  assert.equal(no.status, "cancelled");
  assert.deepEqual(App.page.getState(), before);
  const stale = App.page.submitRequest({ ...args, expectedVersion: args.expectedVersion - 1 });
  assert.equal(stale.ok, false);
  assert.equal(App.page.submitRequest({ ...args, expectedVersion: args.expectedVersion + 1 }).ok, false);
  const approved = context(loaded, reg, new ScriptedModel([]), approve);
  const yes = await dispatchToolCall(approved, await tool(loaded, approved, "submit_kit_request"), args, null, []);
  assert.equal(yes.status, "succeeded");
  assert.equal(yes.result.code, "OB-1001");
  assert.equal(yes.result.name, "Mina Park");
  const after = App.page.getState();
  assert.equal(after.kit.length, 0);
  assert.equal(after.catalog.find((p) => p.id === "led-red").stock, 138);
  assert.equal(after.catalog.find((p) => p.id === "res-220").stock, 178);
  assert.equal(after.latestReceipt.code, "OB-1001");
});

test("the confirmation dialog shows the real kit, or the site's refusal", () => {
  reset();
  App.page.addToKit("breadboard-half", 1);
  App.page.addToKit("led-green", 3);
  App.page.addToKit("res-330", 3);
  const item = { action: "submit_kit_request", origin: BASE, effect: "irreversible",
    arguments: { name: " Ana ", bench: 24, note: "", expectedVersion: App.page.version } };
  const content = AssistantMount.dialogContent(item);
  assert.equal(content.refusal, undefined);
  assert.equal(content.details.Parts, "1 × Half-size breadboard; 3 × LED 5 mm green; 3 × Resistor 330 Ω, 1/4 W");
  assert.equal(content.details.Name, "Ana");
  assert.equal(content.details.Bench, 24);
  assert.equal(content.confirm, "Send the request");
  const bad = AssistantMount.dialogContent({ ...item, arguments: { ...item.arguments, bench: 25 } });
  assert.match(bad.refusal, /bench number/);
  const empty = AssistantMount.dialogContent({ ...item, arguments: { ...item.arguments, name: "A" } });
  assert.match(empty.refusal, /name/);
});

test("depleted shelf changes both read tools, without changing the theoretical value", async () => {
  reset();
  const loaded = await load();
  const reg = await registry();
  const ctx = context(loaded, reg, new ScriptedModel([]), approve);
  const calc = await tool(loaded, ctx, "calc_led_resistor");
  const decode = await tool(loaded, ctx, "decode_resistor_bands");
  const desk = App.page;
  for (let i = 0; i < 9; i++) {
    assert.ok(desk.addToKit("res-220", 20).ok);
    assert.equal(desk.ledResistor(5, "led-red").stockedResistor.stock, 180 - 20 * i);
    assert.ok(desk.submitRequest({name: "Example", bench: 1, expectedVersion: desk.version}).ok);
  }
  const before = desk.getState();
  const args = {supplyVolts: 5, ledId: "led-red", milliamps: 15};
  const answer = (await dispatchToolCall(ctx, calc, args, null, [])).result;
  assert.equal(answer.standardE12Ohms, 220);
  assert.equal(answer.stockedResistor.id, "res-330");
  const bands = ["red", "red", "brown", "gold"];
  const decoded = (await dispatchToolCall(ctx, decode, {bands}, null, [])).result;
  assert.equal(decoded.ohms, 220);
  assert.equal(decoded.stockedResistor, null);
  assert.deepEqual(desk.getState(), before);
  const empty = new BenchDesk();
  for (const part of empty.catalog) if (part.category === "Resistor") part.stock = 0;
  assert.equal(empty.ledResistor(5, "led-red").stockedResistor, null);
});
