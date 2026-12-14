import type { Podium } from "../../../data/podiums";

export const podiums: Podium[] = [
  {
    raceType: "Stupor",
    category: "Trans and Gender Non-Conforming",
    places: [
      { place: 1, name: "Brighton McCormick" },
      { place: 2, name: "Veronica Kovelan" },
      { place: 3, name: "Jenny Huster" },
    ],
  },
  {
    raceType: "Speed",
    category: "Trans and Gender Non-Conforming",
    places: [
      {
        place: 0,
        name: "Risa Hustad",
        note: "DQ",
        footnote:
          "Risa was awarded 1st place on the podiums but DQ'd after the race because a checkpoint worker stamped their manifest in the wrong spot. Risa completed the manifest and confessed this to the organizers. The next day the organizers decided to mark them DQ'd.",
      },
      { place: 1, name: "Lee Penn" },
      { place: 2, name: "Ashley Regan" },
    ],
  },
  {
    raceType: "Stupor",
    category: "Women",
    places: [
      { place: 1, name: "Jess Santiago" },
      { place: 2, name: "Miche Bluem" },
      { place: 3, name: "Maia Guerrero-Comb" },
    ],
  },
  {
    raceType: "Speed",
    category: "Women",
    places: [
      { place: 1, name: "Victoria Servetas" },
      { place: 2, name: "Julia Hoffman" },
      { place: 3, name: "Josie Grove" },
    ],
  },
  {
    raceType: "Stupor",
    category: "Open",
    places: [
      { place: 1, name: "Jack O'Connell" },
      { place: 2, name: "Dan Balestri" },
      { place: 3, name: "Charlie Pratt" },
    ],
  },
  {
    raceType: "Speed",
    category: "Open",
    places: [
      { place: 1, name: "Nico Menconi" },
      { place: 2, name: "Jordan Cullen" },
      { place: 3, name: "Pat Grady" },
    ],
  },
  { title: "Stupor: Out-of-Towner", places: [{ place: 1, name: "Carter Aus" }] },
  { title: "Stupor: Top Rookie", places: [{ place: 1, name: "Christopher Costes" }] },
  { title: "Speed: Top Rookie", places: [{ place: 1, name: "Xavier Mansfield" }] },
  { title: "Stupor: Top Fixed", places: [{ place: 1, name: "Sam Teragawa" }] },
  { title: "Speed: Top Fixed", places: [{ place: 1, name: "Ethan Nelson" }] },
  { title: "Speed: Top Active Messenger", places: [{ place: 1, name: "Martin Rudnick" }] },
  { title: "Nicest Manifest", places: [{ place: 1, name: "Ben Hovland" }] },
  { title: "DFL", places: [{ place: 1, name: "Evan Vail" }] },
];
