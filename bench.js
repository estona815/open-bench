// Open Bench: the parts desk logic for a school makerspace.
// This module has no DOM code. The page (app.js) and the agent actions
// (site-actions.js) both call the same methods on App.page, so the assistant and the
// page's own buttons follow one set of rules.

/** Standard E12 resistor decade values. */
const E12 = [1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];

/** Resistor color code: digit and multiplier exponent per color, and tolerance. */
const COLORS = {
  black: { digit: 0, exp: 0 },
  brown: { digit: 1, exp: 1, tol: "±1%" },
  red: { digit: 2, exp: 2, tol: "±2%" },
  orange: { digit: 3, exp: 3 },
  yellow: { digit: 4, exp: 4 },
  green: { digit: 5, exp: 5, tol: "±0.5%" },
  blue: { digit: 6, exp: 6, tol: "±0.25%" },
  violet: { digit: 7, exp: 7, tol: "±0.1%" },
  grey: { digit: 8, exp: 8, tol: "±0.05%" },
  white: { digit: 9, exp: 9 },
  gold: { exp: -1, tol: "±5%" },
  silver: { exp: -2, tol: "±10%" },
};

/** The makerspace's shared parts bin. Stock is what is on the shelf right now. */
const CATALOG = [
  { id: "res-220", category: "Resistor", name: "Resistor 220 Ω, 1/4 W", ohms: 220, watts: 0.25, stock: 180, perKit: 20 },
  { id: "res-330", category: "Resistor", name: "Resistor 330 Ω, 1/4 W", ohms: 330, watts: 0.25, stock: 150, perKit: 20 },
  { id: "res-470", category: "Resistor", name: "Resistor 470 Ω, 1/4 W", ohms: 470, watts: 0.25, stock: 120, perKit: 20 },
  { id: "res-1k", category: "Resistor", name: "Resistor 1 kΩ, 1/4 W", ohms: 1000, watts: 0.25, stock: 200, perKit: 20 },
  { id: "res-2k2", category: "Resistor", name: "Resistor 2.2 kΩ, 1/4 W", ohms: 2200, watts: 0.25, stock: 90, perKit: 20 },
  { id: "res-4k7", category: "Resistor", name: "Resistor 4.7 kΩ, 1/4 W", ohms: 4700, watts: 0.25, stock: 110, perKit: 20 },
  { id: "res-10k", category: "Resistor", name: "Resistor 10 kΩ, 1/4 W", ohms: 10000, watts: 0.25, stock: 240, perKit: 20 },
  { id: "res-100k", category: "Resistor", name: "Resistor 100 kΩ, 1/4 W", ohms: 100000, watts: 0.25, stock: 60, perKit: 20 },
  { id: "led-red", category: "LED", name: "LED 5 mm red", forwardVolts: 2.0, maxMilliamps: 20, stock: 140, perKit: 10 },
  { id: "led-green", category: "LED", name: "LED 5 mm green", forwardVolts: 2.2, maxMilliamps: 20, stock: 95, perKit: 10 },
  { id: "led-blue", category: "LED", name: "LED 5 mm blue", forwardVolts: 3.0, maxMilliamps: 20, stock: 40, perKit: 10 },
  { id: "led-white", category: "LED", name: "LED 5 mm white", forwardVolts: 3.0, maxMilliamps: 20, stock: 0, perKit: 10 },
  { id: "cap-100n", category: "Capacitor", name: "Ceramic capacitor 100 nF, 50 V", stock: 300, perKit: 10 },
  { id: "cap-10u", category: "Capacitor", name: "Electrolytic capacitor 10 µF, 25 V", stock: 80, perKit: 10 },
  { id: "pot-10k", category: "Input", name: "Potentiometer 10 kΩ, linear", stock: 35, perKit: 4 },
  { id: "btn-tact", category: "Input", name: "Tactile push button, 6 mm", stock: 160, perKit: 10 },
  { id: "ldr", category: "Sensor", name: "Light-dependent resistor (LDR)", stock: 45, perKit: 4 },
  { id: "ntc-10k", category: "Sensor", name: "NTC thermistor 10 kΩ", stock: 30, perKit: 4 },
  { id: "npn-small", category: "Transistor", name: "NPN small-signal transistor, TO-92", stock: 70, perKit: 6 },
  { id: "breadboard-half", category: "Prototyping", name: "Half-size breadboard", stock: 18, perKit: 1 },
  { id: "jumper-pack", category: "Prototyping", name: "Jumper wire pack (40 pcs)", stock: 25, perKit: 1 },
];

