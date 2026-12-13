# Brand asset originals

Full-resolution source files. This folder is **not** served by the website:
anything under `public/` is publicly downloadable, so originals live here and
only web-ready copies go in `public/`.

| Original | Web copy used by the site |
|---|---|
| `originals/Bo’s Original Mixed Nut Butter Jar.png` | `public/images/products/the-original-4oz.png` |
| `originals/Bo At The Lake.JPG` | `public/images/bo/bo-at-the-lake.jpg` (2400 px wide, metadata removed) |

The official logo SVGs stay in `public/branding/` because the site renders them directly.

## Adding a new photo

1. Put the original here, in `originals/`.
2. Save a web copy under `public/images/…`: resize to about 2400 px on the
   long edge and strip camera/location metadata. For example:

   ```bash
   node -e "require('sharp')(process.argv[1]).rotate().resize({width:2400,withoutEnlargement:true}).jpeg({quality:82,mozjpeg:true}).toFile(process.argv[2])" "brand-assets/originals/photo.jpg" "public/images/photo.jpg"
   ```

3. Reference the web copy from `src/content/` (e.g. `src/content/media.ts`).
