// Build time: each race's sponsors, from src/pages/archive/stupor-bowl-<number>/_sponsors.ts.
// (The underscore keeps Astro from treating the file as a page or endpoint.)
//
//   export const sponsors: string[] = ["Fulton Brewing", "All-City", "Peace Coffee"];
//
// Sponsors.astro lists them in the order written.

const sponsorModules = import.meta.glob<{ sponsors?: unknown }>("../pages/archive/stupor-bowl-*/_sponsors.ts", { eager: true });

/** A race's sponsors, in the order written. Empty if the race has no _sponsors.ts. */
export const getSponsors = (raceNumber: number): string[] => {
  const module = sponsorModules[`../pages/archive/stupor-bowl-${raceNumber}/_sponsors.ts`];

  if (!module) return [];

  const where = `src/pages/archive/stupor-bowl-${raceNumber}/_sponsors.ts`;
  const { sponsors } = module;

  if (!Array.isArray(sponsors)) throw new Error(`${where} must export "sponsors", a list of names.`);

  return sponsors.map((sponsor, index) => {
    if (typeof sponsor !== "string" || sponsor.trim() === "") throw new Error(`${where}, sponsor ${index + 1}: must be a non-empty string.`);
    return sponsor.trim();
  });
};
