import { useId } from "react";

/**
 * The Fusion Fitness monogram (chosen with the client, Dec 2026): a serif F
 * and f interlaced like a couture monogram, the f passing in front of the F
 * with a thin gap cut around it.
 *
 * `tile` draws it on the app's ink-and-raspberry glow, like the app icon.
 * Uses the app's Instrument Serif, so it matches every screen.
 */
export default function BrandMark({ size = 48, tile = false, f1 = "#FFFFFF", f2 = "#F48FB1", title }) {
  const uid = useId().replace(/:/g, "");
  const serif = { fontFamily: "'Instrument Serif', Georgia, serif", fontWeight: 400 };
  const small = (
    <text x="110" y="160" textAnchor="middle" style={serif} fontSize="178">
      f
    </text>
  );
  return (
    <svg
      viewBox="0 0 200 200"
      width={size}
      height={size}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : "true"}
      style={{ display: "block", flexShrink: 0 }}
    >
      <defs>
        <radialGradient id={`glow${uid}`} cx="1" cy="0" r="1.3">
          <stop offset="0" stopColor="#C2185B" />
          <stop offset=".34" stopColor="#6E0F3A" />
          <stop offset=".7" stopColor="#1C1015" />
          <stop offset="1" stopColor="#141414" />
        </radialGradient>
        {/* The gap: the F is hidden where the f (drawn thicker) passes over it. */}
        <mask id={`gap${uid}`} maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="200">
          <rect width="200" height="200" fill="#fff" />
          <g fill="#000" stroke="#000" strokeWidth="9">
            {small}
          </g>
        </mask>
      </defs>
      {tile ? <rect width="200" height="200" rx="46" fill={`url(#glow${uid})`} /> : null}
      <text x="78" y="154" textAnchor="middle" style={serif} fontSize="164" fill={f1} mask={`url(#gap${uid})`}>
        F
      </text>
      <g fill={f2}>{small}</g>
    </svg>
  );
}
