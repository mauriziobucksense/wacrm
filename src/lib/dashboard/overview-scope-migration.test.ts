import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// dashboard_overview is SECURITY DEFINER (bypasses RLS), so the per-agent
// scoping lives in SQL. These are cheap text guards on the dashboard agent-scope migration so a
// later rewrite of the function can't silently drop it.
const sql = readFileSync(
  join(
    process.cwd(),
    'supabase/migrations/20261211000000_dashboard_overview_agent_scope.sql'
  ),
  'utf8'
);

describe('dashboard_overview agent scope', () => {
  it('derives the role server-side and fails closed', () => {
    expect(sql).toContain('p.account_role::text INTO v_account, v_role');
    expect(sql).toContain(
      "v_scoped := COALESCE(v_role, 'viewer') NOT IN ('owner', 'admin');"
    );
  });

  it('scopes awaiting, failed and reply-turn CTEs to the assigned agent', () => {
    const scoped = sql.match(/\(NOT v_scoped OR c\.assigned_agent_id = v_user\)/g);
    // awaiting, failed, msgs, ai replies, period_msgs
    expect(scoped?.length).toBeGreaterThanOrEqual(5);
  });

  it('keeps the unassigned count account-wide', () => {
    const block = sql.slice(sql.indexOf("'unassigned', ("), sql.indexOf("'windowsClosing'"));
    expect(block).toContain('c.assigned_agent_id IS NULL');
    expect(block).not.toContain('v_scoped');
  });

  it('blanks pipeline, team stats and campaigns for scoped callers', () => {
    expect(sql).toContain("v_pipeline := '{\"pipelines\":[],\"stages\":[],\"stats\":[]}'::jsonb;");
    expect(sql).toContain("'team', CASE WHEN v_scoped THEN '[]'::jsonb ELSE");
    expect(sql).toContain('IF NOT v_scoped THEN');
    expect(sql).toContain("'scope', CASE WHEN v_scoped THEN 'agent' ELSE 'account' END");
  });

  it('keeps the function private to authenticated users', () => {
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.dashboard_overview(INTEGER, TEXT) FROM PUBLIC, anon;');
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.dashboard_overview(INTEGER, TEXT) TO authenticated;');
  });
});
