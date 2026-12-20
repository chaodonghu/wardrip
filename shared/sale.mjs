export const MARKETPLACES = [
  { id: "ebay", name: "eBay", hosts: ["ebay.ca", "ebay.com", "ebay.co.uk", "ebay.us", "ebay.to"] },
  { id: "grailed", name: "Grailed", hosts: ["grailed.com", "grailed.app.link"] },
  { id: "poshmark", name: "Poshmark", hosts: ["poshmark.ca", "poshmark.com", "posh.mk"] },
];

// Use the same check for incoming edits and for links rendered from stored data.
export function listingUrl(value, market) {
  if (typeof value !== "string" || value.length > 2048 || !URL.canParse(value)) return null;
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.pathname === "/") return null;
  return market.hosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`)) ? url.href : null;
}

// An existing tag, even one without links, stays active until marked sold.
export function saleStatus(sale) {
  if (!sale) return "none";
  return sale.sold ? "sold" : "for-sale";
}

export function normalizeSale(value) {
  if (value === null) return null;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid sale details.");
  const sale = {};
  if (value.size !== undefined) {
    if (typeof value.size !== "string" || value.size.trim().length > 32) throw new Error("Use 32 characters or fewer for size.");
    if (value.size.trim()) sale.size = value.size.trim();
  }
  for (const market of MARKETPLACES) {
    const link = value[market.id];
    if (link === undefined || link === "") continue;
    const url = listingUrl(link, market);
    if (!url) throw new Error(`Use an HTTPS listing link from ${market.name}.`);
    sale[market.id] = url;
  }
  if (value.sold !== undefined && typeof value.sold !== "boolean") throw new Error("Invalid sold status.");
  if (value.sold) sale.sold = true;
  return sale;
}
