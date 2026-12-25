import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { generateKeyPair, SignJWT } from "jose";
import sharp from "sharp";
import { createImportApi, openAIAnalyze } from "./import-api.mjs";
import { createOwnerAccess } from "./owner.mjs";
import { createFsStorage } from "./storage-fs.mjs";
import { saleStatus } from "../shared/sale.mjs";

const { privateKey, publicKey } = await generateKeyPair("RS256");
const origin = "https://wardrobe.test";
const clientId = "test.apps.googleusercontent.com";
const email = "owner@gmail.com";
const jobId = "a580ee41-80fe-494a-8bb3-e01e1df48023";
const asset = "/assets/" + jobId + "/original.png";
const cookiePair = (response) => response.headers.getSetCookie()[0].split(";")[0];

async function fixture(t, overrides = {}, background = () => assert.fail("Unexpected generation")) {
  const dataDir = await mkdtemp(path.join(tmpdir(), "wardrobe-test-"));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  const storage = createFsStorage({ dataDir, modelReference: path.join(dataDir, "model.png") });
  const env = { GOOGLE_CLIENT_ID: clientId, WARDROBE_OWNER_EMAIL: email, ...overrides };
  const setting = (name, fallback = "") => env[name] || fallback;
  const api = createImportApi({ storage, setting, googleKeys: publicKey, background });
  function request(route, { method = "GET", cookie = "", headers, data } = {}) {
    return api.handle(new Request(origin + "/api/import" + route, {
      method,
      headers: { origin, cookie, "X-Wardrobe-Request": "1", ...headers },
      body: data && JSON.stringify(data),
    }));
  }
  async function signInAttempt(claims = {}) {
    const challenge = await request("/auth/challenge", { method: "POST" });
    const { nonce } = await challenge.json();
    const now = Math.floor(Date.now() / 1000);
    const credential = await new SignJWT({
      aud: clientId, iss: "https://accounts.google.com", sub: "123", iat: now, exp: now + 600,
      email, email_verified: true, nonce, ...claims,
    }).setProtectedHeader({ alg: "RS256" }).sign(privateKey);
    return () => request("/auth/login", { method: "POST", cookie: cookiePair(challenge), data: { credential } });
  }
  const login = async (claims) => (await signInAttempt(claims))();
  return { storage, setting, request, login, signInAttempt };
}

test("the gallery is public but private jobs, source photos and writes require a session", async (t) => {
  const { request, storage } = await fixture(t, { WARDROBE_IMPORT_SECRET: "retired" });
  await storage.writeBytes("library/saved.png", Buffer.from("saved"));
  await storage.writeJson("library/library.json", [{
    id: "saved", importJobId: jobId, turnaround: { status: "failed", modelReference: "models/private.png", error: "private details" },
  }]);
  await storage.writeJson("jobs/" + jobId + "/job.json", { id: jobId, stages: {} });
  await storage.writeBytes("jobs/" + jobId + "/original.png", Buffer.from("private"));
  for (const route of ["/wardrobe", "/outfits", "/library/saved.png"]) {
    assert.equal((await request(route)).status, 200);
  }
  assert.deepEqual(await (await request("/wardrobe")).json(), [
    { id: "saved", turnaround: { status: "failed", error: "This 360 view is unavailable." } },
  ]);
  assert.deepEqual(await (await request("/config")).json(), { canEdit: false, googleClientId: clientId });
  for (const route of ["/jobs", "/jobs/" + jobId, asset]) {
    assert.equal((await request(route)).status, 401);
  }
  for (const method of ["POST", "PATCH", "DELETE"]) {
    assert.equal((await request("/jobs", { method, headers: { authorization: "Bearer retired" } })).status, 401);
  }
});

