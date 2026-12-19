import sharp from "sharp";

export const imageBytes = 5 * 1024 * 1024;
const pixels = 25_000_000;
const edge = 2048;

export class ImageError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export function imageTooLarge(): never {
  throw new ImageError(413, "Image too large");
}

export function checkMedia(type: string) {
  if (type !== "image/jpeg" && type !== "image/png" && type !== "image/webp") {
    throw new ImageError(415, "Unsupported image format");
  }
  return type;
}

export type ImageType = ReturnType<typeof checkMedia>;

function invalid(): never {
  throw new ImageError(400, "Invalid image");
}

// Some PNG decoders expose only the first frame of an APNG.
function animatedPng(data: Buffer) {
  for (let offset = 8; offset + 12 <= data.length; offset += 12 + data.readUInt32BE(offset)) {
    if (data.toString("latin1", offset + 4, offset + 8) === "acTL") return true;
  }
  return false;
}

export async function processImage(input: Buffer, type: ImageType) {
  if (!input?.length) invalid();
  if (input.length > imageBytes) imageTooLarge();
  const png = input.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"));
  const jpeg = input.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex"));
  const webp = input.toString("latin1", 0, 4) === "RIFF" && input.toString("latin1", 8, 12) === "WEBP";
  if ((!png && !jpeg && !webp) || (png && animatedPng(input))) invalid();

  try {
    const image = sharp(input, { failOn: "warning", limitInputPixels: pixels });
    const meta = await image.metadata();
    if ("image/" + meta.format !== type || (meta.pages ?? 1) !== 1) invalid();
    if (meta.width > 10000 || meta.height > 10000 || meta.width * meta.height > pixels) imageTooLarge();
    const output = await image.autoOrient()
      .resize(edge, edge, { fit: "inside", withoutEnlargement: true, fastShrinkOnLoad: false })
      .webp({ quality: 85 }).toBuffer();
    if (output.length > imageBytes) imageTooLarge();
    return output;
  } catch (error) {
    if (error instanceof ImageError) throw error;
    if (error instanceof Error && /pixel limit/i.test(error.message)) imageTooLarge();
    invalid();
  }
}
