import { describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ after: vi.fn() }));
const { createRebuildQueue } = await import("./rebuild-pages");

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
/** A rebuild that finishes only when told to, logging when it starts and ends. */
function job(log: string[], name: string) {
  let finish!: () => void;
  const done = new Promise<void>((resolve) => (finish = resolve));
  return {
    run: async () => {
      log.push(`${name} start`);
      await done;
      log.push(`${name} end`);
    },
    finish: () => finish(),
  };
}

describe("rebuild queue", () => {
  it("makes a save wait until the rebuild already running has finished", async () => {
    const q = createRebuildQueue();
    const log: string[] = [];
    const a = job(log, "A");
    void q.reserve(a.run)();
    await tick();
    const saved = q.settle().then(() => log.push("B invalidates"));
    await tick();
    expect(log).toEqual(["A start"]);
    a.finish();
    await saved;
    // B's invalidation comes after A's rebuild stored its page, so it marks that page stale.
    expect(log).toEqual(["A start", "A end", "B invalidates"]);
  });

  it("runs rebuilds one at a time, in the order the saves reserved them", async () => {
    const q = createRebuildQueue();
    const log: string[] = [];
    const a = job(log, "A");
    const b = job(log, "B");
    const startA = q.reserve(a.run);
    const startB = q.reserve(b.run);
    // B's after() fires first; it still waits for A.
    void startB();
    void startA();
    await tick();
    expect(log).toEqual(["A start"]);
    a.finish();
    await tick();
    await tick();
    expect(log).toEqual(["A start", "A end", "B start"]);
    b.finish();
    await q.settle();
    expect(log.at(-1)).toBe("B end");
  });

  it("never holds a save for long, and a failed rebuild doesn't stop the queue", async () => {
    const q = createRebuildQueue();
    const stuck = job([], "stuck");
    void q.reserve(stuck.run)();
    const started = Date.now();
    await q.settle(50);
    expect(Date.now() - started).toBeLessThan(1000);
    stuck.finish();

    const log: string[] = [];
    void q.reserve(async () => {
      throw new Error("server busy");
    })();
    void q.reserve(async () => void log.push("after the failure"))();
    await q.settle();
    expect(log).toEqual(["after the failure"]);
  });
});
