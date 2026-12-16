// Renders Open Bench and wires the page's own buttons to App.page (bench.js).
import { App, CATEGORIES, COLOR_NAMES } from "./bench.js";

const page = App.page;
const $ = (id) => document.getElementById(id);

/** Builds and refreshes the page from the shared page object. */
class BenchUi {
  static start() {
    for (const category of CATEGORIES) {
      $("search-category").append(new Option(category, category));
    }
    for (const id of page.ledIds()) {
      $("led-id").append(new Option(page.part(id).name, id));
    }
    BenchUi.buildBands();
    const state = page.getState();
    $("desk-facts").textContent = `${state.desk.pickup} ${state.desk.limits}`;
    $("search-form").addEventListener("input", BenchUi.renderParts);
    $("search-form").addEventListener("submit", (event) => event.preventDefault());
    $("led-form").addEventListener("submit", BenchUi.onLed);
    $("divider-form").addEventListener("submit", BenchUi.onDivider);
    $("bands-form").addEventListener("submit", BenchUi.onBands);
    // A result belongs to exactly the inputs the visitor checked.
    for (const form of [$("led-form"), $("divider-form"), $("bands-form")]) {
      const output = form.querySelector("output");
      form.addEventListener("input", () => {
        if (output.textContent) output.textContent = "Inputs changed. Run this check again.";
      });
    }
    $("bands-five").addEventListener("change", BenchUi.buildBands);
    $("request-form").addEventListener("submit", BenchUi.onRequest);
    $("kit-clear").addEventListener("click", () => page.clearKit());
    // Kit edits do not consume stock. A new simulated receipt does.
    let lastReceipt = page.latestReceipt;
    page.onChange(() => {
      BenchUi.render();
      if (page.latestReceipt === lastReceipt) return;
      lastReceipt = page.latestReceipt;
      for (const id of ["led-out", "bands-out"]) {
        if ($(id).textContent) $(id).textContent = "Shelf stock changed. Run this check again.";
      }
    });
    BenchUi.render();
  }

  static render() {
    BenchUi.renderParts();
    BenchUi.renderKit();
    BenchUi.renderReceipt();
  }

  static renderParts() {
    const result = page.searchParts($("search-query").value, $("search-category").value);
    const body = $("parts-body");
    body.replaceChildren();
    for (const part of result.parts) {
      const row = document.createElement("tr");
      const add = document.createElement("button");
      add.textContent = "Add 1";
      add.className = "small";
      add.disabled = part.stock === 0;
      add.addEventListener("click", () => {
        const outcome = page.addToKit(part.id, 1);
        if (!outcome.ok) {
          $("req-error").textContent = outcome.reason;
        }
      });
      for (const text of [part.name, part.category, part.stock === 0 ? "Out of stock" : String(part.stock), String(part.perKit)]) {
        const cell = document.createElement("td");
        cell.textContent = text;
        row.append(cell);
      }
      const action = document.createElement("td");
      action.append(add);
      row.append(action);
      body.append(row);
    }
  }

  static renderKit() {
    const list = $("kit-list");
    list.replaceChildren();
    const state = page.getState();
    $("kit-version").textContent = `(version ${state.kitVersion})`;
    if (state.kit.length === 0) {
      const empty = document.createElement("li");
      empty.className = "muted";
      empty.textContent = "Your kit is empty.";
      list.append(empty);
    }
    for (const line of state.kit) {
      const item = document.createElement("li");
      const qty = document.createElement("input");
      qty.type = "number";
      qty.min = "0";
      qty.value = String(line.quantity);
      qty.setAttribute("aria-label", `Quantity of ${line.name}`);
      qty.required = true;
      const undo = document.createElement("button");
      undo.type = "button";
      undo.className = "small";
      undo.textContent = "Restore " + line.quantity;
      undo.hidden = true;
      undo.addEventListener("click", () => {
        qty.value = String(line.quantity);
        editing(false);
        qty.focus();
      });
      qty.setAttribute("aria-describedby", "req-error");
      // Keep the committed kit intact until this row has a valid count.
      function editing(active, message = "") {
        page.editingQuantity = active;
        undo.hidden = !message;
        for (const other of list.querySelectorAll("input")) {
          if (other !== qty) other.readOnly = active;
        }
        qty.setAttribute("aria-invalid", String(Boolean(message)));
        $("req-error").textContent = message;
      }
      function validate() {
        const value = qty.valueAsNumber;
        const result = page.checkSetQuantity(line.id, value);
        editing(true, result.ok ? "" : result.reason + " Enter 0 to remove or restore the previous count.");
        return result.ok;
      }
      qty.addEventListener("input", validate);
      qty.addEventListener("keydown", (event) => {
        if (qty.readOnly) return;
        if (event.key === "Escape") {
          qty.value = String(line.quantity);
          editing(false);
        } else if (event.key === "Enter") {
          event.preventDefault();
          qty.blur();
        }
      });
      qty.addEventListener("blur", () => {
        if (qty.readOnly || !page.editingQuantity || !validate()) return;
        editing(false);
        if (qty.valueAsNumber !== line.quantity) page.setQuantity(line.id, qty.valueAsNumber);
      });
      item.append(qty, ` × ${line.name} `, undo);
      list.append(item);
    }
    $("req-error").textContent = "";
  }

