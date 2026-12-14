// Build time: each race's organizers, from src/pages/archive/stupor-bowl-<number>/_organizers.ts.
// (The underscore keeps Astro from treating the file as a page or endpoint.)
//
//   import type { Organizer } from "../../../data/organizers";
//   import tabbie from "./images/tabbie.jpg";      // optional headshot, in the race's images/ folder
//
//   export const organizers: Organizer[] = [
//     { name: "Tabbie", title: "Course Design", image: tabbie },
//     { name: "Eamon Casey", title: "Manifest" },
//     { name: "Blake Vande Kamp" },                // title and image are optional
//   ];
//
// Organizers.astro shows them as small cards, in the order written. Importing the headshot (rather than naming it in a
// string) means a misspelled file name fails the build, and Astro resizes the image.
import type { ImageMetadata } from "astro";

export interface Organizer {
  name: string;
  /** Their role that year, e.g. "Course Design". */
  title?: string;
  /** A headshot imported from the race's images/ folder. */
  image?: ImageMetadata;
}

const organizerModules = import.meta.glob<{ organizers?: unknown }>("../pages/archive/stupor-bowl-*/_organizers.ts", { eager: true });

const isImage = (value: unknown): value is ImageMetadata =>
  typeof value === "object" && value !== null && typeof (value as ImageMetadata).src === "string" && typeof (value as ImageMetadata).width === "number";

// Astro doesn't type-check during a build, so the data is checked here too.
const validate = (raceNumber: number, organizers: unknown): Organizer[] => {
  const where = `src/pages/archive/stupor-bowl-${raceNumber}/_organizers.ts`;

  if (!Array.isArray(organizers)) throw new Error(`${where} must export "organizers", a list of organizers.`);

  return organizers.map((entry, index) => {
    const which = `${where}, organizer ${index + 1}`;
    const { name, title, image } = (entry ?? {}) as Record<string, unknown>;

    if (typeof name !== "string" || name.trim() === "") throw new Error(`${which}: "name" must be a non-empty string.`);
    if (title !== undefined && (typeof title !== "string" || title.trim() === "")) throw new Error(`${which}: "title" must be a non-empty string.`);
    if (image !== undefined && !isImage(image)) throw new Error(`${which}: "image" must be an imported image, e.g. import headshot from "./images/name.jpg".`);

    return { name: name.trim(), title: title?.trim(), image } as Organizer;
  });
};

/** A race's organizers, in the order written. Empty if the race has no _organizers.ts. */
export const getOrganizers = (raceNumber: number): Organizer[] => {
  const module = organizerModules[`../pages/archive/stupor-bowl-${raceNumber}/_organizers.ts`];
  return module ? validate(raceNumber, module.organizers) : [];
};
