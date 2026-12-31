import { describe, expect, it } from "vitest";
import { LOCAL_DATABASE_URL, loadConfig } from "./config.js";

describe("loadConfig", () => {
  it("uses defaults", () => {
    const c = loadConfig({});
    expect(c.port).toBe(3000);
    expect(c.launchDate).toBe("2026-12-28");
  });

  it("rejects a launch date that is not a Monday", () => {
    expect(() => loadConfig({ LAUNCH_DATE: "2027-01-05" })).toThrow(/Monday/);
  });

  it("falls back to the local database only outside production", () => {
    expect(loadConfig({}).databaseUrl).toBe(LOCAL_DATABASE_URL);
    expect(loadConfig({ DATABASE_URL: "postgres://x@db/h" }).databaseUrl).toBe("postgres://x@db/h");
    expect(() => loadConfig({ NODE_ENV: "production" })).toThrow(/DATABASE_URL/);
  });

  it("rejects a malformed port", () => {
    expect(() => loadConfig({ PORT: "abc" })).toThrow(/PORT/);
  });
});
