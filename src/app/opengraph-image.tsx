import { ImageResponse } from "next/og";

export const alt =
  "Fortunately: turn every 'Unfortunately' into a 'Fortunately'. Open-source AI job-fit copilot.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const ACCENT = "#ff8a3d";

/** Social preview: the wink-and-check mark, the name and the tagline on the brand's dark tile colour. */
export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "72px 80px",
        background: "#16161a",
        color: "#fafafa",
        fontFamily: "sans-serif",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
        <svg width="112" height="112" viewBox="0 0 120 120">
          <rect
            x="2"
            y="2"
            width="116"
            height="116"
            rx="27"
            fill="#16161a"
            stroke="#3a3a42"
            strokeWidth="4"
          />
          <circle cx="40" cy="44" r="8" fill={ACCENT} />
          <path
            d="M68 47 q10 -11 20 0"
            stroke={ACCENT}
            strokeWidth="8"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M36 74 l15 14 l33 -30"
            stroke={ACCENT}
            strokeWidth="8"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <div style={{ fontSize: 56, fontWeight: 600, letterSpacing: -1 }}>
          fortunately
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
        <div
          style={{
            fontSize: 64,
            fontWeight: 600,
            lineHeight: 1.1,
            letterSpacing: -1.5,
          }}
        >
          Turn every “Unfortunately” into a “Fortunately”.
        </div>
        <div style={{ fontSize: 30, color: "#a1a1aa", lineHeight: 1.35 }}>
          Open-source AI job-fit copilot: every requirement matched to your CV,
          with the line that proves it.
        </div>
      </div>

      <div style={{ display: "flex", fontSize: 26, color: "#71717a" }}>
        fortunately.vercel.app · MIT
      </div>
    </div>,
    size,
  );
}
