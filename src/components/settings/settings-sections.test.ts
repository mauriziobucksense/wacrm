import { describe, expect, it } from 'vitest';
import {
  RAIL_GROUPS,
  SECTION_META,
  SETTINGS_SECTIONS,
  isSectionAllowed,
  isWorkspaceSection,
  resolveAllowedSection,
} from './settings-sections';

const WORKSPACE = [
  'whatsapp',
  'templates',
  'quick-replies',
  'inbox',
  'fields',
  'deals',
  'members',
  'api',
] as const;

describe('workspace sections', () => {
  it('are exactly the Workspace rail group', () => {
    const fromMeta = SETTINGS_SECTIONS.filter(isWorkspaceSection);
    expect([...fromMeta].sort()).toEqual([...WORKSPACE].sort());
    expect(RAIL_GROUPS.map((g) => g.group)).toContain('workspace');
  });

  it('keeps overview and the Account group open to everyone', () => {
    for (const s of ['overview', 'profile', 'security', 'appearance'] as const) {
      expect(SECTION_META[s].group).not.toBe('workspace');
      expect(isSectionAllowed(s, false)).toBe(true);
    }
  });

  it('hides every workspace section without workspace access', () => {
    for (const s of WORKSPACE) {
      expect(isSectionAllowed(s, false)).toBe(false);
      expect(isSectionAllowed(s, true)).toBe(true);
    }
  });
});

describe('resolveAllowedSection', () => {
  it('lets admin/owner open any workspace tab', () => {
    for (const s of WORKSPACE) {
      expect(resolveAllowedSection(s, true)).toBe(s);
    }
  });

  it('sends agent/viewer from a workspace tab to the overview', () => {
    for (const s of WORKSPACE) {
      expect(resolveAllowedSection(s, false)).toBe('overview');
    }
  });

  it('also blocks legacy tab names that map onto workspace sections', () => {
    expect(resolveAllowedSection('tags', false)).toBe('overview');
    expect(resolveAllowedSection('custom-fields', false)).toBe('overview');
    expect(resolveAllowedSection('tags', true)).toBe('fields');
  });

  it('keeps account tabs for everyone', () => {
    expect(resolveAllowedSection('profile', false)).toBe('profile');
    expect(resolveAllowedSection('security', false)).toBe('security');
    expect(resolveAllowedSection('appearance', false)).toBe('appearance');
  });

  it('falls back to overview for unknown or missing tabs', () => {
    expect(resolveAllowedSection(null, false)).toBe('overview');
    expect(resolveAllowedSection('nope', true)).toBe('overview');
  });
});
