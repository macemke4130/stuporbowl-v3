// Every Stupor Bowl, oldest first. Used by the archive overview page and the navigation's archive menu.
// A race only appears in the navigation once it has a page at src/pages/archive/stupor-bowl-<number>/index.astro.

export interface Race {
  number: number;
  /** Display date, e.g. "January 24, 1998". The year is read from its last four digits. */
  date: string;
  title?: string;
  /**
   * Race-day weather: the day's row from the National Weather Service F6 climate summary (Twin Cities MN), pasted
   * as is, e.g. "7 25 12 19 1 46 0 0.00 0.0 1 11.1 21 130 M M 6 28 140". WeatherConditions.astro explains each column.
   */
  weather?: string;
}

export const races: Race[] = [
  { number: 1, date: "January 24, 1998" },
  { number: 2, date: "January 30, 1999" },
  { number: 3, date: "January 29, 2000" },
  { number: 4, date: "January 27, 2001" },
  { number: 5, date: "February 2, 2002" },
  { number: 6, date: "January 25, 2003" },
  { number: 7, date: "January 31, 2004" },
  { number: 8, date: "February 5, 2005" },
  { number: 9, date: "February 4, 2006" },
  { number: 10, date: "February 3, 2007" },
  { number: 11, date: "February 2, 2008" },
  { number: 12, date: "January 31, 2009" },
  { number: 13, date: "February 6, 2010" },
  { number: 14, date: "February 5, 2011" },
  { number: 15, date: "February 4, 2012" },
  { number: 16, date: "February 2, 2013" },
  { number: 17, date: "February 1, 2014" },
  { number: 18, date: "January 31, 2015" },
  { number: 19, date: "February 6, 2016" },
  { number: 20, date: "February 4, 2017" },
  { number: 21, date: "February 3, 2018" },
  { number: 22, date: "February 2, 2019" },
  { number: 23, date: "February 1, 2020" },
  { number: 24, date: "February 11, 2023", title: "Stupor Bowl Lite" },
  { number: 25, date: "February 10, 2024" },
  { number: 26, date: "February 8, 2025", weather: "8 22 4 13 -5 52 0 0.14 3.3 1 10.6 20 320 M M 8 18 24 320" },
  { number: 27, date: "February 7, 2026", weather: "7 25 12 19 1 46 0 0.00 0.0 1 11.1 21 130 M M 6 28 140" },
];

export const raceYear = (race: Race): number => {
  const year = race.date.match(/\d{4}$/)?.[0];

  if (!year) throw new Error(`Stupor Bowl ${race.number} has no four-digit year at the end of its date: "${race.date}"`);

  return Number(year);
};
