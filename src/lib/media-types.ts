// Phones often leave File.type empty for formats such as HEIC, so the extension is the fallback.
const BY_EXTENSION: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", jpe: "image/jpeg", jfif: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp",
  avif: "image/avif", heic: "image/heic", heif: "image/heif", hif: "image/heif", tif: "image/tiff", tiff: "image/tiff",
  bmp: "image/bmp", jxl: "image/jxl", dng: "image/x-adobe-dng", cr2: "image/x-canon-cr2",
  cr3: "image/x-canon-cr3", nef: "image/x-nikon-nef", arw: "image/x-sony-arw",
  raf: "image/x-fuji-raf", orf: "image/x-olympus-orf", rw2: "image/x-panasonic-rw2",
  srw: "image/x-samsung-srw", pef: "image/x-pentax-pef", crw: "image/x-canon-crw", nrw: "image/x-nikon-nrw", sr2: "image/x-sony-sr2",
  mp4: "video/mp4", m4v: "video/x-m4v", mov: "video/quicktime", webm: "video/webm",
  mkv: "video/x-matroska", avi: "video/x-msvideo", "3gp": "video/3gpp", "3g2": "video/3gpp2",
  mts: "video/mp2t", m2ts: "video/mp2t", mpg: "video/mpeg", mpeg: "video/mpeg", vob: "video/mpeg",
  wmv: "video/x-ms-wmv", asf: "video/x-ms-asf", flv: "video/x-flv", f4v: "video/mp4", ogv: "video/ogg", ts: "video/mp2t",
};

/** Returns the media type to store, or null when the file is not a photo or video. */
export function mediaType(name: string, declared: string): string | null {
  const type = declared.toLowerCase().split(";")[0].trim();
  // SVG can carry scripts, so it is not treated as a photo.
  if (type.startsWith("image/svg")) return null;
  if (/^(image|video)\/[a-z0-9.+-]+$/.test(type)) return type;
  const ext = name.toLowerCase().split(".").pop() ?? "";
  return BY_EXTENSION[ext] ?? null;
}