test("library thumbnails keep transparency and proportions without changing the original", async (t) => {
  const { request, storage } = await fixture(t);
  const original = await sharp({ create: { width: 600, height: 900, channels: 4, background: "#00000080" } }).png().toBuffer();
  await storage.writeBytes("library/saved.png", original);
  const preview = await request("/library/saved.png?v=42&thumbnail=1");
  assert.equal(preview.headers.get("content-type"), "image/webp");
  assert.match(preview.headers.get("cache-control"), /immutable/);
  const { format, width, height, hasAlpha } = await sharp(Buffer.from(await preview.arrayBuffer())).metadata();
  assert.deepEqual([format, width, height, hasAlpha], ["webp", 320, 480, true]);
  const full = await request("/library/saved.png?v=42");
  assert.equal(full.headers.get("content-type"), "image/png");
  assert.deepEqual(Buffer.from(await full.arrayBuffer()), original);
  assert.equal((await request("/library/missing.png?thumbnail=1")).status, 404);
});

test("missing or invalid Google settings fail closed", async (t) => {
  for (const settings of [{ WARDROBE_OWNER_EMAIL: "" }, { GOOGLE_CLIENT_ID: "accidental-secret" }]) {
    const { request } = await fixture(t, settings);
    assert.deepEqual(await (await request("/config")).json(), { canEdit: false, googleClientId: null });
    assert.equal((await request("/auth/challenge", { method: "POST" })).status, 503);
    assert.equal((await request("/jobs")).status, 401);
  }
});

test("only the configured, verified Google identity can sign in", async (t) => {
  const { login } = await fixture(t);
  for (const claims of [{ aud: "other" }, { iss: "https://other.test" }, { nonce: "other" }, { exp: 1 }]) {
    assert.equal((await login(claims)).status, 401);
  }
  assert.equal((await login({ email_verified: false })).status, 403);
  assert.equal((await login({ email: "someone@gmail.com" })).status, 403);
  assert.equal((await login()).status, 200);
  assert.equal((await login({ sub: "456" })).status, 403);
});

test("non-Gmail addresses require a Google Workspace account", async (t) => {
  const account = "owner@example.org";
  const { login } = await fixture(t, { WARDROBE_OWNER_EMAIL: account });
  assert.equal((await login({ email: account })).status, 403);
  assert.equal((await login({ email: account, hd: "example.org" })).status, 200);
});

test("a Google sign-in challenge is only accepted once, even after logout", async (t) => {
  const { signInAttempt, request } = await fixture(t);
  const attempt = await signInAttempt();
  const signedIn = await attempt();
  assert.equal(signedIn.status, 200);
  await request("/auth/logout", { method: "POST", cookie: cookiePair(signedIn) });
  assert.equal((await attempt()).status, 401);
});

test("session cookies authorize photos and same-origin changes, then expire or revoke on logout", async (t) => {
  const { login, request, storage } = await fixture(t);
  const signedIn = await login();
  assert.match(signedIn.headers.getSetCookie()[0], /^__Host-wardrobe-session=.*HttpOnly; SameSite=Strict; Secure/);
  const cookie = cookiePair(signedIn);
  await storage.writeBytes("jobs/" + jobId + "/original.png", Buffer.from("private"));
  assert.equal((await (await request("/config", { cookie })).json()).canEdit, true);
  assert.equal(await (await request(asset, { cookie })).text(), "private");
  const logout = { method: "POST", cookie };
  assert.equal((await request("/auth/logout", { ...logout, headers: { origin: "https://other.test" } })).status, 403);
  assert.equal((await request("/auth/logout", { ...logout, headers: { "X-Wardrobe-Request": "" } })).status, 403);
  assert.equal((await request("/auth/logout", logout)).status, 200);
  assert.equal((await request(asset, { cookie })).status, 401);
  const next = cookiePair(await login());
  await storage.updateJson("auth/owner.json", (owner) => {
    owner.sessions[0].expiresAt = Date.now() - 1;
    return owner;
  });
  assert.equal((await request(asset, { cookie: next })).status, 401);
});

