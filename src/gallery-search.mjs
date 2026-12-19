// Apostrophes are dropped rather than split on, so "arcteryx" finds Arc'teryx.
const searchWords = (text) => text.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f'\u2019]/g, "").split(/[^a-z0-9]+/).filter(Boolean);

function withinEdits(a, b, limit) {
  if (Math.abs(a.length - b.length) > limit) return false;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      rowMin = Math.min(rowMin, current[j]);
    }
    if (rowMin > limit) return false;
    previous = current;
  }
  return previous[b.length] <= limit;
}

// Map the stored fabric and accent swatches to familiar color names at search time.
// This also covers pieces imported before color search was added.
const swatches = [
  [0x1c1c1c, "black"], [0x4b4d50, "charcoal gray grey"], [0x888888, "gray grey"],
  [0xc6c8cb, "silver gray grey"], [0xf8f8f8, "white"], [0xeee7d6, "cream ivory white"],
  [0xd8c5a5, "beige khaki"], [0xbc9269, "tan camel brown"], [0x71462d, "brown"], [0x422c20, "brown"],
  [0x851c34, "burgundy maroon red"], [0xe5222a, "red"], [0xf18672, "coral pink"],
  [0xf198c1, "pink"], [0xd82e91, "magenta pink"], [0xed7623, "orange"],
  [0xbf9f42, "gold yellow"], [0xffd700, "gold yellow"], [0xffee28, "yellow"], [0x74773e, "olive green"],
  [0x226046, "green"], [0x53bc42, "green"], [0xb1ceb1, "sage green"],
  [0x168b8b, "teal green blue"], [0x95c5de, "blue"], [0x385ef2, "blue"],
  [0x1a2848, "navy blue"], [0x713698, "purple"], [0xb794de, "lavender purple"],
];
const colorWords = new Set(swatches.flatMap(([, names]) => names.split(" ")));

function colorNames(hex) {
  const rgb = parseInt(hex, 16);
  let closest = Infinity;
  let names;
  for (const [sample, label] of swatches) {
    const dr = (rgb >> 16) - (sample >> 16);
    const dg = ((rgb >> 8) & 255) - ((sample >> 8) & 255);
    const db = (rgb & 255) - (sample & 255);
    const distance = dr * dr + dg * dg + db * db;
    if (distance < closest) {
      closest = distance;
      names = label;
    }
  }
  return names;
}

export function matchesSearch(query, items, types) {
  const needles = searchWords(query);
  if (!needles.length) return true;
  const colors = items.flatMap((item) => item.color || item.secondaryColor
    ? [item.color, item.secondaryColor]
    : item.palette || [])
    .filter((color) => typeof color === "string" && /^#[a-f0-9]{6}$/i.test(color))
    .map((color) => color.slice(1).toLowerCase());
  const terms = items.flatMap((item) => [item.name, ...(item.tags || []), types[item.part]?.label]);
  const words = searchWords([...terms, ...colors.map(colorNames)].join(" "));
  const compact = words.join("");
  return needles.every((needle) => {
    // "red" shouldn't match "textured", and nearby hex codes are different swatches.
    if (colorWords.has(needle)) return words.includes(needle);
    if (colors.includes(needle)) return true;
    const edits = needle.length >= 7 ? 2 : needle.length >= 4 ? 1 : 0;
    return compact.includes(needle) || words.some((word) => withinEdits(needle, word, edits));
  });
}
