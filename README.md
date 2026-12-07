# Liam Balmaceda, portfolio

A one-page portfolio in plain HTML, CSS, and JavaScript. There's no build step: the files you see are the site.

## Files

- `index.html`: all the words on the page. Each project is an `<li class="stop">` in the Projects section.
- `styles.css`: colors, fonts, and layout. The color palette is at the top.
- `script.js`: the light/dark switch, the odometer intro, skill highlighting, the route filling in as you scroll, and the email Copy button.
- `world.js`: the 3D map behind the page (farm fields, the route, the two towns, the car, and a pin or billboard per project). The camera follows the section you're reading. If a browser can't run WebGL, the page stays 2D.
- `images/`: project screenshots (1280 by 800, WebP). They show in the project list and on the billboards.
- `vendor/`: a minified copy of [Three.js](https://threejs.org) 0.187.0 and its MIT license.
- `favicon.svg`: the tab icon.

When you change `styles.css`, `script.js`, or `world.js`, raise the `?v=` number on its link near the top of `index.html` (for example `?v=2` to `?v=3`). Browsers keep the old file for a few minutes otherwise, and a new page with an old file can look broken.

If you add a project, also add its spot on the route to `stopTs` in `world.js` (a number from 0 at Wheeling to 1 at Urbana-Champaign).

The odometer intro plays once per visit (it's remembered until the tab closes) and never when the reduced-motion setting is on. To see it again, open the site in a new tab.

## Add or change a project

Copy an existing `<li class="stop">` in `index.html` and edit it. To give it a screenshot, add a `<figure class="shot">` with the image under its title, like Bridge has; on the 3D map, that project then gets a billboard showing the screenshot instead of a pin. Keep billboards at least 0.09 apart in `stopTs` so they don't cover each other. The technologies go in its `<ul class="tech">`. A skill button in the Skills section matches a project when its `data-skill` is exactly the same text as one of the project's technologies, and the count on the button updates by itself.

## Preview it on your computer

```powershell
python -m http.server 4173
```

Then open http://localhost:4173.

## Publish it

Any static host works, since it's just files:

- **GitHub Pages**: put the files in a public repository named `cellocode98.github.io`, and the site appears at https://cellocode98.github.io.
- **Vercel**: import the repository at vercel.com/new (no settings to change), then set the project's domain to something like `liambalmaceda.vercel.app`.