/** Desk facts shown on the page and given to the assistant through the read action. */
const DESK = {
  pickup: "Requests are packed by the lab technician and picked up at the front desk the same day.",
  limits: "Each kit request takes up to 12 different parts. Each part has its own per-kit limit.",
  notSupported: [
    "Buying or shipping parts",
    "Soldering, 3D printing or laser-cutter bookings",
    "Parts that are not in the catalog",
    "Changing or cancelling a request after it is sent (ask the technician at the desk)",
  ],
};

const MAX_LINES = 12;

/**
 * Format an ohm value for people, such as 4.7 kΩ.
 *
 * :param ohms: Resistance in ohms.
 * :return: The formatted value.
 */
export function formatOhms(ohms) {
  const units = [[1e6, "MΩ"], [1e3, "kΩ"], [1, "Ω"], [1e-3, "mΩ"]];
  for (const [scale, unit] of units) {
    if (Math.abs(ohms) >= scale || scale === 1e-3) {
      const value = ohms / scale;
      return `${Number(value.toPrecision(3))} ${unit}`;
    }
  }
  return `${ohms} Ω`;
}

/**
 * Return the smallest E12 value that is at least the given resistance.
 *
 * :param ohms: The minimum resistance.
 * :return: The E12 value in ohms.
 */
export function nextE12(ohms) {
  let decade = Math.pow(10, Math.floor(Math.log10(ohms)));
  for (let round = 0; round < 2; round += 1) {
    for (const base of E12) {
      const value = Number((base * decade).toPrecision(3));
      if (value >= ohms - 1e-9) {
        return value;
      }
    }
    decade *= 10;
  }
  return Number((E12[0] * decade).toPrecision(3));
}

/** The page object: catalog, the visitor's kit, and sent requests. */
export class BenchDesk {
  constructor(catalog = CATALOG) {
    this.catalog = catalog.map((part) => ({ ...part }));
    this.kit = new Map();
    this.version = 0;
    this.requests = [];
    this.latestReceipt = null;
    this.listeners = new Set();
    this.counter = 0;
    this.editingQuantity = false;
    this.clock = () => new Date();
  }

  /** Subscribe to state changes; the page re-renders on each. */
  onChange(listener) {
    this.listeners.add(listener);
  }

  changed() {
    for (const listener of this.listeners) {
      listener(this);
    }
  }

  catalogIds() {
    return this.catalog.map((part) => part.id);
  }

  ledIds() {
    return this.catalog.filter((part) => part.category === "LED").map((part) => part.id);
  }

  part(id) {
    return this.catalog.find((part) => part.id === id);
  }

  /**
   * Return a plain JSON copy of the page state.
   *
   * :return: Today's date, the catalog, the kit with its version, desk facts and the latest receipt.
   */
  getState() {
    const now = this.clock();
    return {
      today: now.toISOString().slice(0, 10),
      todayLabel: now.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" }),
      catalog: this.catalog.map((part) => ({ ...part })),
      kit: this.kitLines(),
      kitVersion: this.version,
      desk: { ...DESK, notSupported: [...DESK.notSupported], maxDifferentParts: MAX_LINES },
      latestReceipt: this.latestReceipt ? JSON.parse(JSON.stringify(this.latestReceipt)) : null,
    };
  }

  kitLines() {
    const lines = [];
    for (const [id, quantity] of this.kit) {
      const part = this.part(id);
      lines.push({ id: id, name: part.name, quantity: quantity });
    }
    return lines;
  }

  /**
   * Search the catalog by words and category. Changes nothing.
   *
   * :param query: Words to match in the part name or id, or "".
   * :param category: A category name, or "" for all.
   * :return: The matching parts.
   */
  searchParts(query = "", category = "") {
    const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
    const matches = this.catalog.filter((part) => {
      if (category && part.category !== category) {
        return false;
      }
      const text = `${part.name} ${part.id} ${part.category}`.toLowerCase();
      return words.every((word) => text.includes(word));
    });
    return { ok: true, query: query, category: category, count: matches.length, parts: matches.map((part) => ({ ...part })) };
  }

