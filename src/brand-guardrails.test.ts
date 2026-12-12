// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Guards brand rules from the project brief across all source files. */
const SRC = join(process.cwd(), "src");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(tsx?|css|mdx?|json)$/.test(name) && !name.endsWith(".test.ts") ? [path] : [];
  });
}

const files = sourceFiles(SRC).map((path) => ({ path, text: readFileSync(path, "utf8") }));

describe("brand guardrails", () => {
  it("never adds trademark or registered symbols", () => {
    const offenders = files.filter((f) => /[™®]|&trade;|&reg;|\\u2122|\\u00ae/i.test(f.text));
    expect(offenders.map((f) => f.path)).toEqual([]);
  });

  it("calls the company Bo’s, not “Bo’s Nut Butter(s)”", () => {
    const offenders = files.filter((f) => /Bo['’]s Nut Butters?/i.test(f.text));
    expect(offenders.map((f) => f.path)).toEqual([]);
  });
});
