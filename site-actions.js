// Registers Open Bench's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
// Every action wraps a method of App.page in bench.js; no rule is copied here.
import { App, CATEGORIES, COLOR_NAMES } from "./bench.js";

const page = App.page;

/** Wrap the page's methods as actions the agents can call. */
class SiteActions {
  static registerActions(actions) {
    for (const definition of SiteActions.definitions()) {
      actions.register(definition);
    }
  }

  static definitions() {
    return [
      {
        name: "get_bench_state",
        description: "Read the makerspace parts catalog (with live shelf stock and per-kit limits), the visitor's current kit with its kitVersion, desk rules, what the desk cannot do, today's date and the latest request receipt.",
        effect: "read",
        inputSchema: { type: "object", properties: {}, additionalProperties: false },
        execute: () => page.getState(),
      },
      {
        name: "search_parts",
        description: "Search the catalog by words and optional category. Returns matching parts with stock. Changes nothing.",
        effect: "read",
        inputSchema: {
          type: "object",
          additionalProperties: false,
          properties: {
            query: { type: "string", maxLength: 80, description: "Words to match, such as 'red led' or '10k'. Empty for all." },
            category: { type: "string", enum: ["", ...CATEGORIES], description: "A category, or empty for all." },
          },
        },
        execute: (args) => page.searchParts(args.query || "", args.category || ""),
      },
      {
        name: "calc_led_resistor",
        description: "Work out the series resistor for one catalog LED on a given supply: exact value, next E12 value, the smallest stocked resistor that is safe, its real current and power. Changes nothing.",
        effect: "read",
        inputSchema: {
          type: "object",
          additionalProperties: false,
          required: ["supplyVolts", "ledId"],
          properties: {
            supplyVolts: { type: "number", minimum: 0, maximum: 48, description: "Supply voltage in volts, from the visitor." },
            ledId: { type: "string", enum: page.ledIds(), description: "LED id from the catalog." },
            milliamps: { type: "number", minimum: 0, maximum: 100, description: "Target LED current in mA. Default 15." },
          },
        },
        execute: (args) => page.ledResistor(args.supplyVolts, args.ledId, args.milliamps ?? 15),
      },
      {
        name: "calc_voltage_divider",
        description: "Work out the unloaded output voltage, current and resistor power of a two-resistor voltage divider. Changes nothing.",
        effect: "read",
        inputSchema: {
          type: "object",
          additionalProperties: false,
          required: ["vin", "r1Ohms", "r2Ohms"],
          properties: {
            vin: { type: "number", minimum: 0, maximum: 100, description: "Input voltage in volts." },
            r1Ohms: { type: "number", minimum: 0, maximum: 100000000, description: "Top resistor in ohms (10k is 10000)." },
            r2Ohms: { type: "number", minimum: 0, maximum: 100000000, description: "Bottom resistor, across the output, in ohms." },
          },
        },
        execute: (args) => page.voltageDivider(args.vin, args.r1Ohms, args.r2Ohms),
      },
      {
        name: "decode_resistor_bands",
        description: "Decode a 4- or 5-band resistor color code into ohms and tolerance, and say whether the bin stocks that value. Changes nothing.",
        effect: "read",
        inputSchema: {
          type: "object",
          additionalProperties: false,
          required: ["bands"],
          properties: {
            bands: {
              type: "array",
              minItems: 4,
              maxItems: 5,
              items: { type: "string", enum: [...COLOR_NAMES, "gray", "purple"] },
              description: "Band colors in order, first band first.",
            },
          },
        },
        execute: (args) => page.decodeBands(args.bands),
      },
      {
        name: "add_to_kit",
        description: "Add a quantity of one catalog part to the visitor's visible kit, keeping what is there. Returns the kit and new kitVersion, or ok false with the site's reason. Does not send anything.",
        effect: "write",
        inputSchema: {
          type: "object",
          additionalProperties: false,
          required: ["id", "quantity"],
          properties: {
            id: { type: "string", enum: page.catalogIds(), description: "Part id from the catalog." },
            quantity: { type: "integer", minimum: 1, maximum: 50, description: "How many to add." },
          },
        },
        execute: (args) => page.addToKit(args.id, args.quantity),
      },
      {
        name: "set_kit_quantity",
        description: "Set the quantity of one part in the visitor's kit; 0 removes it. Returns the kit and new kitVersion, or ok false with the reason. Does not send anything.",
        effect: "write",
        inputSchema: {
          type: "object",
          additionalProperties: false,
          required: ["id", "quantity"],
          properties: {
            id: { type: "string", enum: page.catalogIds(), description: "Part id from the catalog." },
            quantity: { type: "integer", minimum: 0, maximum: 50, description: "The new quantity, 0 to remove." },
          },
        },
        execute: (args) => page.setQuantity(args.id, args.quantity),
      },
      {
        name: "submit_kit_request",
        description: "Send the current kit to the lab technician for packing. The browser asks the visitor to confirm first. It takes the parts off the shelf count, empties the kit and returns a pickup code. The site refuses a stale expectedVersion.",
        effect: "irreversible",
        inputSchema: {
          type: "object",
          additionalProperties: false,
          required: ["name", "bench", "expectedVersion"],
          properties: {
            name: { type: "string", minLength: 1, maxLength: 80, description: "The name the visitor gave." },
            bench: { type: "integer", minimum: 0, maximum: 99, description: "The visitor's bench number." },
            note: { type: "string", maxLength: 200, description: "Optional note for the technician, from the visitor." },
            expectedVersion: { type: "integer", minimum: 0, description: "The latest kitVersion in this turn: from website_get_bench_state, or from a kit change made after that read." },
          },
        },
        execute: (args) => page.submitRequest(args),
      },
    ];
  }
}

export const registerActions = SiteActions.registerActions;
