import { ImageResponse } from "next/og";
import { SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";

export const alt = `${SITE_NAME}: learn system design by building it`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const BOXES = ["Client", "Load balancer", "App servers", "Cache", "Database"];

/** The default social-sharing card for every page, generated at build time. */
export default function OpengraphImage() {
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
          background: "#0b1220",
          color: "#f4f4f5",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 30, color: "#7dd3fc", fontWeight: 600 }}>{SITE_NAME}</div>
          <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.1, marginTop: 24 }}>Learn system design by building it</div>
          <div style={{ fontSize: 30, color: "#a1a1aa", marginTop: 28, lineHeight: 1.35 }}>{SITE_DESCRIPTION}</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          {BOXES.map((label, i) => (
            <div key={label} style={{ display: "flex", alignItems: "center", gap: 18 }}>
              <div
                style={{
                  display: "flex",
                  padding: "14px 22px",
                  border: "2px solid #52525b",
                  borderRadius: 12,
                  fontSize: 26,
                  background: "#111a2e",
                }}
              >
                {label}
              </div>
              {i < BOXES.length - 1 && <div style={{ fontSize: 30, color: "#71717a" }}>{"→"}</div>}
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
