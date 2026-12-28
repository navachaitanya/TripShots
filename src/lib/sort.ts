/** Ways to order a gallery. `first` is the direction that is chosen at first. */
export const SORTS = {
  added: { label: "Upload date", first: "desc", up: "Oldest first", down: "Newest first" },
  taken: { label: "Date taken", first: "desc", up: "Oldest first", down: "Newest first" },
  namedate: { label: "Date in file name", first: "desc", up: "Oldest first", down: "Newest first" },
  name: { label: "File name", first: "asc", up: "A to Z", down: "Z to A" },
  number: { label: "File number", first: "asc", up: "Lowest first", down: "Highest first" },
  size: { label: "Size", first: "desc", up: "Smallest first", down: "Largest first" },
  type: { label: "File type", first: "asc", up: "Photos first", down: "Videos first" },
} as const;
export type SortKey = keyof typeof SORTS;
export type Sort = { by: SortKey; dir: "asc" | "desc" };
export const DEFAULT_SORT: Sort = { by: "added", dir: "desc" };

/** Reads "size-desc". Anything unknown gives the normal order. */
export function readSort(value: string | null): Sort {
  const [by, dir] = (value ?? "").split("-");
  return Object.hasOwn(SORTS, by) && (dir === "asc" || dir === "desc") ? { by: by as SortKey, dir } : DEFAULT_SORT;
}

export const extensionOf = (name: string) => name.match(/\.([a-z0-9]{1,5})$/i)?.[1].toUpperCase() ?? "";

const pad = (n: string | undefined) => (n ?? "0").padStart(2, "0");

/** The date in names such as 20261220_143001.jpg, IMG-20261220-WA0003.jpg or 2026-12-20 14.30.01.png, as local time. */
export function dateInName(name: string): string | null {
  for (const m of name.matchAll(/(?<!\d)((?:19|20)\d{2})[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12]\d|3[01])(?:(?:[-_ T.]|\sat\s){0,3}([01]\d|2[0-3])[-_.:h]?([0-5]\d)(?:[-_.:m]?([0-5]\d))?\d{0,3})?(?!\d)/g)) {
    const [, year, month, day, hour, minute, second] = m;
    // Refuses days that do not exist, such as 31 February.
    if (new Date(Date.UTC(+year, +month - 1, +day)).getUTCDate() !== +day) continue;
    return `${year}-${month}-${day}T${pad(hour)}:${pad(minute)}:${pad(second)}`;
  }
  return null;
}

/** The counter that cameras put in a name: 2001 in IMG_2001.HEIC, 3 in IMG-20261220-WA0003.jpg. */
export function numberInName(name: string): number | null {
  // The -1 that is added to equal names is not the number of the file.
  const base = name.replace(/\.[^.]*$/, "").replace(/(\d)-\d{1,2}$/, "$1");
  const groups = base.match(/\d+/g);
  return groups ? Number(groups.at(-1)!.slice(0, 15)) : null;
}
