interface BrandMarkProps {
  size?: number;
  framed?: boolean;
}

/**
 * 02 · 刻带 (DriftGuard) — 3 slanted rows of segmented time-blocks flowing into one day.
 */
export function BrandMark({ size = 22, framed = true }: BrandMarkProps) {
  if (framed) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className="dg-kedai-mark"
      >
        <rect x="2" y="2" width="60" height="60" rx="14" fill="#DC623E" />
        <g fill="#1C1B18">
          <polygon points="21.2,14.5 32.7,14.5 29.5,23.7 18.0,23.7" />
          <polygon points="36.7,14.5 53.7,14.5 50.5,23.7 33.5,23.7" />
          <polygon points="17.2,27.4 31.7,27.4 28.5,36.6 14.0,36.6" />
          <polygon points="35.7,27.4 50.2,27.4 47.0,36.6 32.5,36.6" />
          <polygon points="13.7,40.3 26.2,40.3 23.0,49.5 10.5,49.5" />
          <polygon points="30.2,40.3 44.7,40.3 41.5,49.5 27.0,49.5" />
        </g>
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className="dg-kedai-mark"
    >
      <g fill="currentColor">
        <polygon points="21.2,14.5 32.7,14.5 29.5,23.7 18.0,23.7" />
        <polygon points="36.7,14.5 53.7,14.5 50.5,23.7 33.5,23.7" />
        <polygon points="17.2,27.4 31.7,27.4 28.5,36.6 14.0,36.6" />
        <polygon points="35.7,27.4 50.2,27.4 47.0,36.6 32.5,36.6" />
        <polygon points="13.7,40.3 26.2,40.3 23.0,49.5 10.5,49.5" />
        <polygon points="30.2,40.3 44.7,40.3 41.5,49.5 27.0,49.5" />
      </g>
    </svg>
  );
}
