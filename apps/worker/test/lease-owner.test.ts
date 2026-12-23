import { describe, expect, it } from "vitest";
import { createLeaseOwner } from "../src/entrypoints/worker-main.js";

describe("worker lease owner", () => {
  it("assigns a distinct owner to each worker instance even when container PIDs repeat", () => {
    const owners = Array.from({ length: 32 }, () => createLeaseOwner());
    expect(new Set(owners).size).toBe(owners.length);
    for (const owner of owners) {
      expect(owner.startsWith(`worker-${process.pid}-`)).toBe(true);
      expect(owner.length).toBeGreaterThan(`worker-${process.pid}-`.length);
    }
  });
});
