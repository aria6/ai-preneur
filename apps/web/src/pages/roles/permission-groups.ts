import {
  PERMISSION_DEFINITIONS,
  type Permission,
  type PermissionDefinition,
} from '@ai-preneur/shared';

import { NAV_LINKS } from '../../lib/navigation';

export interface PermissionSection {
  /** Empty when the category has no sub-headings. */
  title: string;
  items: PermissionDefinition[];
}

export interface PermissionGroup {
  category: string;
  sections: PermissionSection[];
  keys: Permission[];
}

/** Catalog grouped by category, then section, in catalog (= sidebar) order. */
export const PERMISSION_GROUPS: readonly PermissionGroup[] = (() => {
  const groups: PermissionGroup[] = [];
  for (const definition of PERMISSION_DEFINITIONS) {
    let group = groups.find((g) => g.category === definition.category);
    if (!group) {
      group = { category: definition.category, sections: [], keys: [] };
      groups.push(group);
    }
    const title = definition.section ?? '';
    let section = group.sections.find((s) => s.title === title);
    if (!section) {
      section = { title, items: [] };
      group.sections.push(section);
    }
    section.items.push(definition);
    group.keys.push(definition.key);
  }
  return groups;
})();

export const PERMISSION_COUNT = PERMISSION_DEFINITIONS.length;

export const PERMISSION_BY_KEY: ReadonlyMap<Permission, PermissionDefinition> = new Map(
  PERMISSION_DEFINITIONS.map((definition) => [definition.key, definition]),
);

/** Sidebar menus a permission unlocks, e.g. "Publisher AIgent, Akun Sosial Media". */
export function menusFor(permission: Permission): string[] {
  return NAV_LINKS.filter((link) => link.permission === permission).map((link) => link.label);
}

/** Checked permissions that depend on `permission` (it cannot be unchecked while they are). */
export function dependentsOf(
  permission: Permission,
  selected: ReadonlySet<Permission>,
): PermissionDefinition[] {
  return PERMISSION_DEFINITIONS.filter((d) => d.requires === permission && selected.has(d.key));
}