test("concurrent AI requests share a durable daily allowance", async (t) => {
  const { storage, setting } = await fixture(t, { WARDROBE_DAILY_LIMIT: "2" });
  const owner = createOwnerAccess({ storage, setting });
  const results = await Promise.allSettled(Array.from({ length: 4 }, () => owner.reserveRequest()));
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 2);
  assert.equal(results.filter((result) => result.reason?.status === 429).length, 2);
  await assert.rejects(createOwnerAccess({ storage, setting }).reserveRequest(), { status: 429 });
  await storage.updateJson("auth/owner.json", (record) => ({ ...record, usage: { day: "2020-01-01", used: 2 } }));
  await owner.reserveRequest();
});

test("renaming and recategorizing a piece keeps its search and generation data", async (t) => {
  const { storage, request, login } = await fixture(t);
  const cookie = cookiePair(await login());
  const piece = {
    id: "import-" + jobId, name: "Pants", part: "upperbody", color: "#141512", secondaryColor: "#b9a54f",
    tags: ["cargo pockets", "compass badge"], turnaround: { status: "ready", frames: ["saved.png"] },
  };
  await storage.writeJson("library/library.json", [piece]);
  const data = { name: "Black Cargo Pants", part: "lowerbody" };
  const res = await request("/wardrobe/" + piece.id, {
    method: "PATCH", cookie,
    data: { ...data, color: "#ffffff", secondaryColor: null, tags: [], turnaround: null },
  });
  assert.equal(res.status, 200);
  const [{ updatedAt, ...stored }] = await storage.readJson("library/library.json");
  assert.ok(updatedAt);
  assert.deepEqual(stored, { ...piece, ...data });
});

test("only the owner can list and unlist a piece, independently of its category and product source", async (t) => {
  const { storage, request, login } = await fixture(t);
  const piece = { id: "import-" + jobId, name: "Black cap", part: "accessories_up", productUrl: "https://brand.test/cap" };
  await storage.writeJson("library/library.json", [piece]);
  const route = "/wardrobe/" + piece.id;
  const sale = {
    size: "M", ebay: "https://www.ebay.ca/itm/123456",
    grailed: "https://www.grailed.com/listings/12345-cap", poshmark: "https://poshmark.ca/listing/cap-12345",
  };
  const read = async () => (await (await request("/wardrobe")).json())[0];
  assert.equal((await request(route, { method: "PATCH", data: { sale } })).status, 401);
  assert.deepEqual(await read(), piece);
  const cookie = cookiePair(await login());
  const patch = (data) => request(route, { method: "PATCH", cookie, data });
  assert.equal((await patch({ sale: {} })).status, 200);
  assert.deepEqual((await read()).sale, {});
  assert.equal((await patch({ sale: { ...sale, size: " M ", price: "90.50" } })).status, 200);
  const { updatedAt, ...listed } = await read();
  assert.deepEqual(listed, { ...piece, sale });
  await patch({ name: "Logo cap" });
  assert.deepEqual((await read()).sale, sale);
  await patch({ sale: { ebay: "https://ebay.us/m/example", grailed: "", poshmark: "" } });
  assert.deepEqual((await read()).sale, { ebay: "https://ebay.us/m/example" });
  await patch({ sale: null });
  const unlisted = await read();
  assert.equal(unlisted.sale, null);
  assert.equal(unlisted.productUrl, piece.productUrl);
  assert.equal(unlisted.part, piece.part);
});

