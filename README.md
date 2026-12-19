<div align="center">

# WarDrip

A personal wardrobe gallery. Photograph a piece, get a clean cutout and a 360 spin of it on you. Then mix pieces into outfits and see the whole look.

[![License: MIT](https://img.shields.io/badge/license-MIT-191919?style=flat-square)](LICENSE)
[![Node 22+](https://img.shields.io/badge/node-22%2B-191919?style=flat-square)](package.json)

</div>

![Drip gallery with twelve pieces, categories and search in a left rail](docs/screenshots/gallery.png)

![Piece viewer with the 360 spin, product cutout, name and category](docs/screenshots/editor.png)

## What it does

- Suggests a name and category from the uploaded photos and checks product matches against web sources
- Extracts a clean cutout on a transparent background
- Takes several photos of one piece as angles of the same garment
- Generates an eight view 360 spin of you wearing the piece, with a generic face in place of yours. Drag or use the arrow keys to turn it
- Draws a different reference photo of you from a pool for every generation, so the look varies between pieces and regenerations
- Dresses the rest of you from your own wardrobe in every spin, borrowing pairings from your saved outfits, and picks a different look each time you regenerate
- Builds outfits from the pieces you own. Pick a top, jacket, bottom, accessory and shoes, and get one 360 spin of you wearing all of them
- Searches pieces and outfits by name, category, color or detail, and keeps the current view in the URL
- Shows visitors a read-only gallery. Only the owner can view pending uploads, edit, import, build outfits, regenerate or delete.
- Runs locally against a `data/` folder, or on Vercel with a private Blob store so you can import from your phone

## Quick start

```bash
git clone https://github.com/chaodonghu/wardrip.git
cd wardrip
npm install
cp .env.example .env
npm run dev
```

Add `OPENAI_API_KEY` to `.env` and put a few full-body photos of yourself in `data/models/`. A single photo at `data/model-reference.png` also works. Set up owner sign-in below, restart the app and open [localhost:5173](http://localhost:5173).

Choose photos with an unobstructed torso. Bags and straps can appear in generated views. To retire a reference, move it from `data/models/` to `data/retired-models/` and check the fallback photo too. On Vercel, move the matching private blob outside `models/`. Publishing local data leaves older photos in Blob. Changes affect future spins, and you can choose **Regenerate** to refresh a saved one.

## Owner sign-in

1. Open [Google Auth Platform](https://console.cloud.google.com/auth/clients) and select or create a project. Configure the app's branding and audience. For an external app in testing, add the owner as a test user.
2. Create an OAuth client of type **Web application**. Under **Authorized JavaScript origins**, add `http://localhost`, `http://localhost:5173` and the exact HTTPS origin of the deployed site. Include the port for each local server you use.
3. Set `GOOGLE_CLIENT_ID` to the web client ID ending in `.apps.googleusercontent.com` and `WARDROBE_OWNER_EMAIL` to your exact Gmail or Google Workspace address. Set both in `.env` locally and in Vercel's production environment for the hosted app. The public client ID is the only Google credential the app needs. [Google setup guide](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid)
4. Select the profile icon at the bottom of the sidebar, or beside Search on a phone. The server verifies the Google token, checks the configured address and pins the Google account ID in private storage on first sign-in. Sessions last seven days. **Sign out** revokes the current browser session.

If Chrome’s account chooser doesn’t open, select **Switch to pop-up sign-in**, then **Sign in with Google** again. Allow pop-ups for the gallery if your browser blocks the Google window.

If Google shows `401: invalid_client` with “no registered origin”, open the Web application client that matches `GOOGLE_CLIENT_ID`. Check **Authorized JavaScript origins** against the address in the Wardrobe tab. For [local development](http://localhost:5173), save both `http://localhost` and `http://localhost:5173` as separate entries. If Vite uses a different port, add that origin too. [Google’s setup guide](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) covers local origins and the referrer policy.

The gallery stays read-only when either setting is missing. For an existing install, replace `WARDROBE_IMPORT_SECRET` with the two Google settings. The app discards the old browser credential. Access the editor over HTTPS or localhost.

## Importing

Open the import panel and choose one or more photos.

- One photo imports as one piece.
- Several photos ask whether they are one piece from several angles or separate pieces. One piece takes up to four angles. Remove photos from the selection to get under the limit.
- Confirm the crop first, then review the cutout, name and category. You can regenerate the cutout with a note.
- Approving the cutout saves the piece and starts the 360 spin. You can regenerate it from the item viewer.
- OpenAI refuses to redraw some licensed characters and logos, even on clothing you own. A piece with that artwork fails at the cutout step with a message saying so, and the only option is to remove it from the queue.

Local imports use `data/`. When you approve the cutout, the app saves the piece and removes the import job and its original photos.

Generation runs on the server. Closing the import panel, or the tab, does not stop it. A step that needs your approval waits until you come back.

## Finding a product name

For a new piece, put the full garment first and include a clear label or style code as another angle. WarDrip checks all the photos together. If a search turns up a matching product page, use **Check product source** to compare it with your item. Similar styles can share a logo, so check the model before approving.

For a saved piece, sign in, open the piece and expand **Find product name**. The generated cutout alone can suggest a description. Add an original photo or label to search for a specific model. Choose **Suggest name**, review the result, then choose **Use name** and **Save**. Each lookup uses one AI request and leaves the cutout and spin intact.

## Looks

A piece is never shown on its own. Its spin dresses you in the piece plus a top, a bottom and shoes from the rest of the wardrobe, whichever of those the piece is not. A jacket gets a top under it. When you have saved outfits, one of them often lends its pairing. Otherwise the pieces are picked at random.

- Worn with, under the spin, shows the pieces that were picked. Click one to open it.
- Regenerate picks a different look.
- A new upload gets its look the moment its cutout is approved.
- Every saved outfit the piece is part of is listed under Looks, next to its own spin. Pick one to see the piece in that outfit. Nothing is generated for this.

When there are no matching pieces in your wardrobe, the spin fills in the rest of the outfit with plain, neutral basics.

## Outfits

Open Outfits in the left rail and choose New outfit. Each slot takes one piece: top, jacket, bottom, accessory and shoes. The jacket slot takes jackets and the tops that layer, so a hoodie or an overshirt can go over a tee. A T-shirt only goes in the top slot, and a jacket only in the jacket slot, whichever category it is filed under.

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

The piece viewer shows the spin, product cutout, name and category. WarDrip detects the fabric and accent colors and generates detail tags during import. Editing the name or category preserves those details for search, outfit matching and image generation.

Search by a common color name, an exact hex code or a detail such as `cargo pockets`. Color names approximate the saved swatches, so a search like `black gold cargo` can find a pair of black pants with a gold accent even if the title only contains the model name.

Filters live in the URL, so `/?type=shoes&q=pollex` opens that exact view for whoever receives it. Opening a piece adds `piece=<id>` to the URL, and **Copy link** under the spin puts that link on the clipboard. Outfits work the same way with `outfit=<id>`. On Vercel the link previews with the name and the front view of the spin when pasted into a chat.

Visitors can open saved pieces and outfits. The server requires an owner session to read the import queue, view source photos and make changes.

## Configuration

| Variable | Default |
| --- | --- |
| `OPENAI_API_KEY` | Required |
| `OPENAI_VISION_MODEL` | `gpt-6.3-astra`. Detects garments and calls the image tool |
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

Existing settings in `.env`, `.env.local`, or Vercel override the defaults. Update those values to use the new settings for future generations. Choose Regenerate on a saved piece or outfit to refresh its spin.

## Deploy to Vercel

The hosted app runs the import API as one Vercel function. A private Vercel Blob store holds the library, import jobs, reference photos, owner sessions and daily usage.

`scripts/setup-vercel.sh` runs every step below in one go after `vercel login`. The manual steps follow.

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

   The script resizes every model photo to 2048 px on the long edge before it uploads. It also replaces the hosted `library.json` with your local copy, so run it before you import from the hosted app, and again after you add or change model photos. If you have built outfits locally, they replace the hosted ones the same way.

5. Connect the project to the GitHub repo so every merge to `main` deploys to production and every pull request gets a preview URL.

   ```bash
   vercel git connect
   ```

   Without the connection, deploy by hand with `vercel deploy --prod`.

6. Register the deployed HTTPS origin with Google and tap the profile icon on your phone to sign in.

Code ships through Git. Data does not: imports and outfits made in the hosted app land in Blob directly, and `npm run publish-data` is only needed when you add model photos or import pieces locally and want them hosted. It replaces the hosted library with the local one.

Vercel stops a function after 300 seconds. If a generation step runs out of time, the job shows "Generation timed out. Try regenerating." six minutes after the step started.

Preview deployments share production's Blob store. Keep the Google settings scoped to Production for read-only previews.

## Import with Codex

The repo also bundles two Codex skills. One imports clothes from a folder and generates modeled photos; the other styles complete outfits into a modeled lookbook. The lookbook is separate from the outfits in the app: it writes square photos to `data/outfit-images/`, and the app does not show them.

```text
$import-clothes Import the clothes from ~/Pictures/outfits, create modeled photos, and add them to this wardrobe.
$generate-outfits Create modeled outfit ideas from my wardrobe.
```

Open the repo in Codex and run either prompt. The skills live in [`.agents/skills`](.agents/skills) and write to `data/` the same way the app does.

## Credits

Wardrobe started from [tandpfun/wardrobe](https://github.com/tandpfun/wardrobe) by [Thijs Simonian](https://thijs.net), which introduced the detect, cut out, and model pipeline and the gallery design. See [the original post](https://x.com/cdngdev/status/2076812846793650485). This repo keeps that idea and adds Vercel hosting, phone imports, multi-angle pieces, the 360 spin, and outfits.

## License

[MIT](LICENSE)
