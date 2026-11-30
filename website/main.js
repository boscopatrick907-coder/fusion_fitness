/*
 * Fusion Fitness website.
 *
 * One idea drives the page: a cloud of particles that "fuses" into the
 * object of each discipline as you scroll (dumbbell, kettlebell, belt knot,
 * broken boards, punching bag, gold medal). Each page section names its shape with
 * data-shape="...". The particles also scatter away from the mouse or finger.
 *
 * No build step: open with any static server (see website/README.md).
 */
import * as THREE from "three";
import { MeshSurfaceSampler } from "./vendor/MeshSurfaceSampler.js";

/* ------------------------------------------------------------------------- *
 * 1. Gym details. Real information, from the club's Google profile, its
 *    Facebook and Instagram pages, and press and federation results.
 *    Anything left empty stays hidden on the page; nothing fake is shown.
 * ------------------------------------------------------------------------- */
const SITE = {
  // From the Google profile. Facebook and Instagram list other numbers
  // (689 62 60 04, 697 86 23 13, 677 59 62 07): confirm with the owner which to show.
  phone: "+237 6 94 05 35 57", // shows the "Call us" buttons
  whatsapp: "", // digits only, e.g. "2376XXXXXXXX" -> shows a WhatsApp button
  // `maps` is what the Directions button searches for in Google Maps.
  // Add `hours` and a `landmark` for each gym as soon as the owner confirms them.
  gyms: [
    { name: "Borne 15", area: "Yaoundé", maps: "Borne 15, Yaoundé, Cameroun" },
    { name: "Nsam", area: "Yaoundé", maps: "Nsam, Yaoundé, Cameroun" },
    { name: "Superette", area: "Yaoundé", maps: "Superette, Biyem-Assi, Yaoundé, Cameroun" },
    {
      name: "TKC", area: "Biyem-Assi, Yaoundé", hours: "05:30–22:00 (7/7)",
      landmark: { en: "Near the Express roundabout", fr: "Près du rond-point Express" },
      maps: "Complexe Fusion Fitness Club, Yaoundé",
    },
  ],
  // Drives the live "Open now" badge (Yaoundé time).
  openNow: { where: "Biyem-Assi", open: "05:30", close: "22:00" },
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
    heroLede: "Weight room, fitness, judo, karate and boxing, then hammam, sauna and massage to recover. Four gyms in Yaoundé.",
    heroQuiz: "Find your discipline",
    scrollCue: "Scroll to see each discipline",
    openState: "Open",
    closedState: "Closed",
    openDetail: (w, close) => `${w}, until ${close}`,
    closedDetail: (w, open) => `${w} opens at ${open}`,
    proof1: "Cameroon Judo Cup winners 2020",
    proof2: "4.0 on Google, 144 reviews",
    proof3: "Hammam, sauna and massage",
    v1: "Lift", v2: "Move", v3: "Throw", v4: "Strike", v5: "Box",
    d1: "Weight room",
    d1t: "Free weights and machines for building strength at your own pace, whether it is your first session or your thousandth.",
    d2: "Fitness room",
    d2t: "Treadmills, spinning bikes and group sessions that build stamina session after session.",
    d3: "Judo",
    d3t: "Learn to fall, to grip and to throw on the mat, with the club that won the Cameroon Judo Cup.",
    d4: "Karate",
    d4t: "Kihon, kata and kumite. Precision and control, from your first white belt onwards.",
    d5: "Boxing",
    d5t: "Footwork, pads and the heavy bag. A workout that also teaches you to stay calm under pressure.",
    dCall: "Call to ask about times and prices",
    quizTitle: "What brings you here?",
    quizHint: "Pick your goal and we will point you to the right room.",
    quizCall: "Call to start",
    // [goal, recommendation, why, link label]
    quiz: {
      fit: ["Get fit and strong", "Weight room and fitness", "Free weights, machines, treadmills and spinning bikes. Ask a coach for a programme built around you.", "See the weight room"],
      fight: ["Learn to fight", "Boxing or karate", "Boxing to let off steam and build stamina, karate for precision and control. Try both.", "See boxing"],
      child: ["Something for my child", "Children’s judo", "Respect, balance and confidence, in a club whose young judokas win gold.", "See children’s judo"],
      relax: ["Relax and recover", "Hammam, sauna and massage", "Heat, steam and skilled hands. Your muscles will thank you.", "See recovery"],
    },
    champTitle: "Champions train here",
    champLede: "Fusion Judo Club ended a ten-year wait by beating ten-time champions Panthers in a golden-score final.",
    c1: "Cameroon Judo Cup winners", c1t: "Mixed teams, Mfandena gymnasium, Yaoundé",
    c2: "Third at the Cameroon Judo Cup", c2t: "Plus 1 gold and 2 silver at the national championships",
    c3: "4 gold medals at the Kimono d’Or", c3t: "Second club overall at the youth tournament",
    champSource: "Results reported by Cameroon Tribune and the Cameroon Judo Federation.",
    kidsTitle: "Kids on the mat",
    kidsText: "Judo teaches children to fall without fear, to respect their partner and to keep their temper. The same club’s young judokas brought home gold in 2025.",
    kidsTag1: "Children’s judo classes",
    kidsTag2: "Ask about school-holiday programmes",
    afterTitle: "Recover like an athlete",
    hammamTitle: "Hammam and sauna",
    hammamText: "Heat and steam to loosen tired muscles after a hard session.",
    massageTitle: "Massage",
    massageText: "Book a massage and let someone else do the work.",
    cafeTitle: "Juice bar",
    cafeText: "Fresh fruit, juices and supplements to refuel before you head home.",
    salonTitle: "Beauty salon",
    salonText: "Get your hair done on site before you head out.",
    healthTitle: "Health check",
    healthText: "Check your health before you start training, so your programme fits you.",
    laundryTitle: "Laundry",
    laundryText: "Leave your kit with us and pick it up clean.",
    voiceTranslation: "“A real pro of a coach who follows you with a personal programme. In 3 months I already saw real changes!”",
    voiceCite: "A member, review on Ayila’a, February 2025",
    rating: "4.0 on Google, from 144 reviews",
    joinTitle: "Your first visit",
    s1: "Come to reception", s1t: "At any of our four gyms in Yaoundé.",
    s2: "Tell us your goal", s2t: "We help you choose the discipline and the plan.",
    s3: "Pay your way", s3t: "Cash, MTN Mobile Money or Orange Money.",
    s4: "Train the same day", s4t: "Bring sportswear, a towel and water.",
    joinText: "Ask at reception for current prices.",
    visitTitle: "Four gyms in Yaoundé",
    directions: "Directions",
    callHours: "Call to confirm hours",
    bestTime: "Want a quiet session? Mornings are calm. Evenings from 18:00 to 20:00 are usually the busiest.",
    call: "Call us",
    quickActions: "Quick actions",
    whatsapp: "Message on WhatsApp",
    footer: "Weight room, fitness, judo, karate and boxing.",
  },
  fr: {
    skip: "Aller au contenu",
    navVisit: "Trouver une salle",
    heroTitle: "Cinq façons de s’entraîner. Une seule maison.",
    heroLede: "Musculation, fitness, judo, karaté et boxe, puis hammam, sauna et massage pour récupérer. Quatre salles à Yaoundé.",
    heroQuiz: "Trouver ma discipline",
    scrollCue: "Faites défiler pour découvrir chaque discipline",
    openState: "Ouvert",
    closedState: "Fermé",
    openDetail: (w, close) => `${w}, jusqu’à ${close}`,
    closedDetail: (w, open) => `${w} ouvre à ${open}`,
    proof1: "Vainqueurs de la Coupe du Cameroun de judo 2020",
    proof2: "4,0 sur Google, 144 avis",
    proof3: "Hammam, sauna et massage",
    v1: "Soulève", v2: "Bouge", v3: "Projette", v4: "Frappe", v5: "Boxe",
    d1: "Musculation",
    d1t: "Poids libres et machines pour gagner en force à votre rythme, que ce soit votre première séance ou la millième.",
    d2: "Salle de fitness",
    d2t: "Tapis de course, vélos de spinning et séances collectives pour gagner en endurance, séance après séance.",
    d3: "Judo",
    d3t: "Apprenez à chuter, à saisir et à projeter sur le tapis, avec le club vainqueur de la Coupe du Cameroun.",
    d4: "Karaté",
    d4t: "Kihon, kata et kumite. Précision et contrôle, dès votre première ceinture blanche.",
    d5: "Boxe",
    d5t: "Jeu de jambes, pattes d’ours et sac de frappe. Un entraînement qui apprend aussi à rester calme sous pression.",
    dCall: "Appelez pour les horaires et les tarifs",
    quizTitle: "Qu’est-ce qui vous amène ?",
    quizHint: "Choisissez votre objectif, on vous indique la bonne salle.",
    quizCall: "Appeler pour commencer",
    quiz: {
      fit: ["Me remettre en forme", "Musculation et fitness", "Poids libres, machines, tapis et vélos de spinning. Demandez à un coach un programme fait pour vous.", "Voir la musculation"],
      fight: ["Apprendre à me battre", "Boxe ou karaté", "La boxe pour évacuer le stress et gagner en endurance, le karaté pour la précision et le contrôle. Essayez les deux.", "Voir la boxe"],
      child: ["Une activité pour mon enfant", "Judo pour enfants", "Respect, équilibre et confiance, dans un club dont les jeunes judokas gagnent l’or.", "Voir le judo enfants"],
      relax: ["Me détendre et récupérer", "Hammam, sauna et massage", "Chaleur, vapeur et mains expertes. Vos muscles vous remercieront.", "Voir la récupération"],
    },
    champTitle: "Ici s’entraînent des champions",
    champLede: "Le Fusion Judo Club a mis fin à dix ans d’attente en battant Panthers, dix fois champion, au golden score.",
    c1: "Vainqueurs de la Coupe du Cameroun", c1t: "Par équipes mixtes, gymnase de Mfandena, Yaoundé",
    c2: "Troisièmes à la Coupe du Cameroun", c2t: "Et 1 or et 2 argent au championnat national",
    c3: "4 médailles d’or au Kimono d’Or", c3t: "Deuxième club au classement du tournoi jeunes",
    champSource: "Résultats publiés par Cameroon Tribune et la Fédération camerounaise de judo.",
    kidsTitle: "Les enfants sur le tapis",
    kidsText: "Le judo apprend aux enfants à chuter sans peur, à respecter leur partenaire et à garder leur calme. Les jeunes judokas du club ont ramené de l’or en 2025.",
    kidsTag1: "Cours de judo pour enfants",
    kidsTag2: "Renseignez-vous sur les programmes de vacances",
    afterTitle: "Récupérez comme un athlète",
    hammamTitle: "Hammam et sauna",
    hammamText: "Chaleur et vapeur pour détendre les muscles après une séance intense.",
    massageTitle: "Massage",
    massageText: "Réservez un massage et laissez quelqu’un d’autre travailler.",
    cafeTitle: "Bar à jus",
    cafeText: "Fruits frais, jus et compléments pour recharger les batteries avant de rentrer.",
    salonTitle: "Salon de beauté",
    salonText: "Coiffure sur place avant de repartir.",
    healthTitle: "Bilan de santé",
    healthText: "Faites un point santé avant de commencer, pour un programme adapté.",
    laundryTitle: "Blanchisserie",
    laundryText: "Laissez-nous votre tenue et récupérez-la propre.",
    voiceTranslation: "",
    voiceCite: "Un membre, avis sur Ayila’a, février 2025",
    rating: "4,0 sur Google, 144 avis",
    joinTitle: "Votre première visite",
    s1: "Passez à l’accueil", s1t: "Dans l’une de nos quatre salles à Yaoundé.",
    s2: "Dites-nous votre objectif", s2t: "On vous aide à choisir la discipline et la formule.",
    s3: "Payez comme vous voulez", s3t: "Espèces, MTN Mobile Money ou Orange Money.",
    s4: "Entraînez-vous le jour même", s4t: "Apportez une tenue de sport, une serviette et de l’eau.",
    joinText: "Demandez les tarifs actuels à l’accueil.",
    visitTitle: "Quatre salles à Yaoundé",
    directions: "Itinéraire",
    callHours: "Appelez pour les horaires",
    bestTime: "Envie de calme ? Le matin est tranquille. Le soir, de 18h à 20h, c’est en général l’heure de pointe.",
    call: "Appelez-nous",
    quickActions: "Actions rapides",
    whatsapp: "Écrire sur WhatsApp",
    footer: "Musculation, fitness, judo, karaté et boxe.",
  },
};