test("marking a piece sold and relisting it keeps its public size and marketplace links", async (t) => {
  const { storage, request, login } = await fixture(t);
  const sale = {
    size: "L", ebay: "https://www.ebay.ca/itm/123456", grailed: "https://grailed.com/listings/12345",
    poshmark: "https://poshmark.ca/listing/hoodie-12345",
  };
  const piece = { id: "import-" + jobId, name: "Hoodie", part: "upperbody", sale };
  await storage.writeJson("library/library.json", [piece]);
  const read = async () => (await (await request("/wardrobe")).json())[0];
  const patch = (details, cookie) => request("/wardrobe/" + piece.id, { method: "PATCH", cookie, data: { sale: details } });
  const sold = { ...sale, sold: true };
  assert.equal(saleStatus((await read()).sale), "for-sale");
  assert.equal((await patch(sold)).status, 401);
  const cookie = cookiePair(await login());
  assert.equal((await patch(sold, cookie)).status, 200);
  const { updatedAt, ...publicPiece } = await read();
  assert.deepEqual(publicPiece, { ...piece, sale: sold });
  assert.equal(saleStatus(publicPiece.sale), "sold");
  assert.equal((await patch({ ...publicPiece.sale, sold: false }, cookie)).status, 200);
  assert.deepEqual((await read()).sale, sale);
  assert.equal(saleStatus((await read()).sale), "for-sale");
});

test("invalid listing links and sale details reject the entire edit", async (t) => {
  const { storage, request, login } = await fixture(t);
  const cookie = cookiePair(await login());
  const piece = { id: "import-" + jobId, name: "Cap", sale: { poshmark: "https://posh.mk/example" } };
  await storage.writeJson("library/library.json", [piece]);
  for (const sale of [
    [], true, { size: "x".repeat(33) }, { size: 42 }, { sold: "false" }, { sold: 1 },
    { ebay: "javascript:alert(1)" }, { grailed: "http://grailed.com/listings/1" },
    { grailed: "https://grailed.com.example.org/listings/1" }, { poshmark: "https://poshmark.ca@other.test/item" },
    { ebay: "https://user:pass@ebay.com/itm/1234" }, { ebay: "https://poshmark.com/listing/cap" },
  ]) {
    const response = await request("/wardrobe/" + piece.id, { method: "PATCH", cookie, data: { sale, name: "New name" } });
    assert.equal(response.status, 400);
  }
  assert.deepEqual(await storage.readJson("library/library.json"), [piece]);
});

test("review and approval keep the classified colors and tags with a sourced product name", async (t) => {
  const tasks = [];
  const { request, storage, login } = await fixture(t, { OPENAI_API_KEY: "test", WARDROBE_DAILY_LIMIT: "1" }, (task) => tasks.push(task));
  await storage.writeBytes("models/example.png", Buffer.from("test model"));
  const cookie = cookiePair(await login());
  const image = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#141512" } }).png().toBuffer();
  const productUrl = "https://brand.test/products/cargo-42";
  const tags = ["cargo pants", "compass badge"];
  t.mock.method(globalThis, "fetch", async (_, init) => {
    const input = JSON.parse(init.body);
    assert.equal(input.tools[0].type, "web_search");
    return Response.json({
      output: [{ type: "web_search_call", action: { sources: [{ url: productUrl }] } }],
      output_text: JSON.stringify({ items: [{
        name: "Black Cargo Pants", brand: "Brand", garmentType: "Cargo Pants", productName: "Brand Cargo 42", productUrl,
        part: "lowerbody", color: "#141512", secondaryColor: "#B9A54F", tags,
        boundingBox: { x: 0, y: 0, width: 1000, height: 1000 },
      }] }),
    });
  });
  const upload = await request("/jobs", {
    method: "POST", cookie, data: { imageDataUrl: "data:image/png;base64," + image.toString("base64") },
  });
  assert.equal(upload.status, 202);
  const { jobs: [job] } = await upload.json();
  assert.equal(job.metadata.name, "Brand Cargo 42");
  assert.equal(job.productUrl, productUrl);
  assert.equal(job.stages.crop.status, "approved");
  assert.equal(job.stages.garment.status, "queued");
  await Promise.all(tasks);
  const limited = await storage.readJson("jobs/" + job.id + "/job.json");
  assert.equal(limited.stages.garment.status, "failed");
  assert.match(limited.stages.garment.error, /limit|daily/i);
  const route = "/jobs/" + job.id;
  const review = await request(route + "/metadata", {
    method: "PATCH", cookie,
    data: { metadata: { name: "Cargo 42", tags: [], color: "#000000", secondaryColor: null } },
  });
  assert.equal(review.status, 200);
  assert.deepEqual((await review.json()).metadata, { ...job.metadata, name: "Cargo 42" });

  // Supply the finished cutout without calling an image model.
  const key = "jobs/" + job.id + "/job.json";
  const stored = await storage.readJson(key);
  stored.stages.garment = { status: "review", assetUrl: route + "/garment.png" };
  await storage.writeJson(key, stored);
  await storage.writeBytes("jobs/" + job.id + "/garment.png", image);
  assert.equal((await request(route + "/stages/garment/approve", { method: "POST", cookie })).status, 200);
  const [saved] = await (await request("/wardrobe")).json();
  assert.equal(saved.name, "Cargo 42");
  assert.equal(saved.productUrl, productUrl);
  assert.deepEqual(saved.palette, ["#141512", "#b9a54f"]);
  assert.deepEqual(saved.tags, tags);
});

