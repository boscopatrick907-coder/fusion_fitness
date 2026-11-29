/*
 * Fusion Fitness website.
 *
 * One idea drives the page: a cloud of ink particles that "fuses" into the
 * object of each discipline as you scroll (dumbbell, kettlebell, belt knot,
 * broken boards, punching bag). Each page section names its shape with
 * data-shape="...". The particles also scatter away from the mouse or finger.
 *
 * No build step: open with any static server (see website/README.md).
 */
import * as THREE from "three";
import { MeshSurfaceSampler } from "./vendor/MeshSurfaceSampler.js";

/* ------------------------------------------------------------------------- *
 * 1. Gym details. FILL THESE IN with the client's real information.
 *    Anything left empty stays hidden on the page; nothing fake is shown.
 * ------------------------------------------------------------------------- */
const SITE = {
  // From the club's Google profile. Facebook and Instagram list other numbers
  // (689 62 60 04, 697 86 23 13, 677 59 62 07): confirm with the owner which to show.
  phone: "+237 6 94 05 35 57", // shows a "Call us" button
  whatsapp: "",   // digits only, e.g. "2376XXXXXXXX" -> shows a WhatsApp button
  // Add opening hours when known, e.g. hours: "Mon–Sat 6:00–21:00"
  gyms: [
    { name: "Borne 15", area: "Yaoundé" },
    { name: "Nsam", area: "Yaoundé" },
    { name: "Superette", area: "Yaoundé" },
    { name: "TKC", area: "Biyem-Assi, Yaoundé", hours: "05:30–22:00 (7/7)" },
  ],
  facebook: "https://www.facebook.com/complexefusionfitness/",
  instagram: "https://www.instagram.com/complexe_fusion_fitness/",
};

/* ------------------------------------------------------------------------- *
 * 2. Text in English and French
 * ------------------------------------------------------------------------- */
const TEXT = {
  en: {
    skip: "Skip to content",
    navVisit: "Find a gym",
    heroTitle: "Five ways to train. One house.",
    heroLede: "Weight room, fitness, judo, karate and boxing under one roof, with four gyms in Yaoundé.",
    scrollCue: "Scroll to see each discipline",
    v1: "Lift", v2: "Move", v3: "Throw", v4: "Strike", v5: "Box",
    d1: "Weight room",
    d1t: "Free weights and machines for building strength at your own pace, whether it is your first session or your thousandth.",
    d2: "Fitness room",
    d2t: "Treadmills, spinning bikes and group sessions that build stamina session after session. Come for the sweat, stay for the energy of the room.",
    d3: "Judo",
    d3t: "Learn to fall, to grip and to throw on the mat. Respect for your partner comes first, technique follows. Classes for children too.",
    d4: "Karate",
    d4t: "Kihon, kata and kumite. Precision and control, from your first white belt onwards.",
    d5: "Boxing",
    d5t: "Footwork, pads and the heavy bag. A workout that also teaches you to stay calm under pressure.",
    afterTitle: "After the session",
    cafeTitle: "Cafeteria",
    cafeText: "Fresh fruit, juices and supplements at the bar to refuel before you head home.",
    hammamTitle: "Hammam",
    hammamText: "Recover in the steam room after a hard session.",
    salonTitle: "Beauty salon",
    salonText: "Get your hair done on site before you head out.",
    laundryTitle: "Laundry",
    laundryText: "Leave your kit with us and pick it up clean.",
    joinTitle: "Join at the front desk",
    joinText: "Choose a plan for the discipline you want, pay, and train the same day. Ask at reception for current prices.",
    payLabel: "Ways to pay",
    cash: "Cash",
    visitTitle: "Four gyms in Yaoundé",
    gymsEmpty: "Addresses and opening hours are coming soon.",
    hoursSoon: "Opening hours for the other gyms are coming soon.",
    call: "Call us",
    quickActions: "Quick actions",
    whatsapp: "Message on WhatsApp",
    footer: "Weight room, fitness, judo, karate and boxing.",
  },
  fr: {
    skip: "Aller au contenu",
    navVisit: "Trouver une salle",
    heroTitle: "Cinq façons de s’entraîner. Une seule maison.",
    heroLede: "Musculation, fitness, judo, karaté et boxe sous un même toit, dans quatre salles à Yaoundé.",
    scrollCue: "Faites défiler pour découvrir chaque discipline",
    v1: "Soulève", v2: "Bouge", v3: "Projette", v4: "Frappe", v5: "Boxe",
    d1: "Musculation",
    d1t: "Poids libres et machines pour gagner en force à votre rythme, que ce soit votre première séance ou la millième.",
    d2: "Salle de fitness",
    d2t: "Tapis de course, vélos de spinning et séances collectives pour gagner en endurance, séance après séance. Venez pour transpirer, restez pour l’énergie de la salle.",
    d3: "Judo",
    d3t: "Apprenez à chuter, à saisir et à projeter sur le tapis. Le respect du partenaire d’abord, la technique ensuite. Cours pour enfants aussi.",
    d4: "Karaté",
    d4t: "Kihon, kata et kumite. Précision et contrôle, dès votre première ceinture blanche.",
    d5: "Boxe",
    d5t: "Jeu de jambes, pattes d’ours et sac de frappe. Un entraînement qui apprend aussi à rester calme sous pression.",
    afterTitle: "Après la séance",
    cafeTitle: "Cafétéria",
    cafeText: "Fruits frais, jus et compléments au bar pour recharger les batteries avant de rentrer.",
    hammamTitle: "Hammam",
    hammamText: "Récupérez dans le hammam après une séance intense.",
    salonTitle: "Salon de beauté",
    salonText: "Coiffure sur place avant de repartir.",
    laundryTitle: "Blanchisserie",
    laundryText: "Laissez-nous votre tenue et récupérez-la propre.",
    joinTitle: "Inscription à l’accueil",
    joinText: "Choisissez une formule pour la discipline de votre choix, payez et entraînez-vous le jour même. Demandez les tarifs actuels à l’accueil.",
    payLabel: "Moyens de paiement",
    cash: "Espèces",
    visitTitle: "Quatre salles à Yaoundé",
    gymsEmpty: "Adresses et horaires bientôt disponibles.",
    hoursSoon: "Les horaires des autres salles arrivent bientôt.",
    call: "Appelez-nous",
    quickActions: "Actions rapides",
    whatsapp: "Écrire sur WhatsApp",
    footer: "Musculation, fitness, judo, karaté et boxe.",
  },
};

