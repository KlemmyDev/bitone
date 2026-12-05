import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** Home-screen icon: black Block Stack on signal orange, per the brand board. */
export default function AppleIcon() {
  const blocks = [
    [25.5, 25.5],
    [52.5, 12],
    [52.5, 39],
    [52.5, 66],
  ];
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", background: "#F7931A", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <svg viewBox="0 0 100 100" width="114" height="114">
          {blocks.map(([x, y]) => (
            <rect key={`${x}-${y}`} x={x} y={y} width="22" height="22" rx="6" fill="#08080A" />
          ))}
        </svg>
      </div>
    ),
    size,
  );
}
