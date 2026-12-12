// Build time: every race that has a page at src/pages/archive/stupor-bowl-<number>/index.astro, oldest first.
// Used by the site navigation's archive menu and by ArchiveNavigation.
import { races, raceYear } from "./races";

export interface RacePage {
  number: number;
  year: number;
  href: string;
}

// Only the file paths are used; the pages themselves are never imported here.
const racePagePaths = Object.keys(import.meta.glob("../pages/archive/stupor-bowl-*/index.astro"));

export const racePages: RacePage[] = racePagePaths
  .map((pagePath) => {
    const match = pagePath.match(/\/archive\/(stupor-bowl-(\d+))\/index\.astro$/);
    if (!match) return null;

    const [, slug, number] = match;
    const race = races.find((race) => race.number === Number(number));

    if (!race) {
      throw new Error(`src/pages/archive/${slug} has no matching race in src/data/races.ts. Add Stupor Bowl ${number} there.`);
    }

    return { href: `/archive/${slug}`, number: race.number, year: raceYear(race) };
  })
  .filter((page) => page !== null)
  .sort((a, b) => a.number - b.number);
