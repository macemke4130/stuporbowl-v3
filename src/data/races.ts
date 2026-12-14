// Every Stupor Bowl, oldest first. Used by the archive overview page and the navigation's archive menu.
// A race only appears in the navigation once it has a page at src/pages/archive/stupor-bowl-<number>/index.astro.

export interface Race {
  number: number;
  /** Display date, e.g. "January 24, 1998". The year is read from its last four digits. */
  date: string;
  title?: string;
  /**
   * Race-day weather: the day's row from the National Weather Service climate data (Twin Cities MN), pasted as is.
   * Either the F6 climate summary, e.g. "7 25 12 19 1 46 0 0.00 0.0 1 11.1 21 130 M M 6 28 140", or, for older races,
   * the 8-column daily summary, e.g. "24 27 14 21 44 0 T T". WeatherConditions.astro explains each column.
   */
  weather?: string;
}

export const races: Race[] = [
  { number: 1, date: "January 24, 1998", weather: "24 27 14 21 44 0 T T" },
  { number: 2, date: "January 30, 1999", weather: "30 30 16 23 10 42 0 T T 8 5.0 9 120 M M M 1,2,8 10 120" },
  { number: 3, date: "January 29, 2000", weather: "29 26 5 16 3 49 0 0.00 0.0 8 4.2 10 30 M M M 1 16 60" },
  { number: 4, date: "January 27, 2001", weather: "27 26 -1 13 1 52 0 0.00 M M 9.4 22 230 M M M 25 240" },
  { number: 5, date: "February 2, 2002", weather: "2 32 10 21 5 44 0 T M M 8.9 23 300 M M M 1,8 29 290" },
  { number: 6, date: "January 25, 2003", weather: "25 14 2 8 -6 57 0 0.01 M T 11.5 21 320 M M 8 18 25 290" },
  { number: 7, date: "January 31, 2004", weather: "31 7 -15 -4 -19 69 0 0.02 M 4 5.1 12 120 M M 8 18 14 80" },
  { number: 8, date: "February 5, 2005", weather: "5 51 33 42 25 23 0 0.00 0.0 1 12.1 24 170 M M 4 32 170" },
  { number: 9, date: "February 4, 2006", weather: "4 21 5 13 -3 52 0 T T T 11.1 17 330 M M 3 29 10" },
  { number: 10, date: "February 3, 2007", weather: "3 0 -13 -6 -22 71 0 T T 2 14.4 24 320 M M 4 8 31 310" },
  { number: 11, date: "February 2, 2008", weather: "2 29 16 23 7 42 0 T T 3 5.4 10 260 M M 10 18 15 240" },
  { number: 12, date: "January 31, 2009", weather: "31 46 22 34 17 31 0 0.00 0.0 5 11.0 28 290 M M 4 18 37 280" },
  { number: 13, date: "February 6, 2010", weather: "6 28 19 24 6 41 0 0.00 0.0 11 7.3 14 60 M M 10 24 40" },
  { number: 14, date: "February 5, 2011", weather: "5 27 14 21 3 44 0 0.01 0.2 12 2.6 9 50 M M 10 128 16 40" },
  { number: 15, date: "February 4, 2012", weather: "4 36 23 30 12 35 0 T T 0 5.8 13 320 M M 6 18 18 330" },
  { number: 16, date: "February 2, 2013", weather: "2 9 0 5 -12 60 0 0.03 0.7 4 4.3 12 10 M M 9 1 21 30" },
  { number: 17, date: "February 1, 2014", weather: "1 22 -1 11 -6 54 0 T T 16 8.9 18 320 M M 6 8 24 320" },
  { number: 18, date: "January 31, 2015", weather: "31 28 19 24 7 41 0 0.00 0.0 T 8.2 21 50 M M 8 30 30" },
  { number: 19, date: "February 6, 2016", weather: "6 36 25 31 13 34 0 T 0.0 6 10.0 18 170 M M 10 18 24 190" },
  { number: 20, date: "February 4, 2017", weather: "4 35 13 24 6 41 0 0.00 0.0 T 9.8 21 180 M M 7 28 210" },
  { number: 21, date: "February 3, 2018", weather: "3 19 9 14 -3 51 0 0.15 2.5 4 9.9 22 10 M M 10 1 27 360" },
  { number: 22, date: "February 2, 2019", weather: "2 39 12 26 9 39 0 0.00 0.0 4 6.3 12 180 M M 7 18 17 200" },
  { number: 23, date: "February 1, 2020", weather: "1 38 27 33 16 32 0 0.00 0.0 7 8.4 18 230 M M 7 18 32 250" },
  { number: 24, date: "February 11, 2023", title: "Stupor Bowl Lite", weather: "11 39 28 34 15 31 0 0.00 0.0 8 9.0 17 230 M M 1 34 250" },
  { number: 25, date: "February 10, 2024", weather: "10 33 26 30 11 35 0 0.00 0.0 0 10.6 21 310 M M 9 29 330" },
  { number: 26, date: "February 8, 2025", weather: "8 22 4 13 -5 52 0 0.14 3.3 1 10.6 20 320 M M 8 18 24 320" },
  { number: 27, date: "February 7, 2026", weather: "7 25 12 19 1 46 0 0.00 0.0 1 11.1 21 130 M M 6 28 140" },
];

export const raceYear = (race: Race): number => {
  const year = race.date.match(/\d{4}$/)?.[0];

  if (!year) throw new Error(`Stupor Bowl ${race.number} has no four-digit year at the end of its date: "${race.date}"`);

  return Number(year);
};