  /**
   * Work out a series resistor for an LED. Changes nothing.
   *
   * :param supplyVolts: The supply voltage.
   * :param ledId: An LED from the catalog.
   * :param milliamps: The target current, at most the LED's maximum.
   * :return: The exact and standard resistance, the stocked resistor to use and its power.
   */
  ledResistor(supplyVolts, ledId, milliamps = 15) {
    const led = this.part(ledId);
    if (!led || led.category !== "LED") {
      return { ok: false, reason: "Pick an LED from the catalog.", field: "ledId" };
    }
    if (!(supplyVolts > 0) || supplyVolts > 24) {
      return { ok: false, reason: "The supply voltage must be more than 0 V and at most 24 V.", field: "supplyVolts" };
    }
    if (!(milliamps > 0) || milliamps > led.maxMilliamps) {
      return { ok: false, reason: `The current must be more than 0 mA and at most ${led.maxMilliamps} mA for ${led.name}.`, field: "milliamps" };
    }
    if (supplyVolts <= led.forwardVolts) {
      return { ok: false, reason: `${led.name} needs more than ${led.forwardVolts} V; a ${supplyVolts} V supply cannot light it through a resistor.`, field: "supplyVolts" };
    }
    const exact = (supplyVolts - led.forwardVolts) / (milliamps / 1000);
    const standard = nextE12(exact);
    const stocked = this.catalog
      .filter((part) => part.category === "Resistor" && part.stock > 0 && part.ohms >= exact - 1e-9)
      .sort((a, b) => a.ohms - b.ohms)[0] || null;
    const result = {
      ok: true,
      led: { id: led.id, name: led.name, forwardVolts: led.forwardVolts, stock: led.stock },
      supplyVolts: supplyVolts,
      targetMilliamps: milliamps,
      exactOhms: Number(exact.toFixed(1)),
      exactLabel: formatOhms(exact),
      standardE12Ohms: standard,
      standardE12Label: formatOhms(standard),
      formula: `R = (${supplyVolts} V − ${led.forwardVolts} V) / ${milliamps} mA = ${formatOhms(exact)}`,
      stockedResistor: null,
    };
    if (stocked) {
      const amps = (supplyVolts - led.forwardVolts) / stocked.ohms;
      const watts = amps * amps * stocked.ohms;
      result.stockedResistor = {
        id: stocked.id,
        name: stocked.name,
        ohms: stocked.ohms,
        stock: stocked.stock,
        actualMilliamps: Number((amps * 1000).toFixed(2)),
        powerWatts: Number(watts.toFixed(4)),
        powerOk: watts <= stocked.watts * 0.5,
        powerNote: watts <= stocked.watts * 0.5
          ? `${(watts * 1000).toFixed(1)} mW is under half of the ${stocked.watts} W rating.`
          : `${(watts * 1000).toFixed(1)} mW is over half of the ${stocked.watts} W rating; ask the technician for a bigger resistor.`,
      };
    }
    return result;
  }

  /**
   * Work out a voltage divider's output. Changes nothing.
   *
   * :param vin: Input voltage.
   * :param r1Ohms: The top resistor.
   * :param r2Ohms: The bottom resistor, across the output.
   * :return: Output voltage, current and resistor power, with no load attached.
   */
  voltageDivider(vin, r1Ohms, r2Ohms) {
    if (!(vin > 0) || vin > 48) {
      return { ok: false, reason: "The input voltage must be more than 0 V and at most 48 V.", field: "vin" };
    }
    if (!(r1Ohms > 0) || !(r2Ohms > 0)) {
      return { ok: false, reason: "Both resistors must be more than 0 Ω.", field: r1Ohms > 0 ? "r2Ohms" : "r1Ohms" };
    }
    const amps = vin / (r1Ohms + r2Ohms);
    const vout = vin * r2Ohms / (r1Ohms + r2Ohms);
    return {
      ok: true,
      vin: vin,
      r1: formatOhms(r1Ohms),
      r2: formatOhms(r2Ohms),
      voutVolts: Number(vout.toFixed(3)),
      currentMilliamps: Number((amps * 1000).toFixed(3)),
      r1PowerMilliwatts: Number((amps * amps * r1Ohms * 1000).toFixed(3)),
      r2PowerMilliwatts: Number((amps * amps * r2Ohms * 1000).toFixed(3)),
      formula: `Vout = ${vin} V × ${formatOhms(r2Ohms)} / (${formatOhms(r1Ohms)} + ${formatOhms(r2Ohms)})`,
      note: "Unloaded output. A load across R2 lowers it.",
    };
  }

