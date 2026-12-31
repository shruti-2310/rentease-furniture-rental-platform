import { ImageResponse } from "next/og";
import { OgMark } from "@/components/brand/og-mark";

export const alt = "RentEase: rent furniture and appliances on flexible monthly plans";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The picture shown when a RentEase link is shared (WhatsApp, LinkedIn, X, Slack...). */
export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: "80px 96px", background: "#f8f7f3", color: "#173d32" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
          <OgMark size={132} />
          <div style={{ fontSize: 104, fontWeight: 700, letterSpacing: -3 }}>RentEase</div>
        </div>
        <div style={{ marginTop: 44, fontSize: 52, fontWeight: 600 }}>Rent Smart. Live Better.</div>
        <div style={{ marginTop: 20, fontSize: 32, color: "#3f5a50", maxWidth: 940 }}>
          Furniture and appliances on flexible monthly plans, with doorstep delivery, free maintenance and easy returns.
        </div>
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 18, background: "#173d32" }} />
      </div>
    ),
    size,
  );
}
