<div align="center">

# WarDrip

A personal wardrobe gallery. Photograph a garment, check its suggested name and see it on a model with your proportions. Combine saved pieces into outfits and spin each look through eight angles.

[![License: MIT](https://img.shields.io/badge/license-MIT-191919?style=flat-square)](LICENSE)
[![Node 22+](https://img.shields.io/badge/node-22%2B-191919?style=flat-square)](package.json)

</div>

![WarDrip gallery with search, categories, outfits and the sign-in icon in the left rail](docs/screenshots/gallery.png)

## What it does

- **Identify a piece.** Upload up to four views of the same garment, including a label. WarDrip looks for the brand, suggests a category and searches the web for a matching product page.
- **Save automatically.** Edit the name and category in your wardrobe. WarDrip keeps colors and detail tags searchable in the background.
- **Try it on.** Drag or use the arrow keys to rotate the model. Each spin uses a reference photo for proportions and a generic face.
- **Build looks.** Pair pieces from your wardrobe or see a garment with the other pieces from a saved outfit.
- **Share a view.** Copy a link to a piece, outfit or filtered gallery. Visitors can browse. Only the signed-in owner can import, edit, generate or delete.
- **Run locally or on Vercel.** Local files live in `data/`. A hosted gallery uses a private Blob store so you can import from your phone.

## Quick start

Use Node.js 22 or later.

```bash
git clone https://github.com/chaodonghu/wardrip.git
cd wardrip
npm install
cp .env.example .env
```

Add `OPENAI_API_KEY` to `.env` and put a few full-body photos of yourself in `data/models/`. A single photo at `data/model-reference.png` also works. Set up [owner sign-in](#owner-sign-in), run `npm run dev` and open [localhost:5173](http://localhost:5173).

Choose photos with an unobstructed torso. Bags and straps can appear in generated views. To retire a reference, move it from `data/models/` to `data/retired-models/` and check the fallback photo too. On Vercel, move the matching private blob outside `models/`. Publishing local data leaves older photos in Blob. Changes affect future spins, and you can choose **Regenerate** to refresh a saved one.

## Owner sign-in

1. Open [Google Auth Platform](https://console.cloud.google.com/auth/clients) and select or create a project. Configure the app's branding and audience. For an external app in testing, add the owner as a test user.
2. Create an OAuth client of type **Web application**. Under **Authorized JavaScript origins**, add `http://localhost`, `http://localhost:5173` and the exact HTTPS origin of the deployed site. Include the port for each local server you use.
3. Set `GOOGLE_CLIENT_ID` to the web client ID ending in `.apps.googleusercontent.com` and `WARDROBE_OWNER_EMAIL` to your exact Gmail or Google Workspace address. Set both in `.env` locally and in Vercel's production environment for the hosted app. The public client ID is the only Google credential the app needs. [Google setup guide](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid)
4. Select the profile icon at the bottom of the sidebar, or beside Search on a phone. The server verifies the Google token, checks the configured address and pins the Google account ID in private storage on first sign-in. Sessions last seven days. **Sign out** revokes the current browser session.

The dialog opens immediately while Google loads. Chrome can show its built-in account chooser. If it doesn’t open, select **Switch to pop-up sign-in**, then **Sign in with Google** again. Allow pop-ups for the gallery if your browser blocks the Google window.

If Google shows `401: invalid_client` with “no registered origin”, open the Web application client that matches `GOOGLE_CLIENT_ID`. Check **Authorized JavaScript origins** against the address in the Wardrobe tab. For [local development](http://localhost:5173), save both `http://localhost` and `http://localhost:5173` as separate entries. If Vite uses a different port, add that origin too. [Google’s setup guide](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) covers local origins and the referrer policy.

The gallery stays read-only when either setting is missing. For an existing install, replace `WARDROBE_IMPORT_SECRET` with the two Google settings. The app discards the old browser credential. Access the editor over HTTPS or localhost.

## Importing

1. Choose, drag in or paste a photo. A photo with several garments can produce a separate crop for each item.
2. For multiple photos, select **Separate pieces** or **One piece**. For one piece, put the full garment first. Add up to three more angles, close-ups or label photos.
3. WarDrip automatically crops each detected garment and starts generating its transparent cutout. Each cutout uses one AI request.
4. Successful cutouts appear in the wardrobe automatically and start a 360 spin. You can edit or delete a piece there. The app removes the import job and its original photos. Keep a copy of the label if you want to check the model again later.

Generation continues on the server after you close the tab. If the image model blocks the artwork on a piece, the import panel explains the failure and lets you remove the job.

## Finding a product name

On import, the default vision model, Astra, checks the photos together. It looks for labels, logos and badges and automatically searches the web for a matching product page. WarDrip uses the most specific name the evidence supports.

| Evidence | Suggested name |
| --- | --- |
| A style code or distinctive construction matches a product page returned by the search | The official product name, including the brand |
| A clear label or logo identifies the maker, but several styles look alike | Brand and garment type, such as **Stone Island Cargo Pants** |
| Only the garment type and color are clear | A description, such as **Black Cargo Pants** |

A badge alone rarely identifies the exact style. For the best match, include a sharp photo of the inside label with its article number when you import the piece.

**Already saved a piece?** Open it while signed in and select **Find product** beside **Name**. If you know the brand or style code, you can type it into **Name** before searching. WarDrip uses the current name and category, including unsaved edits, along with the generated cutout, colors and detail tags.

Check the source before choosing **Use name and link**, then **Save**. If the search finds no matching product page, your name stays as entered. The saved product link is visible to visitors.

## Search and editing

The viewer shows the spin, product cutout, name and category. The owner can edit **Name** and **Category**. Import automatically records the primary fabric color, an optional accent color and up to four detail tags. These also help with image generation and outfit matching.

Search covers both pieces and outfits, including the pieces in each outfit. Try `gold compass cargo` to find the Stone Island pants by their accent, badge and garment type. Color names approximate the stored swatches. Use `#b9a54f` for an exact hex match. Previously saved colors and tags work without running detection again.

<p align="center">
  <img src="docs/screenshots/editor.png" alt="Stone Island Cargo Pants in the piece viewer with the spin, cutout, name and category" width="408" />
</p>

## For sale

Open a piece while signed in, set **Sale tag** to **For sale** and choose **Save**. You can add a size and one HTTPS listing link each for eBay, Grailed and Poshmark. These details are public. **View product** still points to the original product page.

Listed pieces stay in their usual category and appear under **For sale** at `/?type=for-sale`. Hover over the tag to preview listings. With one link, clicking the tag opens it directly. With several, select a marketplace. Opening the piece also shows the listings.

Choose **Sold** and save to keep the piece, size and links public in the wardrobe. The outlined tag fills in and the piece leaves the **For sale** filter and count. Choose **For sale** again to relist it.

Choose **None** and save to remove the tag and listing details from WarDrip. Changing the tag leaves the external listings unchanged.

## Looks

Each new spin starts as a sheet of eight views. WarDrip removes the background before separating the frames, then lines up the feet and leaves room above the hair and below the shoes. It processes the sheet in memory and saves only the eight frames. Existing spins keep their saved frames. **Regenerate** creates a new spin with the updated framing.

A single-piece spin fills out the look with a top, bottoms and shoes from your wardrobe. A jacket gets a top underneath. WarDrip can borrow combinations from your saved outfits and fills missing slots with neutral basics.

- **Worn with** lists the pieces in the spin. Select one to open it.
- **Looks** lists saved outfits containing the piece. Switching between them reuses existing spins.
- **Regenerate** runs a new generation and can pick a different combination and reference photo.

## Outfits

Open **Outfits** in the left rail and choose **New outfit**. Pick up to one top, jacket, bottom, accessory and pair of shoes. The jacket slot also accepts layers like hoodies and overshirts. A T-shirt goes in the top slot.

- The preview lays the cutouts out as you pick, so trying combinations is instant and free.
- Try it on generates one 360 spin of you wearing every piece you picked. Generation keeps running on the server if you close the tab.
- An outfit needs at least two pieces. Slots you leave empty are filled with plain basics.
- A combination is saved once. Pick it again and the builder opens the outfit you already have.
- Open an outfit to spin it, rename it, regenerate it, or jump to any of its pieces.
- Deleting a piece deletes the outfits that use it.

Locally, outfits are saved to `data/imported/outfits.json`, beside their frames.

![Saved outfits in the gallery, next to the New outfit tile](docs/screenshots/outfits.png)

<p align="center">
  <img src="docs/screenshots/outfit-builder.png" alt="Outfit builder with a piece picked in every slot and the cutouts laid out above" width="380" />
  <img src="docs/screenshots/outfit.png" alt="Saved outfit with its 360 spin and the pieces it is made of" width="380" />
</p>

## Sharing

Search, category and selection stay in the URL. For example, `/?type=shoes&q=pollex` opens the matching shoes. Use **Copy link** under a spin to share a specific piece or outfit. Vercel builds a link preview from the saved name and the front view.

Visitors can browse saved pieces and outfits. The public gallery also receives the colors and tags used for search. The server requires an owner session to read the import queue, view original photos or make changes.

## Configuration

| Variable | Default |
| --- | --- |
| `OPENAI_API_KEY` | Required |
| `OPENAI_VISION_MODEL` | `gpt-6.3-astra`. Classifies garments, reads labels and looks up products |
| `OPENAI_IMAGE_TOOL_MODEL` | Follows `OPENAI_VISION_MODEL`. Overrides the model that calls the image tool |
| `OPENAI_IMAGE_MODEL` | `gpt-image-2.6-sunburst`. Renders cutouts and spins |
| `OPENAI_GARMENT_MODEL` | Follows `OPENAI_IMAGE_MODEL` for cutouts |
| `OPENAI_MODELED_MODEL` | Follows `OPENAI_IMAGE_MODEL` for single-piece spins |
| `OPENAI_OUTFIT_MODEL` | Follows `OPENAI_IMAGE_MODEL` for outfit spins |
| `OPENAI_IMAGE_QUALITY` | `xhigh` for cutouts and spins |
| `OPENAI_TURNAROUND_SIZE` | `3072x2048` for the full sheet of eight views. Cutouts use `1024x1024` |
| `WARDROBE_MODEL_REFERENCE` | `data/model-reference.png`. Fallback when `data/models/` is empty |
| `WARDROBE_DATA_DIR` | `data` |
| `GOOGLE_CLIENT_ID` | Unset. Web client ID for Google sign-in |
| `WARDROBE_OWNER_EMAIL` | Unset. The single account allowed to edit |
| `WARDROBE_DAILY_LIMIT` | `60` AI requests per UTC day. Each detection, product lookup, cutout and spin counts separately, including failed attempts and manual retries. Set to `0` to pause paid work. |
| `WARDROBE_STORAGE` | Unset, which uses `data/`. Set `blob` to use Vercel Blob |
| `BLOB_READ_WRITE_TOKEN` | Written to `.env.local` by `vercel env pull` |

Settings in `.env`, `.env.local` or Vercel override these defaults. Restart the local server or redeploy after a change. New settings apply to future requests. Saved titles, cutouts and spins stay as they are until you edit or regenerate them.

## Deploy to Vercel

The hosted app runs the import API as one Vercel function. A private Vercel Blob store holds the library, import jobs, reference photos, owner sessions and daily usage.

For an empty project, `scripts/setup-vercel.sh` links the project, sets up Blob, publishes local data and deploys. It replaces the project link and uploads your local library. For an existing gallery, check the linked team and project first and use the relevant steps below.

1. Link the project.

   ```bash
   vercel link
   ```

2. Create a private Blob store and connect it to every environment. Connecting the store adds `BLOB_READ_WRITE_TOKEN` to the project.

   ```bash
   vercel blob create-store wardrobe --access private
   ```

3. Add the OpenAI key and both Google settings to Production. Add any generation overrides from the configuration table the same way.

   ```bash
   vercel env add OPENAI_API_KEY production
   vercel env add GOOGLE_CLIENT_ID production
   vercel env add WARDROBE_OWNER_EMAIL production
   ```

4. Pull the Blob token into `.env.local`, then upload your model photos and your local library.

   ```bash
   vercel env pull .env.local
   npm run publish-data
   ```

   **Use this upload for initial setup.** The script replaces the hosted library with your local copy. It also replaces the hosted outfits if a local outfits file exists. To add a reference photo to an active gallery, upload the photo to the private store under `models/`.

5. Connect the project to the GitHub repo so every merge to `main` deploys to production and every pull request gets a preview URL.

   ```bash
   vercel git connect
   ```

   Without the connection, deploy by hand with `vercel deploy --prod`.

6. Register the deployed HTTPS origin with Google and tap the profile icon on your phone to sign in.

Hosted imports and edits go directly to Blob. A normal code deployment keeps those records in place. You can rename an item or fix a category on the live site without redeploying.

Vercel stops a function after 300 seconds. If a generation step runs out of time, the job shows "Generation timed out. Try regenerating." six minutes after the step started.

Preview deployments share production's Blob store. Keep the Google settings scoped to Production for read-only previews.

## Development checks

`npm run check` runs the tests and builds the production bundle. Tests cover owner access, import approval, product naming, color and tag search, and the eight-frame split. They simulate OpenAI responses to check title selection without spending the generation budget. They don’t measure recognition accuracy on real garments.

## Import with Codex

The repo bundles two Codex skills. One imports clothes from a folder and generates modeled photos. The other styles complete outfits for a lookbook. Lookbook images live in `data/outfit-images/` outside the app’s outfit gallery.

```text
$import-clothes Import the clothes from ~/Pictures/outfits, create modeled photos, and add them to this wardrobe.
$generate-outfits Create modeled outfit ideas from my wardrobe.
```

Open the repo in Codex and run either prompt. The skills live in [`.agents/skills`](.agents/skills) and write to `data/` the same way the app does.

## License

[MIT](LICENSE)

WarDrip was inspired by [Thijs Simonian’s Wardrobe](https://github.com/tandpfun/wardrobe).
