import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { loadEnv } from "vite";
import { normalizeImage } from "../server/import-api.mjs";
import { createBlobStorage } from "../server/storage-blob.mjs";

const root = process.cwd();
const env = loadEnv("development", root, "");
const setting = (name, fallback) => env[name] || fallback;
const dataDir = path.resolve(root, setting("WARDROBE_DATA_DIR", "data"));
const storage = createBlobStorage({ token: setting("BLOB_READ_WRITE_TOKEN") });

async function upload(key, bytes, contentType) {
  await storage.writeBytes(key, bytes, contentType);
  console.log(`${key} ${bytes.length} bytes`);
}

// Local libraries can still reference the combined sheets saved by older versions.
async function uploadRecords(key, bytes) {
  const records = JSON.parse(bytes);
  for (const record of records) delete record.turnaround?.sheet;
  await upload(key, Buffer.from(JSON.stringify(records)), "application/json");
}

// Every photo in data/models/ joins the pool. The single reference photo is still uploaded when it exists.
for (const name of (await readdir(path.join(dataDir, "models")).catch(() => [])).filter((file) => /\.(png|jpe?g|webp)$/i.test(file)).sort()) {
  await upload(`models/${name}`, await normalizeImage(await readFile(path.join(dataDir, "models", name))), "image/png");
}
const reference = await readFile(path.resolve(root, setting("WARDROBE_MODEL_REFERENCE", "data/model-reference.png"))).catch(() => null);
if (reference) await upload("model-reference.png", await normalizeImage(reference), "image/png");
await uploadRecords("library/library.json", await readFile(path.join(dataDir, "library.json")));
// Outfits built locally sit beside their frames, which the loop below uploads with the rest.
const outfits = await readFile(path.join(dataDir, "imported", "outfits.json")).catch(() => null);
if (outfits) await uploadRecords("library/outfits.json", outfits);
for (const name of (await readdir(path.join(dataDir, "imported"))).sort()) {
  if (!name.endsWith(".png") || name.endsWith("-turnaround.png")) continue;
  await upload(`library/${name}`, await readFile(path.join(dataDir, "imported", name)), "image/png");
}