// Where each quiz answer points, and the object the particles become when it is picked.
const QUIZ_TARGET = { fit: "d-weight", fight: "d-boxing", child: "kids", relax: "recover" };
const QUIZ_SHAPE = { fit: "dumbbell", fight: "bag", child: "knot", relax: "cup" };

const languageHooks = []; // parts of the page that rebuild themselves when the language changes
let currentLang = "en";

function setLanguage(lang) {
  const t = TEXT[lang] || TEXT.en;
  currentLang = TEXT[lang] ? lang : "en";
  document.documentElement.lang = currentLang;
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const value = t[el.dataset.i18n];
    if (typeof value === "string" && value) el.textContent = value;
  });
  document.querySelectorAll("[data-i18n-aria]").forEach((el) => {
    const value = t[el.dataset.i18nAria];
    if (value) el.setAttribute("aria-label", value);
  });
  document.querySelectorAll("[data-lang]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.lang === currentLang));
  });
  // The quote's English translation is only useful in English.
  document.querySelector(".voice-translation").hidden = !t.voiceTranslation;
  languageHooks.forEach((hook) => hook(t));
  try { localStorage.setItem("lang", currentLang); } catch { /* private mode: fine */ }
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

const tel = SITE.phone ? "tel:" + SITE.phone.replace(/\s/g, "") : "";

