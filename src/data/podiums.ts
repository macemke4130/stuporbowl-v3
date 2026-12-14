// Build time: each race's podiums, from src/pages/archive/stupor-bowl-<number>/_podiums.ts.
// (The underscore keeps Astro from treating the file as a page or endpoint.)
//
// A race's _podiums.ts exports a list of podiums; each podium becomes its own table on the race page:
//
//   import type { Podium } from "../../../data/podiums";
//
//   export const podiums: Podium[] = [
//     {
//       raceType: "Stupor",           // "Stupor" or "Speed"; leave out for special podiums
//       category: "Women",            // "Women", "Trans and Gender Non-Conforming" or "Open"
//       places: [
//         { place: 1, name: "Jane Doe" },
//         { place: 2, name: "Sam Roe", note: "Tie" },
//         { place: 2, name: "Alex Poe", note: "Tie" },
//         { place: 3, name: "Dan Balestri", note: "DQ", footnote: "Dan was disqualified for ..." },
//       ],
//     },
//     { title: "First Out of Towner", places: [{ place: 1, name: "Pat Lee" }] },
//   ];
//
// The title defaults to "<raceType> Race: <category>" (e.g. "Stupor Race: Women"); special podiums need their own title.
// Tables are shown Stupor podiums first, then Speed, then everything else, each group in the order written.
// Names are written however each racer prefers. A racer who doesn't want their name published gets name: "redacted",
// which shows as a solid bar (and "Name redacted" to screen readers). Notes ("Tie", a disqualification, ...) get their own column, which only
// appears in a table if one of its places has a note.
// A footnote is a longer explanation (plain text): its place's Note cell gets a superscript number linking to it, and the
// explanations are listed under the last table as "Notes", numbered 1, 2, 3 across the whole page in display order.

export const raceTypes = ["Stupor", "Speed"] as const;
export const raceCategories = ["Women", "Trans and Gender Non-Conforming", "Open"] as const;

export type RaceType = (typeof raceTypes)[number];
export type RaceCategory = (typeof raceCategories)[number];

export interface PodiumPlace {
  /** 1 for 1st; 0 is allowed ("0th") and sorts first. Two places with the same number are a tie. */
  place: number;
  /** As the racer prefers to be listed, or "redacted" to withhold it. */
  name: string;
  /** Short, shown in the Note column, e.g. "Tie", "DQ" or "See below". */
  note?: string;
  /** A longer explanation, listed under the tables and linked from the Note column by number. */
  footnote?: string;
}

export interface Podium {
  /** Required unless raceType is set. */
  title?: string;
  raceType?: RaceType;
  category?: RaceCategory;
  places: PodiumPlace[];
}

/** A place ready to render; footnoteNumber is its footnote's number on the page. */
export interface ResolvedPlace {
  place: number;
  name: string;
  /** The name was "redacted": show a bar instead. */
  redacted: boolean;
  note?: string;
  footnoteNumber?: number;
}

/** A podium ready to render: titled, with its places in order. */
export interface ResolvedPodium {
  title: string;
  raceType?: RaceType;
  category?: RaceCategory;
  places: ResolvedPlace[];
  /** Whether the table needs a Note column (a place has a note or a footnote). */
  hasNotes: boolean;
}

export interface Footnote {
  number: number;
  text: string;
}

const podiumModules = import.meta.glob<{ podiums?: unknown }>("../pages/archive/stupor-bowl-*/_podiums.ts", { eager: true });