  /**
   * Decode resistor color bands. Changes nothing.
   *
   * :param bands: 4 or 5 color names, first band first.
   * :return: The resistance, tolerance and any stocked resistor with that value.
   */
  decodeBands(bands) {
    const names = (bands || []).map((band) => String(band).trim().toLowerCase().replace("gray", "grey").replace("purple", "violet"));
    if (names.length !== 4 && names.length !== 5) {
      return { ok: false, reason: "Give 4 or 5 bands, first band first.", field: "bands" };
    }
    const digitCount = names.length - 2;
    let digits = 0;
    for (let index = 0; index < digitCount; index += 1) {
      const color = COLORS[names[index]];
      if (!color || color.digit === undefined) {
        return { ok: false, reason: `Band ${index + 1} (${names[index]}) is not a digit color.`, field: "bands" };
      }
      if (index === 0 && color.digit === 0) {
        return { ok: false, reason: "The first band cannot be black. The bands may be read from the wrong end.", field: "bands" };
      }
      digits = digits * 10 + color.digit;
    }
    const multiplier = COLORS[names[digitCount]];
    if (!multiplier || multiplier.exp > 9) {
      return { ok: false, reason: `Band ${digitCount + 1} (${names[digitCount]}) is not a multiplier color.`, field: "bands" };
    }
    const tolerance = COLORS[names[digitCount + 1]];
    if (!tolerance || !tolerance.tol) {
      return { ok: false, reason: `Band ${digitCount + 2} (${names[digitCount + 1]}) is not a tolerance color.`, field: "bands" };
    }
    const ohms = Number((digits * Math.pow(10, multiplier.exp)).toPrecision(6));
    const stocked = this.catalog.find((part) => part.category === "Resistor" && part.stock > 0 && part.ohms === ohms) || null;
    return {
      ok: true,
      bands: names,
      ohms: ohms,
      label: formatOhms(ohms),
      tolerance: tolerance.tol,
      stockedResistor: stocked ? { id: stocked.id, name: stocked.name, stock: stocked.stock } : null,
    };
  }

  /**
   * Check a kit change without making it.
   *
   * :param id: Part id.
   * :param quantity: The new quantity in the kit, 0 to remove.
   * :return: {ok: true} or a refusal.
   */
  checkSetQuantity(id, quantity) {
    const part = this.part(id);
    if (!part) {
      return { ok: false, reason: "That part is not in the catalog.", field: "id" };
    }
    if (!Number.isInteger(quantity) || quantity < 0) {
      return { ok: false, reason: "The quantity must be a whole number, 0 or more.", field: "quantity" };
    }
    if (quantity > part.perKit) {
      return { ok: false, reason: `A kit can hold at most ${part.perKit} of ${part.name}.`, field: "quantity" };
    }
    if (quantity > part.stock) {
      return { ok: false, reason: part.stock === 0 ? `${part.name} is out of stock.` : `Only ${part.stock} of ${part.name} are on the shelf.`, field: "quantity" };
    }
    if (quantity > 0 && !this.kit.has(id) && this.kit.size >= MAX_LINES) {
      return { ok: false, reason: `A kit takes at most ${MAX_LINES} different parts.`, field: "id" };
    }
    return { ok: true };
  }

  pendingEdit() {
    return { ok: false, field: "quantity", reason: "Finish the quantity edit or press Escape to keep the previous count." };
  }

