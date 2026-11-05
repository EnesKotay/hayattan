import sharp from "sharp";
import { IMAGE_WIDTHS } from "@/shared/media/responsive-image";

/** Decode once, bound pixel/memory use, preserve transparency and EXIF orientation. */
export async function createImageVariants(input: Buffer) {
  const image = sharp(input, { limitInputPixels: 40_000_000 });
  const metadata = await image.metadata();
  if (!metadata.width || !metadata.height || (metadata.pages ?? 1) > 1) {
    throw new Error("Unsupported or animated image");
  }
  const rotatedWidth = metadata.orientation && metadata.orientation >= 5 ? metadata.height : metadata.width;
  const maxWidth = Math.min(rotatedWidth, 1200);
  const widths = [...IMAGE_WIDTHS.filter(width => width < maxWidth), maxWidth];
  const variants = [];
  // Serial processing keeps memory use bounded on serverless functions.
  for (const width of widths) {
    const body = await image.clone().rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
    variants.push({ width, body });
  }
  return variants;
}