function setLanguage(lang) {
  const t = TEXT[lang] || TEXT.en;
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const value = t[el.dataset.i18n];
    if (value) el.textContent = value;
  });
  document.querySelectorAll("[data-i18n-aria]").forEach((el) => {
    const value = t[el.dataset.i18nAria];
    if (value) el.setAttribute("aria-label", value);
  });
  document.querySelectorAll("[data-lang]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.lang === lang));
  });
  try { localStorage.setItem("lang", lang); } catch { /* private mode: fine */ }
}

function initialLanguage() {
  try {
    const saved = localStorage.getItem("lang");
    if (saved && TEXT[saved]) return saved;
  } catch { /* storage blocked: fall through */ }
  return (navigator.language || "en").toLowerCase().startsWith("fr") ? "fr" : "en";
}

document.querySelectorAll("[data-lang]").forEach((btn) =>
  btn.addEventListener("click", () => setLanguage(btn.dataset.lang)),
);
setLanguage(initialLanguage());

/* Gym list and contact buttons, from SITE above */
(function renderGymDetails() {
  const list = document.getElementById("gyms");
  SITE.gyms.forEach((gym) => {
    const li = document.createElement("li");
    const name = document.createElement("strong");
    name.textContent = gym.name;
    const area = document.createElement("span");
    area.textContent = gym.area;
    li.append(name, area);
    if (gym.hours) {
      const hours = document.createElement("span");
      hours.className = "hours";
      hours.textContent = gym.hours;
      li.append(hours);
    }
    list.append(li);
  });
  // No gyms listed yet -> "addresses coming soon"; listed but no hours -> "hours coming soon".
  const note = document.getElementById("gyms-empty");
  if (SITE.gyms.length > 0) {
    note.dataset.i18n = "hoursSoon";
    note.hidden = SITE.gyms.every((g) => g.hours);
  }

  const call = document.getElementById("call");
  const wa = document.getElementById("whatsapp");
  const callBar = document.getElementById("call-bar");
  if (SITE.phone) {
    call.href = callBar.href = "tel:" + SITE.phone.replace(/\s/g, "");
    call.hidden = callBar.hidden = false;
  }
  if (SITE.whatsapp) {
    wa.href = "https://wa.me/" + SITE.whatsapp.replace(/\D/g, "");
    wa.hidden = false;
  }
  document.getElementById("contact").hidden = !(SITE.phone || SITE.whatsapp);

  for (const key of ["facebook", "instagram"]) {
    if (SITE[key]) {
      const link = document.getElementById(key);
      link.href = SITE[key];
      link.hidden = false;
    }
  }
  document.getElementById("social").hidden = !(SITE.facebook || SITE.instagram);
  setLanguage(document.documentElement.lang);
})();

