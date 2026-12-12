// Build time: the photo gallery for each race, from src/pages/archive/stupor-bowl-<number>/gallery/<photographer>/.
//
//   gallery/
//     lucas-mace/          one folder per photographer ("firstname-lastname" or just "firstname")
//       config.json        { "photographerName": "Lucas Mace", "adjustMinutes": 0 }
//       2026-mace-0.webp   photos straight from a phone or camera (after resizing), with their EXIF data intact
//
// Only photos with an EXIF "date taken" are used, so scans that end up here by mistake are skipped with a warning.
// Photos are sorted by when they were taken, across all photographers. adjustMinutes corrects a camera whose clock was wrong.
// GPS coordinates are read now for a future map; the gallery doesn't send them to the browser.
// The resized images Astro generates have no EXIF. But Astro also copies each original, unchanged and with its GPS data,
// into dist/_astro/ under a hashed name. Nothing links to those copies, but they can be downloaded by anyone who has the address.
import path from "node:path";
import exifr from "exifr";
import sharp from "sharp";
import type { ImageMetadata } from "astro";

export interface GalleryPhoto {
  image: ImageMetadata;
  /** Source file name, e.g. "2026-mace-35.webp". */
  fileName: string;
  /** The photographer's folder name, e.g. "lucas-mace". */
  photographerSlug: string;
  photographerName: string;
  /** When the photo was taken, after adjustMinutes. */
  takenAt: Date;
  latitude: number | null;
  longitude: number | null;
}

interface PhotographerConfig {
  photographerName: string;
  adjustMinutes: number;
}

// Every race takes place in Minneapolis in winter (Central Standard Time). Used when a photo doesn't record its own offset.
const defaultUtcOffset = "-06:00";

const photoModules = import.meta.glob<{ default: ImageMetadata }>(
  "../pages/archive/stupor-bowl-*/gallery/*/*.{jpg,jpeg,png,webp,avif,JPG,JPEG,PNG,WEBP,AVIF}",
  { eager: true },
);

const configModules = import.meta.glob<{ default: Partial<PhotographerConfig> }>("../pages/archive/stupor-bowl-*/gallery/*/config.json", {
  eager: true,
});

const galleryPathPattern = /\/archive\/stupor-bowl-(\d+)\/gallery\/([^/]+)\//;

// "lucas-mace" → "Lucas Mace", used when config.json has no photographerName.
const nameFromSlug = (slug: string) =>
  slug
    .split("-")
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(" ");

const readConfig = (raceNumber: number, slug: string): PhotographerConfig => {
  const configPath = `../pages/archive/stupor-bowl-${raceNumber}/gallery/${slug}/config.json`;
  const config = configModules[configPath]?.default;
  const where = `src/pages/archive/stupor-bowl-${raceNumber}/gallery/${slug}/config.json`;

  if (!config) {
    console.warn(`[gallery] ${where} is missing; using "${nameFromSlug(slug)}" and adjustMinutes 0.`);
    return { photographerName: nameFromSlug(slug), adjustMinutes: 0 };
  }

  if (config.photographerName !== undefined && (typeof config.photographerName !== "string" || config.photographerName.trim() === "")) {
    throw new Error(`${where}: "photographerName" must be a non-empty string.`);
  }

  if (config.adjustMinutes !== undefined && !Number.isFinite(config.adjustMinutes)) {
    throw new Error(`${where}: "adjustMinutes" must be a number (minutes to add to this camera's times; negative to subtract).`);
  }

  return {
    photographerName: config.photographerName?.trim() || nameFromSlug(slug),
    adjustMinutes: config.adjustMinutes ?? 0,
  };
};

// The EXIF block of any image sharp can read (JPEG, PNG, WebP, AVIF), parsed by exifr.
// exifr can't open WebP itself, so sharp pulls the raw block out and exifr reads that.
const readExif = async (filePath: string) => {
  const { exif } = await sharp(filePath).metadata();

  if (!exif) {
    return null;
  }

  // sharp returns the block with its "Exif\0\0" marker; exifr wants the TIFF data after it.
  const tiff = exif.subarray(0, 6).toString("latin1") === "Exif\0\0" ? exif.subarray(6) : exif;

  return exifr.parse(tiff, { tiff: true, exif: true, gps: true, reviveValues: false });
};

// "2026:02:07 13:07:42" + "-06:00" (+ sub-seconds) → a Date. null if the EXIF date is missing or malformed.
const parseTakenAt = (exif: Record<string, unknown> | null) => {
  const dateTime = exif?.DateTimeOriginal;

  if (typeof dateTime !== "string") {
    return null;
  }

  const match = dateTime.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/);

  if (!match) {
    return null;
  }

  const [, year, month, day, hour, minute, second] = match;
  const offset = typeof exif?.OffsetTimeOriginal === "string" && /^[+-]\d{2}:\d{2}$/.test(exif.OffsetTimeOriginal) ? exif.OffsetTimeOriginal : defaultUtcOffset;
  const subSeconds = String(exif?.SubSecTimeOriginal ?? "").replace(/\D/g, "").padEnd(3, "0").slice(0, 3);
  const date = new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}.${subSeconds}${offset}`);

  return Number.isNaN(date.getTime()) ? null : date;
};

const coordinate = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);

const loadAllPhotos = async () => {
  const photosByRace = new Map<number, GalleryPhoto[]>();

  for (const [modulePath, module] of Object.entries(photoModules)) {
    const match = modulePath.match(galleryPathPattern);

    if (!match) continue;

    const raceNumber = Number(match[1]);
    const slug = match[2];
    const fileName = path.basename(modulePath);
    // Builds run from the project root; the glob keys are relative to this file (src/data).
    const filePath = path.resolve(process.cwd(), "src/data", modulePath);
    const config = readConfig(raceNumber, slug);
    const exif = await readExif(filePath);
    const takenAt = parseTakenAt(exif);

    if (!takenAt) {
      console.warn(`[gallery] Skipping stupor-bowl-${raceNumber}/gallery/${slug}/${fileName}: it has no EXIF date taken (a scan or an edited copy?).`);
      continue;
    }

    const photo: GalleryPhoto = {
      image: module.default,
      fileName,
      photographerSlug: slug,
      photographerName: config.photographerName,
      takenAt: new Date(takenAt.getTime() + config.adjustMinutes * 60_000),
      latitude: coordinate(exif?.latitude),
      longitude: coordinate(exif?.longitude),
    };

    photosByRace.set(raceNumber, [...(photosByRace.get(raceNumber) ?? []), photo]);
  }

  for (const photos of photosByRace.values()) {
    // Same moment (burst shots, two people at once): keep a stable order by photographer, then file name.
    photos.sort(
      (a, b) =>
        a.takenAt.getTime() - b.takenAt.getTime() ||
        a.photographerSlug.localeCompare(b.photographerSlug) ||
        a.fileName.localeCompare(b.fileName, undefined, { numeric: true }),
    );
  }

  return photosByRace;
};

// Read once per build and shared by every race page.
let allPhotos: Promise<Map<number, GalleryPhoto[]>> | undefined;

/** A race's gallery photos in the order they were taken. Empty if the race has no gallery folder. */
export const getGalleryPhotos = async (raceNumber: number): Promise<GalleryPhoto[]> => {
  allPhotos ??= loadAllPhotos();
  return (await allPhotos).get(raceNumber) ?? [];
};

/** "1:07 PM", in Minneapolis time. */
export const formatTakenAt = (date: Date) =>
  date.toLocaleTimeString("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit" });