/* Gym cards: name, area, landmark, hours (or a call link when hours are not
   confirmed yet) and a Directions button. Rebuilt when the language changes. */
languageHooks.push(function renderGyms(t) {
  const list = document.getElementById("gyms");
  list.replaceChildren();
  SITE.gyms.forEach((gym) => {
    const li = document.createElement("li");
    const name = document.createElement("strong");
    name.textContent = gym.name;
    const area = document.createElement("span");
    area.textContent = gym.area;
    li.append(name, area);
    const landmark = gym.landmark && (gym.landmark[currentLang] || gym.landmark.en);
    if (landmark) {
      const el = document.createElement("span");
      el.textContent = landmark;
      li.append(el);
    }
    if (gym.hours) {
      const hours = document.createElement("span");
      hours.className = "hours";
      hours.textContent = gym.hours;
      li.append(hours);
    } else if (tel) {
      const ask = document.createElement("a");
      ask.className = "hours";
      ask.href = tel;
      ask.textContent = t.callHours;
      li.append(ask);
    }
    if (gym.maps) {
      const dir = document.createElement("a");
      dir.className = "pill pill-small";
      dir.href = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(gym.maps);
      dir.target = "_blank";
      dir.rel = "noopener";
      dir.textContent = t.directions;
      li.append(dir);
    }
    list.append(li);
  });
});