/* Phone action bar: hide it over the intro (the page is self-explanatory there)
   and when the gym list or footer is on screen (the same buttons are visible). */
(function actionBar() {
  const bar = document.getElementById("action-bar");
  if (!("IntersectionObserver" in window)) return;
  const watched = [document.querySelector(".hero"), document.getElementById("visit"), document.querySelector(".footer")];
  const visible = new Set();
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => (e.isIntersecting ? visible.add(e.target) : visible.delete(e.target)));
    bar.classList.toggle("is-away", visible.size > 0);
  }, { threshold: 0.15 });
  watched.forEach((el) => io.observe(el));
  bar.classList.add("is-away");
})();

/* ------------------------------------------------------------------------- *
 * 3. The 3D scene
 * ------------------------------------------------------------------------- */
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const isSmall = () => window.innerWidth <= 760;
// Landscape phones and other short screens: put the particles beside the text, not behind it.
const isShort = () => !isSmall() && window.innerHeight <= 560;
const COUNT = window.innerWidth <= 760 ? 6000 : 9000;

const canvas = document.getElementById("scene");
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
} catch (err) {
  // No WebGL (very old phone): the page still works, just without the 3D.
  console.warn("WebGL unavailable, showing the page without 3D.", err);
  canvas.remove();
}

if (renderer) startScene();

