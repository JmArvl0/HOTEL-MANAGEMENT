// One menu entry can hold several pages. Each page keeps its own section key, so alerts,
// HAVEN AI, saved addresses and Ctrl K still open it directly. Only the menu is shorter.
// Access is decided elsewhere: a family never adds or removes a page.
export type MenuFamily<K extends string> = {
  /** The page the menu entry opens. Its key also carries the entry's badge and shortcut. */
  main: K;
  /** The entry's name, when it is not the main page's own name. */
  label?: string;
  /** Pages shown as tabs, in order, with the name on each tab. */
  tabs?: readonly (readonly [page: K, name: string])[];
  /** Pages without a row of their own. A button on the main page, search or an alert opens them, and they show a link back. */
  linked?: readonly K[];
  /** Pages that already switch to and from the main page on their own. */
  paired?: readonly K[];
};
export type MenuFamilies<K extends string> = readonly MenuFamily<K>[];

export const familyOf = <K extends string>(families: MenuFamilies<K>, page: K) =>
  families.find(({ main, tabs, linked, paired }) =>
    main === page || tabs?.some(([tab]) => tab === page) || linked?.includes(page) || paired?.includes(page));

/** The menu entry that stands for a page. */
export const menuKey = <K extends string>(families: MenuFamilies<K>, page: K) => familyOf(families, page)?.main ?? page;

/** What the top bar calls a page: the menu entry's name above its tabs, the page's own name otherwise. */
export function pageHeading<K extends string>(families: MenuFamilies<K>, page: K, nameOf: (page: K) => string | undefined) {
  const family = familyOf(families, page);
  return family?.tabs && !family.linked?.includes(page) ? family.label ?? nameOf(family.main) : nameOf(page);
}

/** The menu entry that holds a page, when the page's own name does not say it. */
export function menuPlace<K extends string>(families: MenuFamilies<K>, page: K, nameOf: (page: K) => string | undefined) {
  const family = familyOf(families, page);
  const entry = family && (family.label ?? nameOf(family.main));
  return entry === nameOf(page) ? undefined : entry;
}

/** The menu groups with one row per family. A group left without rows is dropped. */
export function foldGroups<K extends string, Row extends { section: K; label: string }, Group extends { items: Row[] }>(
  families: MenuFamilies<K>, groups: Group[],
): Group[] {
  return groups.map(group => ({
    ...group,
    items: group.items.filter(row => menuKey(families, row.section) === row.section)
      .map(row => ({ ...row, label: familyOf(families, row.section)?.label ?? row.label })),
  })).filter(group => group.items.length > 0);
}
