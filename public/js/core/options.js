// Port of vietify/options.py: per-language options (name -> one of a fixed set).

import { OPTIONS } from "../rules/generated.js";

export const CHOICES = OPTIONS;
export const DEFAULTS = Object.fromEntries(Object.entries(CHOICES).map(([name, values]) => [name, values[0]]));

/** Defaults + `options`, validated. Throws for an unknown option or value. */
export function resolveOptions(options = {}) {
  const resolved = { ...DEFAULTS };
  for (const [name, value] of Object.entries(options ?? {})) {
    if (!Object.hasOwn(CHOICES, name)) throw new Error(`unknown option ${name}; known: ${Object.keys(CHOICES).join(", ")}`);
    if (!CHOICES[name].includes(value)) {
      throw new Error(`option ${name} has no value ${value}; choose from ${CHOICES[name].join(", ")}`);
    }
    resolved[name] = value;
  }
  return resolved;
}
