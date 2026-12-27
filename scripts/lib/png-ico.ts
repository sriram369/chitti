export interface PngIconImage {
  /** Width and height in pixels, 1 to 256. */
  readonly size: number;
  readonly contents: Buffer;
}

const HEADER_BYTES = 6;
const ENTRY_BYTES = 16;

/** A Windows icon file holding one PNG per size. */
export function encodePngIco(images: ReadonlyArray<PngIconImage>): Buffer {
  const directory = Buffer.alloc(HEADER_BYTES + ENTRY_BYTES * images.length);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(images.length, 4);

  let offset = directory.length;
  for (const [index, { size, contents }] of images.entries()) {
    const entry = HEADER_BYTES + index * ENTRY_BYTES;
    // The format writes 256 as 0.
    directory.writeUInt8(size % 256, entry);
    directory.writeUInt8(size % 256, entry + 1);
    directory.writeUInt16LE(1, entry + 4);
    directory.writeUInt16LE(32, entry + 6);
    directory.writeUInt32LE(contents.length, entry + 8);
    directory.writeUInt32LE(offset, entry + 12);
    offset += contents.length;
  }
  return Buffer.concat([directory, ...images.map((image) => image.contents)]);
}
