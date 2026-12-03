import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const alt = "Attune: plan CHI around your interests and your energy";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The preview card shown when an Attune link is shared in chat or social apps. */
export default async function Image() {
  const icon = `data:image/png;base64,${(await readFile(join(process.cwd(), "public/icon-192.png"))).toString("base64")}`;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: "radial-gradient(circle at 15% 10%, #3b2a6b 0%, #000 55%), #000",
          color: "#fff",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- rendered to a PNG, not a page */}
          <img src={icon} width={72} height={72} alt="" />
          <div style={{ fontSize: 44, fontWeight: 700 }}>Attune</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.05, letterSpacing: -2 }}>CHI, tuned to you.</div>
          <div style={{ fontSize: 34, color: "#c7c7d1", maxWidth: 900, lineHeight: 1.35 }}>
            Plan the conference around your interests and your energy. Private, offline, no login.
          </div>
        </div>
        <div style={{ display: "flex", gap: 14, fontSize: 26, color: "#a1a1aa" }}>
          <span>Energy-aware plans</span>
          <span>·</span>
          <span>Calm mode</span>
          <span>·</span>
          <span>WCAG 2.2 AA</span>
        </div>
      </div>
    ),
    size,
  );
}