  static renderReceipt() {
    const receipt = page.getState().latestReceipt;
    const box = $("receipt");
    box.replaceChildren();
    if (!receipt) {
      return;
    }
    const heading = document.createElement("h3");
    heading.textContent = `Request ${receipt.code} sent for ${receipt.name}, bench ${receipt.bench}`;
    const items = document.createElement("p");
    items.textContent = receipt.lines.map((line) => `${line.quantity} × ${line.name}`).join(", ");
    const pickup = document.createElement("p");
    pickup.className = "muted";
    pickup.textContent = receipt.pickup;
    box.className = "receipt";
    box.style.overflowWrap = "anywhere";
    box.append(heading, items);
    if (receipt.note) {
      const note = document.createElement("p");
      note.className = "receipt-note";
      note.style.whiteSpace = "pre-wrap";
      note.textContent = "Note for the technician: " + receipt.note;
      box.append(note);
    }
    box.append(pickup);
  }

  static buildBands() {
    const count = $("bands-five").checked ? 5 : 4;
    const defaults = count === 4 ? ["brown", "black", "orange", "gold"] : ["brown", "black", "black", "red", "brown"];
    const holder = $("bands-selects");
    holder.replaceChildren();
    for (let index = 0; index < count; index += 1) {
      const select = document.createElement("select");
      select.setAttribute("aria-label", `Band ${index + 1}`);
      for (const color of COLOR_NAMES) {
        select.append(new Option(color, color));
      }
      select.value = defaults[index];
      holder.append(select);
    }
  }

  static show(id, result, lines) {
    $(id).textContent = result.ok ? lines(result).join("\n") : `⚠ ${result.reason}`;
  }

  static onLed(event) {
    event.preventDefault();
    const result = page.ledResistor(Number($("led-supply").value), $("led-id").value, Number($("led-ma").value));
    BenchUi.show("led-out", result, (r) => [
      r.formula,
      `Next E12 value: ${r.standardE12Label}`,
      r.stockedResistor ? `${r.stockedResistor.powerOk ? "In stock" : "Check power rating"}: ${r.stockedResistor.name} → ${r.stockedResistor.actualMilliamps} mA. ${r.stockedResistor.powerNote}` : "No available resistor meets the calculated resistance.",
    ]);
  }

  static onDivider(event) {
    event.preventDefault();
    const result = page.voltageDivider(Number($("div-vin").value), Number($("div-r1").value), Number($("div-r2").value));
    BenchUi.show("div-out", result, (r) => [r.formula, `Vout = ${r.voutVolts} V, I = ${r.currentMilliamps} mA`, r.note]);
  }

  static onBands(event) {
    event.preventDefault();
    const bands = Array.from($("bands-selects").querySelectorAll("select"), (select) => select.value);
    const result = page.decodeBands(bands);
    BenchUi.show("bands-out", result, (r) => [
      `${r.label} ${r.tolerance}`,
      r.stockedResistor ? `In the bin: ${r.stockedResistor.name} (${r.stockedResistor.stock} on shelf)` : "No matching resistor on the shelf.",
    ]);
  }

  static onRequest(event) {
    event.preventDefault();
    const result = page.submitRequest({
      name: $("req-name").value,
      bench: Number($("req-bench").value),
      note: $("req-note").value,
      expectedVersion: page.version,
    });
    if (!result.ok) {
      $("req-error").textContent = result.reason;
      if (["name", "bench", "note"].includes(result.field)) {
        $("req-" + result.field).focus();
      }
      return;
    }
    $("request-form").reset();
  }
}

BenchUi.start();