test("a brand, a supported model and a plain description are independent per garment", async (t) => {
  const url = "https://brand.test/styles/42";
  const pants = { name: "Black Cargo Pants", brand: "Stone Island", garmentType: "Cargo Pants", productName: null, productUrl: null };
  t.mock.method(globalThis, "fetch", async (_, init) => {
    const { schema } = JSON.parse(init.body).text.format;
    assert.ok(schema.properties.items.items.required.includes("brand"));
    assert.ok(schema.properties.items.items.required.includes("garmentType"));
    return Response.json({
      output: [{ type: "web_search_call", action: { sources: [{ url }] } }],
      output_text: JSON.stringify({ items: [
        pants,
        { ...pants, brand: null },
        { ...pants, brand: "Brand", productName: "Cargo 42", productUrl: url },
        { ...pants, brand: "Brand", productName: "Studio x BRAND Cargo 42", productUrl: url },
      ] }),
    });
  });
  const items = await openAIAnalyze({ key: "test", image: Buffer.from("mock"), mime: "image/png" });
  assert.deepEqual(items.map((item) => item.name), [
    "Stone Island Cargo Pants", "Black Cargo Pants", "Brand Cargo 42", "Studio x BRAND Cargo 42",
  ]);
  assert.equal(items[0].productUrl, undefined);
  assert.equal(items[2].productUrl, url);
});