/* Contact buttons, visible phone numbers and social links, from SITE above */
(function renderContact() {
  if (SITE.phone) {
    for (const id of ["call", "call-bar", "call-hero", "call-quiz"]) {
      const el = document.getElementById(id);
      el.href = tel;
      el.hidden = false;
    }
    // Call links inside the discipline cards.
    document.querySelectorAll(".tel-link").forEach((el) => {
      el.href = tel;
      el.hidden = false;
    });
    // The number itself, readable and copyable (not only inside tel: links).
    document.querySelectorAll(".phone-link").forEach((el) => {
      el.href = tel;
      el.textContent = SITE.phone;
      el.hidden = false;
    });
  }
  const wa = document.getElementById("whatsapp");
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
})();

/* Live opening status, in Yaoundé time whatever the visitor's phone says. */
(function openStatus() {
  const badge = document.getElementById("status");
  const state = document.getElementById("status-state");
  const text = document.getElementById("status-detail");
  if (!SITE.openNow) return;
  const toMinutes = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
  const pretty = (hhmm) => (currentLang === "fr" ? hhmm.replace(":", "h").replace(/^0/, "").replace(/h00$/, "h") : hhmm.replace(/^0/, ""));
  function update() {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Douala", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
    const now = Number(parts.find((p) => p.type === "hour").value) * 60 + Number(parts.find((p) => p.type === "minute").value);
    const { where, open, close } = SITE.openNow;
    const isOpen = now >= toMinutes(open) && now < toMinutes(close);
    const t = TEXT[currentLang];
    state.textContent = isOpen ? t.openState : t.closedState;
    text.textContent = isOpen ? t.openDetail(where, pretty(close)) : t.closedDetail(where, pretty(open));
    badge.classList.toggle("is-closed", !isOpen);
    badge.hidden = false;
  }
  languageHooks.push(update);
  setInterval(update, 60 * 1000);
})();

