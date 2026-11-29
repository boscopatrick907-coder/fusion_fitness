# Fusion Fitness website

A one-page public website. As you scroll, a cloud of particles "fuses" into the
object of each discipline: dumbbell (weight room), kettlebell (fitness), belt knot
(judo), broken board (karate) and punching bag (boxing). English and French.

Plain HTML, CSS and JavaScript with [Three.js](https://threejs.org) (MIT licence,
copied into `vendor/`). No build step, no npm install.

## Run it on your computer

ES modules do not work from a double-clicked file, so start a tiny local server:

```bash
cd website
python -m http.server 8765
```

Then open http://localhost:8765

## Before going live: fill in the real details

Open `main.js` and edit the `SITE` block at the top:

```js
const SITE = {
  phone: "+237 6XX XX XX XX",
  whatsapp: "2376XXXXXXXX",
  gyms: [
    { name: "Fusion Fitness ...", area: "Yaoundé", hours: "Mon–Sat 6:00–21:00" },
  ],
};
```

Anything left empty stays hidden, so the site never shows a fake number.
Text for both languages is in the `TEXT` block just below it.

Still to confirm with the client:
- Gym names, addresses, opening hours, phone and WhatsApp numbers
- Whether to show prices (the page currently says "ask at reception")
- Logo and photos (the page uses the brand colours and a type logo for now)

## Accessibility and performance

- Respects "reduce motion": no swirling, no intro, shapes switch calmly.
- Works without WebGL: the 3D is decoration, all text is real HTML.
- Fewer particles on phones (6,000 instead of 9,000).

## Hosting

Any static host works (Netlify, Vercel, Cloudflare Pages, GitHub Pages):
publish the `website/` folder as is.
