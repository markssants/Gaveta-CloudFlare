import type { Category, ImportRecord, LinkItem } from './types';

/** Retrato curto dos campos que você pode mudar: se mudar, o item foi mexido depois da importação */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

export const linkPrint = (l: Omit<LinkItem, 'id'> | LinkItem) =>
  hash(JSON.stringify([l.url, l.title, l.note, l.categoryId ?? null, !!l.favorite, !!l.pinned, !!l.later, !!l.important]));

export const categoryPrint = (c: Omit<Category, 'id'> | Category) =>
  hash(JSON.stringify([c.name, c.emoji, c.color, c.parentId ?? null, !!c.favorite]));

export type UndoPlan = {
  links: LinkItem[];
  categories: Category[];
  /** Links que você editou, favoritou ou moveu: ficam onde estão */
  keptLinks: LinkItem[];
  /** Gavetas mexidas, ou que ainda guardam algo que fica */
  keptCategories: Category[];
};

/** Decide o que sai ao desfazer: só o que a importação criou e ninguém mexeu depois */
export function planUndo(rec: ImportRecord, all: { links: LinkItem[]; categories: Category[] }): UndoPlan {
  const mine = all.links.filter((l) => l.importId === rec.id);
  const links = mine.filter((l) => rec.linkPrints[l.id] === linkPrint(l));
  const keptLinks = mine.filter((l) => rec.linkPrints[l.id] !== linkPrint(l));

  const leaving = new Set(links.map((l) => l.id));
  const myCats = all.categories.filter((c) => c.importId === rec.id);
  const removable = new Set(myCats.filter((c) => rec.categoryPrints[c.id] === categoryPrint(c)).map((c) => c.id));
  // Uma gaveta só sai se ficar vazia: sem links que ficam e sem subpastas que ficam
  let changed = true;
  while (changed) {
    changed = false;
    for (const id of removable) {
      const holdsLink = all.links.some((l) => l.categoryId === id && !leaving.has(l.id));
      const holdsFolder = all.categories.some((c) => c.parentId === id && !removable.has(c.id));
      if (holdsLink || holdsFolder) {
        removable.delete(id);
        changed = true;
      }
    }
  }
  return {
    links,
    keptLinks,
    categories: myCats.filter((c) => removable.has(c.id)),
    keptCategories: myCats.filter((c) => !removable.has(c.id)),
  };
}
