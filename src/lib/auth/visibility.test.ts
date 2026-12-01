import { describe, expect, it, vi } from "vitest";
import {
  isContactScopedRole,
  isConversationVisibleTo,
  scopeContactsToAgent,
  stripContactEmbeds,
} from "./visibility";

describe("isConversationVisibleTo", () => {
  it("shows unassigned and own conversations only", () => {
    expect(isConversationVisibleTo(null, "u1")).toBe(true);
    expect(isConversationVisibleTo(undefined, "u1")).toBe(true);
    expect(isConversationVisibleTo("u1", "u1")).toBe(true);
    expect(isConversationVisibleTo("u2", "u1")).toBe(false);
    expect(isConversationVisibleTo("u2", undefined)).toBe(false);
  });
});

describe("isContactScopedRole", () => {
  it("scopes only agents (viewer intentionally unscoped)", () => {
    expect(isContactScopedRole("agent")).toBe(true);
    expect(isContactScopedRole("viewer")).toBe(false);
    expect(isContactScopedRole("admin")).toBe(false);
    expect(isContactScopedRole("owner")).toBe(false);
    expect(isContactScopedRole(null)).toBe(false);
  });
});

describe("scopeContactsToAgent", () => {
  it("applies the anti-join filters on the scope embed", () => {
    const builder = {
      neq: vi.fn(() => builder),
      is: vi.fn(() => builder),
    };
    expect(scopeContactsToAgent(builder, "u1")).toBe(builder);
    expect(builder.neq).toHaveBeenCalledWith("others_conv.assigned_agent_id", "u1");
    expect(builder.is).toHaveBeenCalledWith("others_conv", null);
  });
});

describe("stripContactEmbeds", () => {
  it("drops helper embeds and keeps contact fields", () => {
    const row = { id: "c1", name: "A", others_conv: [], tag_match: [{ tag_id: "t" }] };
    expect(stripContactEmbeds(row)).toEqual({ id: "c1", name: "A" });
  });
});
