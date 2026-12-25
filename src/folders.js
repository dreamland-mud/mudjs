// Folders for the trigger and alias lists: a plain name on each entry, nothing
// more. An entry without one sits outside the folders, as it always did.

export const MAX_FOLDER = 40;

/** A typed folder name, ready to store. A name that differs from an existing
 *  one only by case joins it instead of starting a twin. */
export function cleanFolder(typed, existing) {
  const name = String(typed || '').trim().replace(/\s+/g, ' ').slice(0, MAX_FOLDER).trim();
  const low = name.toLowerCase();
  return existing.find(x => x.toLowerCase() === low) || name;
}

/** The folder names in use, sorted. folderOf(entry) gives '' or a name. */
export function folderNames(items, folderOf) {
  return [...new Set(items.map(folderOf).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

/** [{ name, items }]: the loose entries first (name ''), then each folder. */
export function groupByFolder(items, folderOf) {
  const names = folderNames(items, folderOf);
  return [''].concat(names).map(name => ({ name, items: items.filter(x => (folderOf(x) || '') === name) }));
}
