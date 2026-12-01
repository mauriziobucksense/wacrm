// ============================================================
// Per-agent visibility helpers — UI scoping, NOT a security boundary.
//
// RLS still lets every account member read every row; these helpers
// only decide what the interface fetches and shows. Keep every
// "who sees what" rule here so screens don't open-code their own.
//
// Rules:
//   - Conversations: agent/viewer see their own + unassigned
//     (owner/admin see everything). See ConversationList.
//   - Contacts: an agent does not see a contact whose conversation is
//     assigned to ANOTHER member. Contacts with no conversation, or
//     with an unassigned one, stay visible. Viewer is intentionally
//     unscoped here for now.
// ============================================================

import type { AccountRole } from "./roles";

/**
 * True when a conversation with this assignee is visible to `userId`
 * under the scoped (agent/viewer) rule: unassigned or assigned to them.
 */
export function isConversationVisibleTo(
  assignedAgentId: string | null | undefined,
  userId: string | null | undefined,
): boolean {
  return !assignedAgentId || assignedAgentId === userId;
}

/** True when the contacts list must hide contacts owned by other agents. */
export function isContactScopedRole(role: AccountRole | null): boolean {
  return role === "agent";
}

/**
 * Embed to add to a `contacts` select so `scopeContactsToAgent` can
 * anti-join on it. Its rows are stripped by `stripContactEmbeds`.
 */
export const CONTACT_SCOPE_EMBED = "others_conv:conversations(id)";

/** Embed for the tag filter (contacts having ANY of the given tags). */
export const CONTACT_TAG_MATCH_EMBED = "tag_match:contact_tags!inner(tag_id)";

interface ContactsFilterBuilder<Self> {
  neq(column: string, value: unknown): Self;
  is(column: string, value: null): Self;
}

/**
 * Anti-join: keep only contacts that have NO conversation assigned to
 * someone other than `userId`. `neq` also drops unassigned rows
 * (NULL <> x is not true), so the embedded set holds exactly the
 * "assigned to another member" conversations; `is null` keeps the
 * contact only when that set is empty. Requires CONTACT_SCOPE_EMBED
 * in the select.
 */
export function scopeContactsToAgent<Q extends ContactsFilterBuilder<Q>>(
  query: Q,
  userId: string,
): Q {
  return query.neq("others_conv.assigned_agent_id", userId).is("others_conv", null);
}

/** Remove the helper embeds so rows match the plain `Contact` shape. */
export function stripContactEmbeds<T extends object>(
  row: T,
): Omit<T, "others_conv" | "tag_match"> {
  const rest = { ...row } as T & { others_conv?: unknown; tag_match?: unknown };
  delete rest.others_conv;
  delete rest.tag_match;
  return rest;
}