test("product lookup is owner-only, counts once, and suggests a name without changing the piece", async (t) => {
  const { request, storage, login } = await fixture(t, { OPENAI_API_KEY: "test", WARDROBE_DAILY_LIMIT: "3" });
  const piece = { id: "import-" + jobId, name: "Cargo pants", part: "lowerbody", color: "#141512", tags: ["compass badge"] };
  const image = await sharp({ create: { width: 16, height: 16, channels: 3, background: "#141512" } }).png().toBuffer();
  await storage.writeJson("library/library.json", [piece]);
  await storage.writeBytes("library/" + piece.id + "-garment.png", image);
  const url = "https://brand.test/product/cargo-42";
  const calls = [];
  t.mock.method(globalThis, "fetch", async (_, init) => {
    calls.push(JSON.parse(init.body));
    return Response.json({
      output: [{ type: "web_search_call", action: { sources: [{ url }] } }],
      output_text: JSON.stringify({ items: [{
        name: "Black Cargo Pants", brand: "Brand", garmentType: "Cargo Pants", productName: "Brand Cargo 42", productUrl: url,
      }] }),
    });
  });
  const route = "/wardrobe/" + piece.id + "/identify";
  const method = "POST";
  assert.equal((await request(route, { method })).status, 401);
  const cookie = cookiePair(await login());
  const lookup = (data) => request(route, { method, cookie, data });
  assert.equal((await lookup({ imageDataUrl: "broken" })).status, 400);
  assert.equal(calls.length, 0);
  // Clients without draft fields still search using the saved name and category.
  assert.deepEqual(await (await lookup()).json(), { name: "Brand Cargo 42", productUrl: url });
  assert.equal(calls[0].tool_choice, "required");
  assert.equal(calls[0].tools[0].type, "web_search");
  const [prompt, ...images] = calls[0].input[0].content;
  assert.deepEqual(images.map((part) => part.image_url), ["data:image/png;base64," + image.toString("base64")]);
  for (const detail of [piece.name, piece.part, piece.color, ...piece.tags]) assert.ok(prompt.text.includes(detail));
  assert.deepEqual(await (await lookup({ hint: "HAVEN" })).json(), { name: "Brand Cargo 42", productUrl: url });
  assert.match(calls[1].input[0].content[0].text, /HAVEN/);
  const label = { imageDataUrl: "data:image/png;base64," + image.toString("base64") };
  assert.deepEqual(await (await lookup(label)).json(), { name: "Brand Cargo 42", productUrl: url });
  assert.equal(calls[2].input[0].content.filter((part) => part.type === "input_image").length, 2);
  assert.equal((await lookup()).status, 429);
  assert.equal(calls.length, 3);
  assert.deepEqual(await storage.readJson("library/library.json"), [piece]);
  const patch = (productUrl) => request("/wardrobe/" + piece.id, { method: "PATCH", cookie, data: { productUrl } });
  assert.equal((await patch("javascript:alert(1)")).status, 400);
  assert.equal((await (await patch(url)).json()).productUrl, url);
  assert.equal((await (await request("/wardrobe")).json())[0].productUrl, url);
  assert.equal((await (await patch(null)).json()).productUrl, null);
});

test("Find product searches the cutout with unsaved edits and never offers a generic replacement", async (t) => {
  const { request, storage, login } = await fixture(t, { OPENAI_API_KEY: "test" });
  const piece = { id: "import-" + jobId, name: "Brown Belted Pants", part: "upperbody", tags: ["integrated belt"] };
  const draft = { name: "Gramicci Brown Belted Pants (STYLE-42)", part: "lowerbody" };
  const image = Buffer.from("saved garment cutout");
  await storage.writeJson("library/library.json", [piece]);
  await storage.writeBytes("library/" + piece.id + "-garment.png", image);
  const cookie = cookiePair(await login());
  const url = "https://brand.test/products/42";
  const product = { brand: "Gramicci", productName: "Model 42", productUrl: url };
  const calls = [];
  let items;
  t.mock.method(globalThis, "fetch", async (_, init) => {
    calls.push(JSON.parse(init.body));
    return Response.json({
      output: [{ type: "web_search_call", action: { sources: [{ url }] } }],
      output_text: JSON.stringify({ items }),
    });
  });
  const lookup = async (results) => {
    items = results;
    const response = await request("/wardrobe/" + piece.id + "/identify", { method: "POST", cookie, data: draft });
    assert.equal(response.status, 200);
    return response.json();
  };
  const noMatch = { name: null, productUrl: null };
  assert.deepEqual(await lookup([]), noMatch);
  assert.deepEqual(await lookup([{ name: "Brown Belted Pants", brand: null, productName: null, productUrl: null }]), noMatch);
  assert.deepEqual(await lookup([{ ...product, productUrl: "https://brand.test/unverified" }]), noMatch);
  assert.deepEqual(await lookup([product]), { name: "Gramicci Model 42", productUrl: url });
  const [prompt, photo] = calls[0].input[0].content;
  assert.ok(prompt.text.includes(draft.name));
  assert.ok(prompt.text.includes(draft.part));
  assert.ok(prompt.text.includes(piece.tags[0]));
  assert.ok(!prompt.text.includes(piece.part));
  assert.deepEqual(photo, { type: "input_image", detail: "high", image_url: "data:image/png;base64," + image.toString("base64") });
  assert.deepEqual(calls[0].text.format.schema.properties.items.items.required, ["brand", "productName", "productUrl"]);
  assert.deepEqual(await storage.readJson("library/library.json"), [piece]);
});

