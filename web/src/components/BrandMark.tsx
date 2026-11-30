import { useId } from "react";

interface BrandMarkProps {
  size?: number;
  framed?: boolean;
}

/**
 * Koma — 02 · Layered Frames (叠帧序列): three progressive time-frame layers converging into one day.
 */
export function BrandMark({ size = 22, framed = true }: BrandMarkProps) {
  const gradId = useId().replace(/:/g, "");

  if (framed) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 96 96"
        fill="none"
        aria-hidden="true"
        className="koma-mark"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="96" y2="96" gradientUnits="userSpaceOnUse">
            <stop stopColor="#EEF2FF" />
            <stop offset="1" stopColor="#E0E7FF" />
          </linearGradient>
        </defs>
        <rect width="96" height="96" rx="24" fill={`url(#${gradId})`} />
        <rect x="20" y="24" width="38" height="48" rx="10" fill="#A5B4FC" />
        <rect x="30" y="24" width="38" height="48" rx="10" fill="#6366F1" fillOpacity="0.9" />
        <rect x="40" y="24" width="36" height="48" rx="10" fill="#1E1B4B" />
        <circle cx="58" cy="48" r="5" fill="#7DD3FC" />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 96 96"
      fill="none"
      aria-hidden="true"
      className="koma-mark"
    >
      <rect x="18" y="22" width="38" height="52" rx="10" fill="#A5B4FC" />
      <rect x="29" y="22" width="38" height="52" rx="10" fill="#6366F1" fillOpacity="0.9" />
      <rect x="40" y="22" width="38" height="52" rx="10" fill="#1E1B4B" />
      <circle cx="59" cy="48" r="5.5" fill="#7DD3FC" />
    </svg>
  );
}