  /**
   * Set how many of one part are in the kit. 0 removes it.
   *
   * :return: The updated state, or a refusal that changes nothing.
   */
  setQuantity(id, quantity) {
    if (this.editingQuantity) return this.pendingEdit();
    const check = this.checkSetQuantity(id, quantity);
    if (!check.ok) {
      return check;
    }
    if (quantity === 0) {
      this.kit.delete(id);
    } else {
      this.kit.set(id, quantity);
    }
    this.version += 1;
    this.changed();
    return { ok: true, kit: this.kitLines(), kitVersion: this.version };
  }

  /**
   * Add to the quantity already in the kit.
   *
   * :return: The updated state, or a refusal that changes nothing.
   */
  addToKit(id, quantity) {
    if (!Number.isInteger(quantity) || quantity < 1) {
      return { ok: false, reason: "Add at least 1.", field: "quantity" };
    }
    return this.setQuantity(id, (this.kit.get(id) || 0) + quantity);
  }

  /** Empty the kit. */
  clearKit() {
    this.editingQuantity = false;
    this.kit.clear();
    this.version += 1;
    this.changed();
    return { ok: true, kit: [], kitVersion: this.version };
  }

  /**
   * Check a kit request without sending it. Used by the page form and the confirmation dialog.
   *
   * :param args: name, bench, optional note, and expectedVersion.
   * :return: {ok: true, name, bench, note, lines} or a refusal.
   */
  checkRequest(args) {
    if (this.editingQuantity) return this.pendingEdit();
    const name = typeof args.name === "string" ? args.name.trim() : "";
    const note = typeof args.note === "string" ? args.note.trim() : "";
    if (this.kit.size === 0) {
      return { ok: false, reason: "The kit is empty. Add parts first.", field: "kit" };
    }
    if (args.expectedVersion !== this.version) {
      return { ok: false, reason: "The kit changed since it was read. Read it again and check it with the visitor.", field: "expectedVersion" };
    }
    const nameSize = Array.from(name).length;
    if (nameSize < 2 || nameSize > 60) {
      return { ok: false, reason: "Enter your name (2 to 60 characters).", field: "name" };
    }
    // Use the same pickup label in the manual form and agent review.
    // Keep combining marks and joiners in names that contain a letter or number.
    if (!/[\p{L}\p{N}]/u.test(name.replace(/\p{Default_Ignorable_Code_Point}/gu, ""))) {
      return { ok: false, reason: "Use at least one visible letter or number in the pickup name.", field: "name" };
    }
    if (args.note != null && typeof args.note !== "string") {
      return { ok: false, reason: "Enter the technician note as text.", field: "note" };
    }
    if (!Number.isInteger(args.bench) || args.bench < 1 || args.bench > 24) {
      return { ok: false, reason: "The bench number must be from 1 to 24.", field: "bench" };
    }
    if (Array.from(note).length > 200) {
      return { ok: false, reason: "The note can be at most 200 characters.", field: "note" };
    }
    for (const [id, quantity] of this.kit) {
      const part = this.part(id);
      if (quantity > part.stock) {
        return { ok: false, reason: `Only ${part.stock} of ${part.name} are left now. Change the kit first.`, field: "kit" };
      }
    }
    return { ok: true, name: name, bench: args.bench, note: note, lines: this.kitLines() };
  }

  /**
   * Send the kit request to the lab technician: takes the parts off the shelf count,
   * empties the kit and returns a pickup code.
   *
   * :return: The receipt, or a refusal that changes nothing.
   */
  submitRequest(args) {
    const check = this.checkRequest(args);
    if (!check.ok) {
      return check;
    }
    for (const line of check.lines) {
      this.part(line.id).stock -= line.quantity;
    }
    this.counter += 1;
    const receipt = {
      ok: true,
      code: `OB-${String(1000 + this.counter)}`,
      name: check.name,
      bench: check.bench,
      note: check.note,
      lines: check.lines,
      sentAt: this.clock().toISOString(),
      pickup: DESK.pickup,
    };
    this.requests.push(receipt);
    this.latestReceipt = receipt;
    this.kit.clear();
    this.version += 1;
    this.changed();
    return JSON.parse(JSON.stringify(receipt));
  }
}

/** Holds the one page object shared by the page, the actions and the assistant mount. */
export class App {
  static page = new BenchDesk();
}

export const COLOR_NAMES = Object.keys(COLORS);
export const CATEGORIES = [...new Set(CATALOG.map((part) => part.category))];
