// One image per race, by race number: a chosen card image, or else the race page's <Hero> image.
// ArchiveList uses them for the race cards, and ArchiveRaceLayout for the race pages' share (OpenGraph) image.
// Add new ones by hand: a glob over image files would copy every matched original (GPS included) into dist/.
import imageYear1 from "../pages/archive/stupor-bowl-1/images/card.jpg";
import imageYear2 from "../pages/archive/stupor-bowl-2/images/flyer.jpg";
import imageYear3 from "../pages/archive/stupor-bowl-3/images/manifest-front.jpg";
import imageYear4 from "../pages/archive/stupor-bowl-4/images/flyer.jpg";
import imageYear8 from "../pages/archive/stupor-bowl-8/images/flyer.jpg";
import imageYear10 from "../pages/archive/stupor-bowl-10/images/lineup.jpg";
// The races' <Hero> images.
import imageYear20 from "../pages/archive/stupor-bowl-20/images/lineup.jpg";
import imageYear23 from "../pages/archive/stupor-bowl-23/images/poster.png";
import imageYear27 from "../pages/archive/stupor-bowl-27/images/hero.jpg";

export const raceImages: Partial<Record<number, ImageMetadata>> = {
  1: imageYear1,
  2: imageYear2,
  3: imageYear3,
  4: imageYear4,
  8: imageYear8,
  10: imageYear10,
  20: imageYear20,
  23: imageYear23,
  27: imageYear27,
};

// Alt text for the images race pages use as their link preview (landscape or square, at least 900px wide; see
// ArchiveRaceLayout). The race cards don't need it: their images are decorative next to the race name.
export const raceImageAlts: Partial<Record<number, string>> = {
  10: "A crowd of racers with their bikes on a snowy riverside path before the start of Stupor Bowl 10",
  20: "Racers lined up across a field before the start of Stupor Bowl 20, with the city skyline behind them",
  27: "Three racers posing with a bike frame at Stupor Bowl 27",
};
