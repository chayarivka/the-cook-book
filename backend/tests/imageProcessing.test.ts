import { expect, it } from "vitest";
import sharp from "sharp";
import { checkMedia, imageBytes, processImage } from "../src/services/imageProcessing.js";

const raster = (width = 80, height = 40) =>
  sharp({ create: { width, height, channels: 4, background: "#44664480" } });

it.each(["jpeg", "webp", "png"] as const)("decodes %s and strips metadata without enlarging", async format => {
  const input = await raster().withMetadata({ orientation: 6 }).toFormat(format).toBuffer();
  const bytes = await processImage(input, checkMedia("image/" + format));
  const meta = await sharp(bytes).metadata();
  expect(meta.format).toBe("webp");
  expect([meta.width, meta.height]).toEqual([40, 80]);
  expect(meta.hasAlpha).toBe(format !== "jpeg");
  for (const key of ["orientation", "exif", "icc", "iptc", "xmp"] as const) expect(meta[key]).toBeUndefined();
  await expect(processImage(input.subarray(0, Math.floor(input.length / 2)), checkMedia("image/" + format)))
    .rejects.toMatchObject({ status: 400 });
});

it("resizes proportionally, limits dimensions, pixels and bytes", async () => {
  const input = await raster(4096, 2048).png().toBuffer();
  const meta = await sharp(await processImage(input, "image/png")).metadata();
  expect([meta.width, meta.height]).toEqual([2048, 1024]);
  for (const bytes of [Buffer.alloc(imageBytes + 1), await raster(10001, 2).png().toBuffer(),
    await raster(5001, 5000).png().toBuffer()]) {
    await expect(processImage(bytes, "image/png")).rejects.toMatchObject({ status: 413 });
  }
});

it("rejects invalid signatures, mislabeled input and unsupported media", async () => {
  for (const bytes of [Buffer.alloc(0), Buffer.from("<svg/>"), Buffer.from("ffd8ff00", "hex"),
    Buffer.from("<html>"), await raster().png().toBuffer()]) {
    await expect(processImage(bytes, "image/jpeg")).rejects.toMatchObject({ status: 400 });
  }
  expect(() => checkMedia("image/gif")).toThrow(/Unsupported/);
});

it("rejects animated WebP", async () => {
  const frames = await raster().raw().toBuffer();
  const animated = await sharp(Buffer.concat([frames, Buffer.alloc(frames.length)]),
    { raw: { width: 80, height: 80, channels: 4, pageHeight: 40 } }).webp().toBuffer();
  expect((await sharp(animated).metadata()).pages).toBe(2);
  await expect(processImage(animated, "image/webp")).rejects.toMatchObject({ status: 400 });
});