test("a multi-angle import reads every image and drops unsourced model names", async (t) => {
  const tasks = [];
  const { request, login, storage } = await fixture(t, { OPENAI_API_KEY: "test", WARDROBE_DAILY_LIMIT: "2" }, (task) => tasks.push(task));
  await storage.writeBytes("models/example.png", Buffer.from("test model"));
  const cookie = cookiePair(await login());
  const urls = await Promise.all(["#141512", "#fafafa"].map(async (background) => {
    const bytes = await sharp({ create: { width: 64, height: 64, channels: 3, background } }).png().toBuffer();
    return "data:image/png;base64," + bytes.toString("base64");
  }));
  const calls = [];
  t.mock.method(globalThis, "fetch", async (_, init) => {
    if (JSON.parse(init.body).stream) {
      const event = { type: "response.output_item.done", item: { type: "image_generation_call", result: urls[0].split(",")[1] } };
      return new Response(`data: ${JSON.stringify(event)}\n\n`, { headers: { "Content-Type": "text/event-stream" } });
    }
    calls.push(JSON.parse(init.body));
    return Response.json({
      output: [{ type: "web_search_call", action: { sources: [{ url: "https://brand.test/unrelated" }] } }],
      output_text: JSON.stringify({ items: [{
        name: "Black Cargo Pants", brand: "Brand", garmentType: "Cargo Pants",
        productName: "Brand Cargo 42", productUrl: "https://brand.test/cargo-42",
        part: "lowerbody", boundingBox: { x: 0, y: 0, width: 1000, height: 1000 },
      }] }),
    });
  });
  const res = await request("/jobs", { method: "POST", cookie, data: { mode: "angles", imageDataUrls: urls } });
  assert.equal(res.status, 202);
  const { jobs } = await res.json();
  assert.equal(tasks.length, 1);
  await Promise.all(tasks);
  const completed = await (await request("/jobs/" + jobs[0].id, { cookie })).json();
  assert.equal(completed.status, "complete");
  assert.equal(completed.item.id, "import-" + jobs[0].id);
  assert.equal(completed.item.turnaround.status, "failed");
  assert.deepEqual(await storage.listJobIds(), []);
  const wardrobe = await (await request("/wardrobe")).json();
  assert.deepEqual(wardrobe.map((item) => item.name), ["Brand Cargo Pants"]);
  assert.equal(jobs[0].metadata.name, "Brand Cargo Pants");
  assert.equal(calls.length, 1);
  const inputs = calls[0].input[0].content.filter((part) => part.type === "input_image");
  assert.equal(inputs.length, 2);
  assert.notEqual(inputs[0].image_url, inputs[1].image_url);
});

