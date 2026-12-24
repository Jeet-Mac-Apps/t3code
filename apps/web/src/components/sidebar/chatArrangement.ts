/** The hand-made order and nesting of chats inside their project folders. */
export interface ChatArrangement {
  readonly order: ReadonlyArray<string>;
  readonly parents: Readonly<Record<string, string>>;
}

export type DropZone = "before" | "after" | "into";

function isWithin(parents: ChatArrangement["parents"], key: string, ancestor: string): boolean {
  const seen = new Set<string>();
  for (let at: string | undefined = key; at !== undefined && !seen.has(at); at = parents[at]) {
    if (at === ancestor) return true;
    seen.add(at);
  }
  return false;
}

/**
 * Lays out one folder's chats, given in their default order. Chats never placed by hand stay on
 * top in that order; a nested chat follows its parent while the parent is in the same list.
 */
export function arrangeChats(
  keys: ReadonlyArray<string>,
  { order, parents }: ChatArrangement,
): Array<{ key: string; depth: number }> {
  const rank = new Map(order.map((key, index) => [key, index]));
  const sorted = keys.toSorted((a, b) => (rank.get(a) ?? -1) - (rank.get(b) ?? -1));
  const present = new Set(keys);
  const parentOf = (key: string) => {
    const parent = parents[key];
    return parent !== undefined && present.has(parent) ? parent : undefined;
  };
  const rows: Array<{ key: string; depth: number }> = [];
  const visit = (parent: string | undefined, depth: number) => {
    for (const key of sorted) {
      if (parentOf(key) !== parent) continue;
      rows.push({ key, depth });
      visit(key, depth + 1);
    }
  };
  visit(undefined, 0);
  return rows;
}

/** Drops `dragged` beside or under `target`, both in the folder whose chats are `keys`. */
export function moveChat(
  keys: ReadonlyArray<string>,
  arrangement: ChatArrangement,
  dragged: string,
  target: string,
  zone: DropZone,
): ChatArrangement {
  if (!keys.includes(dragged) || !keys.includes(target)) return arrangement;
  if (isWithin(arrangement.parents, target, dragged)) return arrangement;
  const parents: Record<string, string> = { ...arrangement.parents };
  delete parents[dragged];
  const parent = zone === "into" ? target : arrangement.parents[target];
  if (parent !== undefined) parents[dragged] = parent;
  const flat = arrangeChats(keys, arrangement)
    .map((row) => row.key)
    .filter((key) => key !== dragged);
  flat.splice(flat.indexOf(target) + (zone === "before" ? 0 : 1), 0, dragged);
  const here = new Set(keys);
  return { order: [...arrangement.order.filter((key) => !here.has(key)), ...flat], parents };
}