function startScene() {
  // Phones: cap the resolution a little to save battery; the dots stay sharp.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isSmall() ? 1.5 : 2));
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  camera.position.set(0, 0, 6);

  // Size of the visible area at z = 0, in world units (updated on resize).
  const view = { w: 1, h: 1 };

  /* ---- Shapes: each returns COUNT points (x, y, z) on an object's surface ---- */

  // Sample points on several geometries, more points on bigger surfaces.
  function samplePart(parts, count) {
    const out = new Float32Array(count * 3);
    const areas = parts.map(({ geo }) => surfaceArea(geo));
    const total = areas.reduce((a, b) => a + b, 0);
    const p = new THREE.Vector3();
    let i = 0;
    parts.forEach(({ geo, matrix }, k) => {
      const n = k === parts.length - 1 ? count - i : Math.round((areas[k] / total) * count);
      const sampler = new MeshSurfaceSampler(new THREE.Mesh(geo)).build();
      for (let j = 0; j < n && i < count; j++, i++) {
        sampler.sample(p);
        if (matrix) p.applyMatrix4(matrix);
        out.set([p.x, p.y, p.z], i * 3);
      }
    });
    return out;
  }

  function surfaceArea(geo) {
    const pos = geo.attributes.position;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const tri = new THREE.Triangle();
    let area = 0;
    for (let i = 0; i < pos.count; i += 3) {
      a.fromBufferAttribute(pos, i);
      b.fromBufferAttribute(pos, i + 1);
      c.fromBufferAttribute(pos, i + 2);
      area += tri.set(a, b, c).getArea();
    }
    return area;
  }

  // A geometry placed with position / rotation / scale, ready for samplePart.
  function part(geo, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}) {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(sx, sy, sz),
    );
    return { geo: geo.toNonIndexed(), matrix: m };
  }

  const Cyl = (rt, rb, h, seg = 48, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
  const HALF_PI = Math.PI / 2;

  const SHAPES = {
    dumbbell() {
      // The bar is listed three times so it gets enough particles to read clearly.
      const bar = () => part(Cyl(0.08, 0.08, 1.9, 24), { rz: HALF_PI });
      const parts = [bar(), bar(), bar()];
      for (const side of [-1, 1]) {
        parts.push(part(Cyl(0.11, 0.11, 0.08, 24), { x: side * 0.5, rz: HALF_PI }));
        parts.push(part(Cyl(0.52, 0.52, 0.12), { x: side * 0.62, rz: HALF_PI }));
        parts.push(part(Cyl(0.42, 0.42, 0.1), { x: side * 0.75, rz: HALF_PI }));
        parts.push(part(Cyl(0.3, 0.3, 0.08), { x: side * 0.85, rz: HALF_PI }));
      }
      return samplePart(parts, COUNT);
    },
    kettlebell() {
      return samplePart([
        part(new THREE.SphereGeometry(0.66, 48, 32), { y: -0.2, sy: 0.92 }),
        part(new THREE.TorusGeometry(0.4, 0.09, 16, 64, Math.PI), { y: 0.42 }),
        part(Cyl(0.09, 0.09, 0.34, 16), { x: -0.4, y: 0.27 }),
        part(Cyl(0.09, 0.09, 0.34, 16), { x: 0.4, y: 0.27 }),
        part(Cyl(0.36, 0.36, 0.04), { y: -0.8 }),
      ], COUNT);
    },
    knot() {
      // A belt knot for judo: a torus knot with two hanging belt ends.
      return samplePart([
        part(new THREE.TorusKnotGeometry(0.5, 0.14, 240, 20, 2, 3), { sz: 0.7, y: 0.18 }),
        part(new THREE.BoxGeometry(0.2, 1.0, 0.03), { x: -0.2, y: -0.72, rz: -0.22 }),
        part(new THREE.BoxGeometry(0.2, 1.0, 0.03), { x: 0.22, y: -0.74, rz: 0.2 }),
      ], COUNT);
    },
    boards() {
      // Karate: a board broken in two, with splinters flying out of the break.
      // Two thick halves folded into a V, as if just struck from above.
      const pts = samplePart([
        part(new THREE.BoxGeometry(0.95, 0.16, 0.8), { x: -0.5, y: 0.05, rz: -0.55 }),
        part(new THREE.BoxGeometry(0.95, 0.16, 0.8), { x: 0.5, y: 0.05, rz: 0.55 }),
      ], COUNT);
      // Splinters bursting downwards out of the break.
      const splinters = Math.floor(COUNT * 0.14);
      for (let i = 0; i < splinters; i++) {
        const a = -HALF_PI + (Math.random() - 0.5) * 1.6;
        const r = 0.1 + Math.pow(Math.random(), 0.7) * 1.1;
        pts.set([Math.cos(a) * r * 0.7, -0.25 + Math.sin(a) * r * 0.8, (Math.random() - 0.5) * 0.6], i * 3);
      }
      return pts;
    },
    bag() {
      const parts = [
        part(new THREE.CapsuleGeometry(0.42, 1.25, 12, 32), { y: -0.3 }),
        part(new THREE.TorusGeometry(0.43, 0.03, 8, 48), { y: 0.25, rx: HALF_PI }),
        part(new THREE.TorusGeometry(0.43, 0.03, 8, 48), { y: -0.85, rx: HALF_PI }),
      ];
      for (let k = 0; k < 4; k++) {
        parts.push(part(new THREE.TorusGeometry(0.08, 0.02, 8, 24), { y: 0.62 + k * 0.15, ry: k % 2 ? HALF_PI : 0 }));
      }
      return samplePart(parts, COUNT);
    },
    cup() {
      // Cafeteria: a cup with rising steam.
      const steam = [-0.15, 0.05, 0.22].map((x, k) => {
        const pts = [];
        for (let s = 0; s <= 12; s++) {
          const t = s / 12;
          pts.push(new THREE.Vector3(x + Math.sin(t * 6 + k * 2) * 0.07, 0.5 + t * 0.8, 0));
        }
        return part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.02, 6));
      });
      return samplePart([
        part(Cyl(0.45, 0.34, 0.85, 48, true), { y: -0.1 }),
        part(new THREE.CircleGeometry(0.34, 48), { y: -0.52, rx: HALF_PI }),
        part(new THREE.TorusGeometry(0.2, 0.05, 12, 32, Math.PI * 1.3), { x: 0.48, y: -0.06, rz: -Math.PI * 0.65 }),
        part(new THREE.TorusGeometry(0.75, 0.02, 8, 64), { y: -0.6, rx: HALF_PI }), // saucer rim
        ...steam,
      ], COUNT);
    },
    ring() {
      return samplePart([part(new THREE.TorusGeometry(1.05, 0.28, 32, 96), { rx: 1.1 })], COUNT);
    },
    cloud() {
      // Where everything starts: loose dust spread across the screen.
      const out = new Float32Array(COUNT * 3);
      for (let i = 0; i < COUNT; i++) {
        out.set([(Math.random() - 0.5) * 10, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 4], i * 3);
      }
      return out;
    },
  };

  // The hero word, sampled from the letters drawn on a hidden 2D canvas.
  function wordShape() {
    const c = document.createElement("canvas");
    c.width = 1400;
    c.height = 360;
    const ctx = c.getContext("2d");
    ctx.font = '900 300px "Big Shoulders Display", "Arial Narrow", Impact, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("FUSION", c.width / 2, c.height / 2 + 10);
    const textWidth = ctx.measureText("FUSION").width;
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    const filled = [];
    for (let y = 0; y < c.height; y += 2) {
      for (let x = 0; x < c.width; x += 2) {
        if (data[(y * c.width + x) * 4 + 3] > 128) filled.push(x, y);
      }
    }
    const worldWidth = Math.min(view.w * (isSmall() ? 0.88 : isShort() ? 0.38 : 0.72), 9);
    const k = worldWidth / textWidth;
    const out = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT; i++) {
      const j = Math.floor(Math.random() * (filled.length / 2)) * 2;
      out.set([
        (filled[j] + Math.random() * 2 - c.width / 2) * k,
        -(filled[j + 1] + Math.random() * 2 - c.height / 2) * k,
        (Math.random() - 0.5) * 0.18,
      ], i * 3);
    }
    return out;
  }

  /* ---- Where and how big each shape appears, per screen size ---- */
  function layoutFor(name) {
    const small = isSmall();
    if (name === "word") {
      if (isShort()) return { x: view.w * 0.24, y: view.h * 0.05, s: 1, spin: 0, fade: 1 };
      return { x: 0, y: view.h * (small ? 0.16 : 0.12), s: 1, spin: 0, fade: 1 };
    }
    const short = isShort();
    const s = small ? Math.min(view.w * 0.42, view.h * 0.22) : short ? view.h * 0.24 : view.h * 0.27;
    // Shapes behind text-heavy sections: on phones they become a faint backdrop.
    const backdrop = name === "ring" || name === "cup";
    return {
      x: small ? 0 : short ? view.w * 0.3 : view.w * 0.2,
      y: small ? (backdrop ? 0 : view.h * 0.2) : 0,
      s: name === "ring" ? s * 1.15 : s,
      spin: 1,
      // Behind text on phones and short screens: barely there, so text stays easy to read.
      fade: backdrop ? (small ? 0.1 : short ? 0.25 : name === "ring" ? 0.5 : 0.85) : 1,
    };
  }

  /* ---- The particles ---- */
  const geometry = new THREE.BufferGeometry();
  const aFrom = new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3);
  const aTo = new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3);
  const aRand = new Float32Array(COUNT * 4);
  for (let i = 0; i < aRand.length; i++) aRand[i] = Math.random();
  geometry.setAttribute("position", aTo); // three.js needs one; the shader uses aFrom/aTo
  geometry.setAttribute("aFrom", aFrom);
  geometry.setAttribute("aTo", aTo);
  geometry.setAttribute("aRand", new THREE.BufferAttribute(aRand, 4));

  const uniforms = {
    uMix: { value: 0 },
    uTurb: { value: reduceMotion ? 0 : 1 },
    uTime: { value: 0 },
    uSize: { value: isSmall() ? 15 : 19 },
    uPixelRatio: { value: renderer.getPixelRatio() },
    uPointer: { value: new THREE.Vector3(99, 99, 0) }, // in camera space
    uPointerForce: { value: 0 },
    uFade: { value: 1 },
    uScale: { value: 1 },
    uPlum: { value: new THREE.Color("#2A1030") },
    uRaspberry: { value: new THREE.Color("#D81B60") },
    uGold: { value: new THREE.Color("#E8B04A") },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec3 aFrom;
      attribute vec3 aTo;
      attribute vec4 aRand;
      uniform float uMix, uTurb, uTime, uSize, uPixelRatio, uPointerForce, uScale;
      uniform vec3 uPointer;
      uniform vec3 uPlum, uRaspberry, uGold;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        // Each particle starts its journey at a slightly different moment,
        // so the shape dissolves and re-forms like a wave, not all at once.
        float m = clamp((uMix - aRand.y * 0.35) / 0.65, 0.0, 1.0);
        m = m * m * (3.0 - 2.0 * m);

        vec3 p = mix(aFrom, aTo, m);

        // "Fusion": mid-journey the particles burst outwards and swirl.
        vec3 dir = normalize(aRand.xyz * 2.0 - 1.0 + 0.0001);
        float burst = sin(m * 3.14159) * uTurb;
        p += dir * burst * (0.6 + aRand.w * 0.9) / max(uScale, 0.0001);
        float a = burst * (aRand.w - 0.5) * 2.4;
        p.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xz;

        // A gentle breathing so the shape feels alive.
        p += dir * 0.012 * sin(uTime * 1.4 + aRand.w * 6.2831) * uTurb;

        vec4 mv = modelViewMatrix * vec4(p, 1.0);

        // Scatter away from the pointer (in screen-aligned camera space).
        vec2 d = mv.xy - uPointer.xy;
        float falloff = exp(-dot(d, d) * 5.0);
        mv.xy += normalize(d + 0.0001) * falloff * 0.45 * uPointerForce;

        gl_Position = projectionMatrix * mv;
        gl_PointSize = uSize * uPixelRatio * (0.55 + aRand.z * 0.9) / -mv.z;

        // Mostly plum ink, with raspberry and a few gold sparks.
        vColor = aRand.x < 0.72 ? uPlum : (aRand.x < 0.93 ? uRaspberry : uGold);
        // Particles further back are paler: a cheap depth cue.
        vAlpha = mix(0.3, 0.95, smoothstep(-8.0, -4.6, mv.z));
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uFade;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        gl_FragColor = vec4(vColor, smoothstep(0.5, 0.25, d) * vAlpha * uFade);
      }
    `,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false; // the shader moves points; skip three.js culling
  scene.add(points);

  /* ---- Build every shape once (word again on resize) ---- */
  const cache = {};
  const getShape = (name) => (cache[name] ||= name === "word" ? wordShape() : SHAPES[name]());

  /* ---- Page sections drive the morph ---- */
  const sections = [...document.querySelectorAll("[data-shape]")];
  let stops = []; // [{ name, center }] in page pixels

  function measure() {
    stops = sections.map((el) => {
      const r = el.getBoundingClientRect();
      return { name: el.dataset.shape, center: r.top + window.scrollY + r.height / 2 };
    });
  }

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    view.h = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    view.w = view.h * camera.aspect;
    uniforms.uSize.value = isSmall() ? 15 : 19;
    delete cache.word; // the word's width depends on the screen
    currentPair = null; // force the attributes to refresh
    measure();
  }

  let currentPair = null;
  function usePair(fromName, toName) {
    const key = fromName + ">" + toName;
    if (key === currentPair) return;
    currentPair = key;
    aFrom.array.set(getShape(fromName));
    aTo.array.set(getShape(toName));
    aFrom.needsUpdate = aTo.needsUpdate = true;
  }

  /* ---- Pointer ---- */
  const pointer = { x: 0, y: 0, active: false };
  window.addEventListener("pointermove", (e) => {
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
    pointer.active = true;
  }, { passive: true });
  document.addEventListener("pointerleave", () => { pointer.active = false; });
  // A finger leaving the screen (or starting a scroll) must not keep pushing particles away.
  const release = (e) => { if (e.pointerType !== "mouse") pointer.active = false; };
  window.addEventListener("pointerup", release, { passive: true });
  window.addEventListener("pointercancel", release, { passive: true });
  window.addEventListener("blur", () => { pointer.active = false; });

  /* ---- Animation loop ---- */
  let smoothScroll = window.scrollY;
  let intro = reduceMotion ? 1 : 0; // the opening moment: dust fuses into FUSION
  const smooth = new THREE.Vector3(); // x, y, scale of the object (eased)
  let smoothSpin = 0, smoothFade = 1, spinAngle = 0;
  const clock = new THREE.Clock();
  const ease = (t) => 1 - Math.pow(1 - t, 3);

  function frame() {
    const dt = Math.min(clock.getDelta(), 0.05);
    uniforms.uTime.value += dt;

    // Ease the scroll position so the morph glides instead of jumping.
    smoothScroll += (window.scrollY - smoothScroll) * (reduceMotion ? 1 : 0.1);
    const probe = smoothScroll + window.innerHeight / 2;

    // Which two sections are we between, and how far along?
    let i = 0;
    while (i < stops.length - 2 && probe > stops[i + 1].center) i++;
    const a = stops[i], b = stops[i + 1] || stops[i];
    const t = b === a ? 0 : THREE.MathUtils.clamp((probe - a.center) / (b.center - a.center), 0, 1);
    // Hold each shape while its text is on screen; morph in between.
    let mix = THREE.MathUtils.clamp((t - 0.3) / 0.6, 0, 1);

    let fromName = a.name, toName = b.name;
    if (intro < 1) {
      if (i > 0 || mix > 0) intro = 1; // visitor scrolled straight away: skip the intro
      else {
        intro = Math.min(1, intro + dt / 2.4);
        fromName = "cloud";
        toName = "word";
        mix = ease(intro);
      }
    }
    usePair(fromName, toName);
    uniforms.uMix.value = mix;

    // Blend position, size, spin and opacity between the two layouts.
    const la = layoutFor(fromName === "cloud" ? "word" : fromName), lb = layoutFor(toName);
    const k = mix * mix * (3 - 2 * mix);
    const target = new THREE.Vector3(
      THREE.MathUtils.lerp(la.x, lb.x, k),
      THREE.MathUtils.lerp(la.y, lb.y, k),
      THREE.MathUtils.lerp(la.s, lb.s, k),
    );
    smooth.lerp(target, reduceMotion ? 1 : 0.12);
    smoothSpin += (THREE.MathUtils.lerp(la.spin, lb.spin, k) - smoothSpin) * 0.08;
    smoothFade += (THREE.MathUtils.lerp(la.fade, lb.fade, k) - smoothFade) * 0.08;

    points.position.set(smooth.x, smooth.y, 0);
    points.scale.setScalar(smooth.z);
    uniforms.uScale.value = smooth.z;
    uniforms.uFade.value = smoothFade;

    // Objects turn slowly; the word stays readable. Pointer tilts gently.
    if (!reduceMotion) spinAngle += dt * 0.35;
    const tiltX = pointer.active && !reduceMotion ? pointer.y * 0.25 : 0;
    const tiltY = pointer.active && !reduceMotion ? pointer.x * 0.3 : 0;
    points.rotation.y = (spinAngle % (Math.PI * 2)) * smoothSpin + tiltY;
    points.rotation.x = 0.18 * smoothSpin + tiltX;

    // Pointer position in camera space, at the object's depth.
    const force = pointer.active && !reduceMotion ? 1 : 0;
    uniforms.uPointerForce.value += (force - uniforms.uPointerForce.value) * 0.1;
    const depth = camera.position.z;
    uniforms.uPointer.value.set(
      pointer.x * (view.w / 2) * (depth / camera.position.z),
      pointer.y * (view.h / 2),
      -depth,
    );

    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }

  window.addEventListener("resize", resize);

  // Wait for the display font (the hero word is drawn with it), max 2.5 s.
  const fontReady = document.fonts
    ? Promise.race([
        document.fonts.load('900 100px "Big Shoulders Display"'),
        new Promise((r) => setTimeout(r, 2500)),
      ])
    : Promise.resolve();

  fontReady.then(() => {
    resize();
    smooth.set(layoutFor("word").x, layoutFor("word").y, 1);
    requestAnimationFrame(frame);
  });
}
