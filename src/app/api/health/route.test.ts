import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const state = vi.hoisted(() => ({ source: "files", read: () => [] as unknown[] }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/config/env", () => ({ getEnv: () => ({ PRODUCT_SOURCE: state.source }) }));
vi.mock("@/lib/products", () => ({ readAllProducts: () => state.read() }));

describe("GET /api/health", () => {
  beforeEach(() => {
    state.source = "files";
    state.read = () => [];
  });

  it("returns a non-cacheable success response without exposing configuration", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("checks the database when products come from it", async () => {
    state.source = "database";
    expect((await GET()).status).toBe(200);
  });

  it("answers 503, without details, when the database can't be read", async () => {
    state.source = "database";
    state.read = () => {
      throw new Error("The database schema is at version 0; this code needs 1.");
    };
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "error" });
    expect(error).toHaveBeenCalled();
  });
});