/* Quiz: one tap on a goal shows the matching discipline. */
(function quiz() {
  const options = document.getElementById("quiz-options");
  const result = document.getElementById("quiz-result");
  let chosen = null;

  function showResult(t) {
    if (!chosen) return;
    const [, pick, why, see] = t.quiz[chosen];
    document.getElementById("quiz-pick").textContent = pick;
    document.getElementById("quiz-why").textContent = why;
    const link = document.getElementById("quiz-see");
    link.href = "#" + QUIZ_TARGET[chosen];
    link.textContent = see;
    result.hidden = false;
  }

  languageHooks.push((t) => {
    options.replaceChildren();
    Object.entries(t.quiz).forEach(([key, [label]]) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip";
      btn.textContent = label;
      btn.setAttribute("aria-pressed", String(key === chosen));
      btn.addEventListener("click", () => {
        chosen = key;
        options.querySelectorAll(".chip").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
        showResult(TEXT[currentLang]);
        // The particles re-form into the object of the answer.
        document.getElementById("quiz").dataset.shape = QUIZ_SHAPE[key];
        window.dispatchEvent(new Event("fusion:shapes"));
      });
      options.append(btn);
    });
    showResult(t);
  });
})();

// Last hook: the hero text changed length, so the 3D word re-fits its space.
languageHooks.push(() => window.dispatchEvent(new Event("fusion:relayout")));

setLanguage(initialLanguage());

/* Night arena: the hero is a dark "night gym". The night sky is a fixed layer
   (so the particles can glow on top of it) that is sized and moved exactly like
   the hero, so it scrolls away with it and leaves a clean edge, never a fade.
   nightLevel (1 = night, 0 = day) recolours the particles as the hero leaves. */
let nightLevel = 1;
(function nightSky() {
  const nav = document.querySelector(".nav");
  const hero = document.querySelector(".hero");
  const root = document.documentElement.style;
  function update() {
    const vh = window.innerHeight;
    const heroH = hero.offsetHeight;
    const y = window.scrollY;
    root.setProperty("--hero-h", heroH + "px");
    root.setProperty("--scroll", Math.min(y, heroH + 20) + "px");
    // Particles switch to day colours while the hero's bottom edge crosses mid-screen.
    const t = Math.min(1, Math.max(0, (heroH - y - vh * 0.35) / (vh * 0.3)));
    nightLevel = t * t * (3 - 2 * t);
    nav.classList.toggle("on-night", y < heroH - 64);
  }
  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", update);
  update();
})();

/* The hero text appears right after the opening "strike". If the 3D cannot run
   (or motion is reduced), show it at once; never leave it hidden. */
