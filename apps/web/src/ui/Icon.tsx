/** Small outline icon set (16px, stroke = currentColor). */
const PATHS: Record<string, string> = {
  play: "M6 4l10 6-10 6z",
  pause: "M6 4h3v12H6zM11 4h3v12h-3z",
  start: "M5 4v12M15 4l-8 6 8 6z",
  end: "M15 4v12M5 4l8 6-8 6z",
  fullscreen: "M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4",
  folder: "M2.5 5.5h5l1.5 2h8.5v8.5h-15z",
  safe: "M3 3h14v14H3zM6 6h8v8H6z",
};

export function Icon({ name, size = 16 }: { name: keyof typeof PATHS | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.5}
      strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      <path d={PATHS[name] ?? ""} />
    </svg>
  );
}

/** Motion Studio logo mark. */
export function Logo({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#1c1d21" />
      <circle cx="30" cy="34" r="15" fill="#2f6fb8" />
      <ellipse cx="32" cy="32" rx="25" ry="9" fill="none" stroke="#2ec4d6" strokeWidth="4" transform="rotate(-24 32 32)" />
      <circle cx="51" cy="21" r="4" fill="#2ec4d6" />
    </svg>
  );
}
