/** Motion Studio logo mark. (UI icons come from lucide-react.) */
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
