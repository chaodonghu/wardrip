import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { sliceTurnaround, stabilizeTurnaround } from "./import-api.mjs";

// Each view has a different shade. Some soles extend below the center line
// while the next column's head starts above it. The first view crosses x=96.
const figures = Array.from({ length: 8 }, (_, index) => {
  const column = index % 4;
  const gap = [136, 119, 132, 123][column];
  const top = index < 4 ? 1 : gap + 2;
  const height = (index < 4 ? gap - 2 : 255) - top;
  const shade = 20 + 30 * index;
  return {
    left: [68, 135, 220, 313][column], top,
    input: { create: { width: 34, height, channels: 3, background: { r: shade, g: shade, b: shade } } },
  };
});

for (const key of ["#00ffff", "#ff00ff", "#00ff00"]) {
  test(`spin keeps complete views in order on a ${key} background`, async () => {
    const sheet = await sharp({ create: { width: 384, height: 256, channels: 3, background: key } })
      .composite(figures).png().toBuffer();
    const cells = await sliceTurnaround(sheet, key);
    assert.equal(cells.length, 8);
    for (const [index, cell] of cells.entries()) {
      const pixels = await sharp(cell).raw().toBuffer();
      const { width, height, background } = figures[index].input.create;
      let visible = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (!pixels[i + 3]) continue;
        assert.equal(pixels[i], background.r);
        visible++;
      }
      assert.equal(visible, width * height);
    }

    const frames = await stabilizeTurnaround(cells);
    for (const frame of frames) {
      const { data, info } = await sharp(frame).extractChannel("alpha").raw().toBuffer({ resolveWithObject: true });
      assert.deepEqual([info.width, info.height], [96, 128]);
      assert.equal(Math.floor(data.findIndex(Boolean) / info.width), 5);
      assert.equal(Math.floor(data.findLastIndex(Boolean) / info.width), 122);
    }
  });
}
