const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** What HTML says, for a person to read. Text without any tags stays as it is. */
export const plainText = (html: string) =>
  (/<[a-z/][^>]*>/i.test(html)
    ? html
        .replaceAll(/\s*<br\s*\/?>\s*|\s*<\/(?:p|div|ul|ol|h\d)>\s*/gi, "\n")
        .replaceAll(/<[uo]l[^>]*>/gi, "")
        .replaceAll(/\s*<li[^>]*>\s*/gi, "\n- ")
        .replaceAll(/<\/?[a-z][^>]*>/gi, "")
    : html
  )
    .replaceAll(/&(?:#(\d{1,7})|([a-z]+));/gi, (whole, code?: string, name?: string) =>
      code === undefined
        ? (ENTITIES[(name ?? "").toLowerCase()] ?? whole)
        : Number(code) <= 0x10ffff
          ? String.fromCodePoint(Number(code))
          : whole,
    )
    .replaceAll(/\n{3,}/g, "\n\n")
    .trim();