test("piece and outfit spins save only the eight ordered frames", async (t) => {
  const tasks = [];
  const { storage, request, login } = await fixture(t, { OPENAI_API_KEY: "test" }, (task) => tasks.push(task));
  const cookie = cookiePair(await login());
  const top = { id: "import-" + jobId, part: "upperbody", color: "#ff00ff" };
  const bottom = { id: "import-17030336-d5d0-4977-bc81-ad6ef798aa95", part: "lowerbody", color: "#ff00ff" };
  await storage.writeJson("library/library.json", [top, bottom]);
  const input = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#404040" } }).png().toBuffer();
  await storage.writeBytes("models/example.png", input);
  for (const piece of [top, bottom]) await storage.writeBytes(`library/${piece.id}-garment.png`, input);
  const sheet = await sharp({ create: { width: 384, height: 256, channels: 3, background: "#00ff00" } })
    .composite(Array.from({ length: 8 }, (_, i) => ({
      left: (i % 4) * 96 + 30, top: Math.floor(i / 4) * 128 + 10,
      input: { create: { width: 36, height: 108, channels: 3, background: { r: 20 + i * 20, g: 50, b: 50 } } },
    }))).png().toBuffer();
  t.mock.method(globalThis, "fetch", async () => {
    const event = { type: "response.output_item.done", item: { type: "image_generation_call", result: sheet.toString("base64") } };
    return new Response(`data: ${JSON.stringify(event)}\n\n`, { headers: { "Content-Type": "text/event-stream" } });
  });
  const writes = t.mock.method(storage, "writeBytes");
  for (const route of ["/wardrobe", "/outfits"]) {
    const start = route === "/wardrobe"
      ? await request(`/wardrobe/${top.id}/turnaround`, { method: "POST", cookie })
      : await request("/outfits", { method: "POST", cookie, data: { pieces: { top: top.id, bottom: bottom.id } } });
    assert.equal(start.ok, true);
    const { id } = await start.json();
    await tasks.shift();
    const [{ turnaround }] = await (await request(route)).json();
    assert.equal(turnaround.status, "ready", turnaround.error);
    assert.equal(turnaround.frames.length, 8);
    assert.equal("sheet" in turnaround, false);
    assert.equal(writes.mock.callCount(), 8);
    writes.mock.resetCalls();
    for (const [i, frame] of turnaround.frames.entries()) {
      const url = new URL(frame, origin);
      assert.equal(url.pathname, `/api/import/library/${id}-turn-${i + 1}.png`);
      assert.ok(url.searchParams.get("v"));
      const response = await request(frame.slice("/api/import".length));
      const pixel = await sharp(Buffer.from(await response.arrayBuffer()))
        .extract({ left: 48, top: 64, width: 1, height: 1 }).raw().toBuffer();
      assert.equal(pixel[0], 20 + i * 20);
    }
    assert.equal(await storage.exists(`library/${id}-turnaround.png`), false);
  }
});

test("deleting a legacy piece still removes its combined sheet and the sheets of dependent outfits", async (t) => {
  const { storage, request, login } = await fixture(t);
  const id = "import-" + jobId;
  const outfitId = "outfit-" + jobId;
  const files = [id, outfitId].flatMap((key) => [`library/${key}-turnaround.png`, `library/${key}-turn-1.png`]);
  for (const file of files) await storage.writeBytes(file, Buffer.from("legacy"));
  await storage.writeJson("library/library.json", [{ id }]);
  await storage.writeJson("library/outfits.json", [{ id: outfitId, pieces: { top: id } }]);
  const response = await request("/wardrobe/" + id, { method: "DELETE", cookie: cookiePair(await login()) });
  assert.equal(response.status, 200);
  for (const file of files) assert.equal(await storage.exists(file), false);
});

test("a paused budget leaves existing spins and cutouts intact", async (t) => {
  const { storage, request, login } = await fixture(t, { WARDROBE_DAILY_LIMIT: "0" });
  const cookie = cookiePair(await login());
  const piece = { id: "import-" + jobId, turnaround: { status: "ready", frames: ["saved.png"] } };
  const job = { id: jobId, stages: { garment: { status: "review", assetUrl: "saved.png" } } };
  await storage.writeJson("library/library.json", [piece]);
  const key = "jobs/" + jobId + "/job.json";
  await storage.writeJson(key, job);
  for (const route of ["/wardrobe/" + piece.id + "/turnaround", "/jobs/" + jobId + "/stages/garment/regenerate"]) {
    assert.equal((await request(route, { method: "POST", cookie, data: {} })).status, 429);
  }
  assert.deepEqual(await storage.readJson("library/library.json"), [piece]);
  assert.deepEqual(await storage.readJson(key), job);
});
