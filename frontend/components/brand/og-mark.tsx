/** The logo mark for generated images (favicon PNGs, link previews). Plain SVG so next/og can render it. */
export function OgMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32">
      <rect width="32" height="32" rx="9" fill="#173d32" />
      <path
        d="M8 21v-5a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v5M6.5 21h19M10 21v2.5M22 21v2.5M11 13v-1.5A2.5 2.5 0 0 1 13.5 9h5a2.5 2.5 0 0 1 2.5 2.5V13"
        fill="none"
        stroke="#f8f7f3"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