// Astro doesn't type-check during a build, so the data is checked here too.
const validate = (raceNumber: number, podiums: unknown): Podium[] => {
  const where = `src/pages/archive/stupor-bowl-${raceNumber}/_podiums.ts`;

  if (!Array.isArray(podiums)) {
    throw new Error(`${where} must export "podiums", a list of podiums.`);
  }

  return podiums.map((podium, index) => {
    const which = `${where}, podium ${index + 1}`;

    if (typeof podium !== "object" || podium === null) throw new Error(`${which} isn't an object.`);

    const { title, raceType, category, places } = podium as Record<string, unknown>;

    if (title !== undefined && (typeof title !== "string" || title.trim() === "")) {
      throw new Error(`${which}: "title" must be a non-empty string.`);
    }
    if (raceType !== undefined && !raceTypes.includes(raceType as RaceType)) {
      throw new Error(`${which}: "raceType" must be ${raceTypes.map((type) => `"${type}"`).join(" or ")}, not "${raceType}".`);
    }
    if (category !== undefined && !raceCategories.includes(category as RaceCategory)) {
      throw new Error(`${which}: "category" must be one of ${raceCategories.map((name) => `"${name}"`).join(", ")}, not "${category}".`);
    }
    if (title === undefined && raceType === undefined) {
      throw new Error(`${which}: needs a "title" (or a "raceType" to make one from).`);
    }
    if (!Array.isArray(places) || places.length === 0) {
      throw new Error(`${which}: "places" must be a list with at least one place.`);
    }

    places.forEach((entry, placeIndex) => {
      const where = `${which}, place ${placeIndex + 1}`;
      const { place, name, note, footnote } = (entry ?? {}) as Record<string, unknown>;

      if (!Number.isInteger(place) || (place as number) < 0) throw new Error(`${where}: "place" must be a whole number, 0 or more.`);
      if (typeof name !== "string" || name.trim() === "") throw new Error(`${where}: "name" must be a non-empty string.`);
      if (note !== undefined && (typeof note !== "string" || note.trim() === "")) throw new Error(`${where}: "note" must be a non-empty string.`);
      if (footnote !== undefined && (typeof footnote !== "string" || footnote.trim() === "")) {
        throw new Error(`${where}: "footnote" must be a non-empty string.`);
      }
    });

    return podium as Podium;
  });
};

const titleFor = (podium: Podium) => podium.title?.trim() || (podium.category ? `${podium.raceType}: ${podium.category}` : `${podium.raceType} Race`);

// Stupor podiums, then Speed, then everything else.
const groupOrder = (podium: Podium) => (podium.raceType === "Stupor" ? 0 : podium.raceType === "Speed" ? 1 : 2);

/** A race's podiums in display order, and their footnotes numbered in that order. Empty if the race has no _podiums.ts. */
export const getPodiums = (raceNumber: number): { podiums: ResolvedPodium[]; footnotes: Footnote[] } => {
  const module = podiumModules[`../pages/archive/stupor-bowl-${raceNumber}/_podiums.ts`];

  if (!module) return { podiums: [], footnotes: [] };

  const footnotes: Footnote[] = [];

  const podiums = validate(raceNumber, module.podiums)
    .map((podium, index) => ({ podium, index }))
    .sort((a, b) => groupOrder(a.podium) - groupOrder(b.podium) || a.index - b.index)
    .map(({ podium }) => ({
      title: titleFor(podium),
      raceType: podium.raceType,
      category: podium.category,
      // Ties keep the order they were written in.
      places: podium.places
        .map((place, index) => ({ place, index }))
        .sort((a, b) => a.place.place - b.place.place || a.index - b.index)
        .map(({ place }) => {
          const name = place.name.trim();
          const resolved: ResolvedPlace = { place: place.place, name, redacted: name.toLowerCase() === "redacted", note: place.note?.trim() };
          if (place.footnote) {
            resolved.footnoteNumber = footnotes.length + 1;
            footnotes.push({ number: resolved.footnoteNumber, text: place.footnote.trim() });
          }
          return resolved;
        }),
      hasNotes: podium.places.some((place) => place.note || place.footnote),
    }));

  return { podiums, footnotes };
};

/** 0 → "0th", 1 → "1st", 2 → "2nd", 11 → "11th", 22 → "22nd". */
export const ordinal = (place: number) => {
  const lastTwo = place % 100;
  if (lastTwo >= 11 && lastTwo <= 13) return `${place}th`;
  return `${place}${{ 1: "st", 2: "nd", 3: "rd" }[place % 10] ?? "th"}`;
};