const showHero = () => document.documentElement.classList.add("is-struck");
setTimeout(showHero, 2800);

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
  showHero();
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
    medal() {
      // Gold medal for the champions: a disc with a raised rim, hanging from a V-shaped ribbon.
      return samplePart([
        part(Cyl(0.58, 0.58, 0.1, 64), { y: -0.35, rx: HALF_PI }),
        part(new THREE.TorusGeometry(0.5, 0.035, 8, 64), { y: -0.35, z: 0.06 }),
        part(new THREE.TorusGeometry(0.26, 0.03, 8, 48), { y: -0.35, z: 0.06 }),
        part(new THREE.BoxGeometry(0.3, 1.05, 0.02), { x: -0.27, y: 0.62, rz: -0.32 }),
        part(new THREE.BoxGeometry(0.3, 1.05, 0.02), { x: 0.27, y: 0.62, rz: 0.32 }),
        part(new THREE.TorusGeometry(0.12, 0.025, 8, 24), { y: 0.26 }),
      ], COUNT);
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
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    const filled = [];
    let minX = Infinity, maxX = 0, minY = Infinity, maxY = 0; // the ink's real box
    for (let y = 0; y < c.height; y += 2) {
      for (let x = 0; x < c.width; x += 2) {
        if (data[(y * c.width + x) * 4 + 3] > 128) {
          filled.push(x, y);
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
      }
    }
    wordAspect = (maxX - minX) / Math.max(1, maxY - minY);
    // Where each letter of FUSION ends on the canvas, so every particle knows its letter
    // (the opening lands the letters one by one).
    const left = c.width / 2 - ctx.measureText("FUSION").width / 2;
    const ends = [1, 2, 3, 4, 5, 6].map((n) => left + ctx.measureText("FUSION".slice(0, n)).width);
    const k = wordBox.width / (maxX - minX); // fit the measured slot exactly
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    const out = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT; i++) {
      const j = Math.floor(Math.random() * (filled.length / 2)) * 2;
      const letter = ends.findIndex((end) => filled[j] < end);
      wordLetters[i] = letter < 0 ? 5 : letter;
      out.set([
        (filled[j] + Math.random() * 2 - cx) * k,
        -(filled[j + 1] + Math.random() * 2 - cy) * k,
        (Math.random() - 0.5) * 0.18,
      ], i * 3);
    }
    return out;
  }

  /* ---- Where the hero word goes ----
     Measured from the real page, not guessed: the free space above the hero
     text, or beside it, whichever lets FUSION be biggest. French text is longer
     than English, phones differ in size; this keeps the word visible for all. */
  let wordAspect = 3.4; // width / height of the inked letters (updated by wordShape)
  const wordLetters = new Float32Array(COUNT); // 0..5: which letter of FUSION each particle belongs to
  let wordBox = { x: 0, y: 0, width: 4 }; // world units
  const heroCopy = document.querySelector(".hero-copy");
  const navBar = document.querySelector(".nav");

  function measureWord() {
    const vw = window.innerWidth, vh = window.innerHeight;
    const gutter = Math.max(16, vw * 0.05);
    const r = heroCopy.getBoundingClientRect();
    const copyTop = r.top + window.scrollY; // as at the top of the page
    const top = navBar.offsetHeight + 12;
    // Fit the word into a free rectangle (px), keeping a little air around it.
    const fit = (l, t, rr, b) => {
      const w = rr - l, h = b - t;
      if (w < 120 || h < 50) return null;
      const width = Math.min(w * 0.92, h * 0.8 * wordAspect, 1100);
      return { width, cx: (l + rr) / 2, cy: (t + b) / 2 };
    };
    const options = [
      fit(gutter, top, vw - gutter, Math.min(copyTop - 20, vh - 20)), // above the text
      fit(r.right + 32, top, vw - gutter, vh - 32),                   // beside the text
    ].filter(Boolean).sort((a, b) => b.width - a.width);
    const best = options[0] || { width: vw * 0.6, cx: vw / 2, cy: vh * 0.3 };
    wordBox = {
      x: (best.cx / vw - 0.5) * view.w,
      y: (0.5 - best.cy / vh) * view.h,
      width: (best.width / vw) * view.w,
    };
  }

  /* ---- Where and how big each shape appears, per screen size ---- */
  // `faint`: the section asked (data-backdrop) for its shape to stay in the background on phones.
  function layoutFor(name, faint = false) {
    const small = isSmall();
    if (name === "word") return { x: wordBox.x, y: wordBox.y, s: 1, spin: 0, swing: 0, fade: 1 };
    const short = isShort();
    const s = small ? Math.min(view.w * 0.42, view.h * 0.22) : short ? view.h * 0.24 : view.h * 0.27;
    // Shapes behind text-heavy sections: on phones they become a faint backdrop.
    const backdrop = name === "ring" || name === "cup" || (faint && small);
    return {
      x: small ? 0 : short ? view.w * 0.3 : view.w * 0.2,
      y: small ? (backdrop ? 0 : view.h * 0.2) : 0,
      s: name === "ring" ? s * 1.15 : s,
      spin: 1,
      // Flat objects (the medal) swing gently instead of turning edge-on.
      swing: name === "medal" ? 1 : 0,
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
  const aLetter = new THREE.BufferAttribute(new Float32Array(COUNT), 1);
  geometry.setAttribute("aLetter", aLetter);

  // Opening timing (seconds): a short beat, then one letter every LETTER_GAP.
  // Each letter travels for FLIGHT seconds; letters overlap, so the whole word
  // lands in about a second.
  const HOLD = 0.1, LETTER_GAP = 0.09, FLIGHT = 0.55;
  const LAST_HIT = 5 * LETTER_GAP + FLIGHT; // when N lands
  const INTRO_END = LAST_HIT + 0.3;         // after the last dust settles

  const uniforms = {
    uMix: { value: 0 },
    uTurb: { value: reduceMotion ? 0 : 1 },
    uBurst: { value: 1 },  // how far particles fly mid-morph
    uIntroOn: { value: 0 },   // 1 while the opening plays
    uIntroTime: { value: -1 }, // seconds since the first letter set off
    uNight: { value: 1 },  // 1 over the night hero (glowing colours), 0 on the pink page (ink)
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
    // Night palette: light colours that glow against the dark hero.
    uGlowPink: { value: new THREE.Color("#FF3D8A") },
    uGlowGold: { value: new THREE.Color("#FFC453") },
    uGlowWhite: { value: new THREE.Color("#FFE1EC") },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec3 aFrom;
      attribute vec3 aTo;
      attribute vec4 aRand;
      attribute float aLetter;
      uniform float uIntroOn, uIntroTime;
      uniform float uMix, uTurb, uBurst, uNight, uTime, uSize, uPixelRatio, uPointerForce, uScale;
      uniform vec3 uPointer;
      uniform vec3 uPlum, uRaspberry, uGold, uGlowPink, uGlowGold, uGlowWhite;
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
        float burst = sin(m * 3.14159) * uTurb * uBurst;
        p += dir * burst * (0.6 + aRand.w * 0.9) / max(uScale, 0.0001);
        float a = burst * (aRand.w - 0.5) * 2.4;
        p.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xz;

        // A gentle breathing so the shape feels alive.
        p += dir * 0.012 * sin(uTime * 1.4 + aRand.w * 6.2831) * uTurb;

        // Opening: F, U, S, I, O, N fly in from in front of the camera one after
        // another and land like punches, each with a small puff of dust.
        float introAlpha = 1.0;
        if (uIntroOn > 0.5) {
          float t = (uIntroTime - aLetter * ${LETTER_GAP.toFixed(3)}) / ${FLIGHT.toFixed(3)};
          float k = clamp(t, 0.0, 1.0);
          vec3 start = aFrom * 1.5 + vec3(0.0, 0.0, 3.2) + dir * 0.6;
          float e = 1.0 - pow(1.0 - k, 3.0);                      // glides in, settles softly
          p = mix(start, aFrom, e);
          p += dir * 0.04 * exp(-max(t - 1.0, 0.0) * 6.0) * step(1.0, t); // soft dust on landing
          introAlpha = smoothstep(0.0, 0.3, t);
        }

        vec4 mv = modelViewMatrix * vec4(p, 1.0);

        // Scatter away from the pointer (in screen-aligned camera space).
        vec2 d = mv.xy - uPointer.xy;
        float falloff = exp(-dot(d, d) * 5.0);
        mv.xy += normalize(d + 0.0001) * falloff * 0.45 * uPointerForce;

        gl_Position = projectionMatrix * mv;
        gl_PointSize = uSize * uPixelRatio * (0.55 + aRand.z * 0.9) * (1.0 + 0.3 * uNight) / -mv.z;

        // Day: mostly plum ink, with raspberry and a few gold sparks.
        vec3 day = aRand.x < 0.72 ? uPlum : (aRand.x < 0.93 ? uRaspberry : uGold);
        // Night: glowing pink, pale rose and gold, like spotlights in a dark arena.
        vec3 night = aRand.x < 0.45 ? uGlowPink : (aRand.x < 0.75 ? uGlowWhite : uGlowGold);
        vColor = mix(day, night, uNight);
        // Particles further back are paler: a cheap depth cue.
        vAlpha = mix(0.3, 0.95, smoothstep(-8.0, -4.6, mv.z)) * introAlpha;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uFade, uNight;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        // Crisp dots by day, soft glowing dots by night.
        float edge = mix(smoothstep(0.5, 0.25, d), smoothstep(0.5, 0.0, d), uNight);
        gl_FragColor = vec4(vColor, edge * vAlpha * uFade);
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
      return { name: el.dataset.shape, faint: el.hasAttribute("data-backdrop"), center: r.top + window.scrollY + r.height / 2 };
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
    relayoutWord();
    measure();
  }

  // The word depends on the screen and on the hero text (language, fonts).
  function relayoutWord() {
    measureWord();
    delete cache.word;
    currentPair = null; // force the attributes to refresh
  }

  let currentPair = null;
  function usePair(fromName, toName) {
    const key = fromName + ">" + toName;
    if (key === currentPair) return;
    currentPair = key;
    aFrom.array.set(getShape(fromName));
    if (fromName === "word") {
      aLetter.array.set(wordLetters);
      aLetter.needsUpdate = true;
    }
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
  let introTime = 0;
  let introDone = reduceMotion;
  if (introDone) showHero();
  const smooth = new THREE.Vector3(); // x, y, scale of the object (eased)
  let smoothSpin = 0, smoothSwing = 0, smoothFade = 1, spinAngle = 0;
  const clock = new THREE.Clock();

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
    let shake = 0;
    if (!introDone) {
      if (i > 0 || mix > 0) {
        introDone = true; // visitor scrolled straight away: skip the intro
        showHero();
      } else {
        introTime += dt;
        const tt = introTime - HOLD;
        uniforms.uIntroTime.value = tt;
        // A small shake on each impact, fading fast.
        for (let L = 0; L < 6; L++) {
          const since = tt - (L * LETTER_GAP + FLIGHT);
          if (since >= 0 && since < 0.4) shake = Math.max(shake, Math.exp(-since * 8));
        }
        if (tt >= LAST_HIT) showHero(); // the headline arrives with the last letter
        if (tt >= INTRO_END) introDone = true;
      }
    }
    uniforms.uIntroOn.value = introDone ? 0 : 1;
    camera.position.x = (Math.random() - 0.5) * 0.018 * shake; // a gentle bump, not a jolt
    camera.position.y = (Math.random() - 0.5) * 0.018 * shake;
    uniforms.uNight.value = nightLevel;
    usePair(fromName, toName);
    uniforms.uMix.value = mix;

    // Blend position, size, spin and opacity between the two layouts.
    const la = layoutFor(fromName, a.faint), lb = layoutFor(toName, b.faint);
    const k = mix * mix * (3 - 2 * mix);
    const target = new THREE.Vector3(
      THREE.MathUtils.lerp(la.x, lb.x, k),
      THREE.MathUtils.lerp(la.y, lb.y, k),
      THREE.MathUtils.lerp(la.s, lb.s, k),
    );
    smooth.lerp(target, reduceMotion ? 1 : 0.12);
    smoothSpin += (THREE.MathUtils.lerp(la.spin, lb.spin, k) - smoothSpin) * 0.08;
    smoothFade += (THREE.MathUtils.lerp(la.fade, lb.fade, k) - smoothFade) * 0.08;
    smoothSwing += (THREE.MathUtils.lerp(la.swing, lb.swing, k) - smoothSwing) * 0.08;

    points.position.set(smooth.x, smooth.y, 0);
    points.scale.setScalar(smooth.z);
    uniforms.uScale.value = smooth.z;
    // Phones: the hero word fades as soon as the visitor starts scrolling, so it
    // never sits on top of the opening text; it comes back as it re-forms below.
    let heroFade = 1;
    if (isSmall() && fromName === "word") {
      const start = THREE.MathUtils.clamp((smoothScroll - window.innerHeight * 0.04) / (window.innerHeight * 0.22), 0, 1);
      heroFade = 1 - 0.85 * start * (1 - mix);
    }
    uniforms.uFade.value = smoothFade * heroFade;

    // Objects turn slowly; the word stays readable. Pointer tilts gently.
    if (!reduceMotion) spinAngle += dt * 0.35;
    const tiltX = pointer.active && !reduceMotion ? pointer.y * 0.25 : 0;
    const tiltY = pointer.active && !reduceMotion ? pointer.x * 0.3 : 0;
    const turn = THREE.MathUtils.lerp(spinAngle % (Math.PI * 2), Math.sin(spinAngle * 1.6) * 0.55, smoothSwing);
    points.rotation.y = turn * smoothSpin + tiltY;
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
  window.addEventListener("fusion:shapes", () => { measure(); currentPair = null; });
  // During the opening the word must not slide: snap it to its new place instead.
  const snapWord = () => { const l = layoutFor("word"); smooth.set(l.x, l.y, 1); };
  const onRelayout = () => { relayoutWord(); measure(); if (!introDone) snapWord(); };
  window.addEventListener("fusion:relayout", onRelayout);
  if (document.fonts) document.fonts.ready.then(onRelayout);

  // Wait for the display font (the hero word is drawn with it), max 2.5 s.
  const fontReady = document.fonts
    ? Promise.race([
        // all fonts: the hero text's size (and so the word's space) depends on them
        document.fonts.load('900 100px "Big Shoulders Display"').then(() => document.fonts.ready),
        new Promise((r) => setTimeout(r, 2500)),
      ])
    : Promise.resolve();

  fontReady.then(() => {
    getShape("word"); // learn the letters' real proportions first
    resize();
    smooth.set(layoutFor("word").x, layoutFor("word").y, 1);
    requestAnimationFrame(frame);
  });
}
