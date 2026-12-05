interface BrandMarkProps {
  size?: number;
  className?: string;
}

export function BrandMark({ size = 28, className = "" }: BrandMarkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="15"
        fill="#121218"
        stroke="#2C2C3A"
        strokeWidth="2.2"
      />

      {/* Celestial stars matching the site-wide starfield */}
      <circle cx="14" cy="14" r="1.6" fill="#FFFFFF" opacity="0.88" />
      <circle cx="51" cy="49" r="1.5" fill="#DCE8FF" opacity="0.82" />
      <circle cx="13" cy="48" r="1.2" fill="#DCE8FF" opacity="0.62" />
      <path
        d="M50 10 Q50 14.5 54.5 14.5 Q50 14.5 50 19 Q50 14.5 45.5 14.5 Q50 14.5 50 10 Z"
        fill="#C8F23A"
      />

      {/* Minimalist wireframe globe */}
      <g fill="none" stroke="#FFFFFF" strokeLinecap="round">
        <circle cx="31" cy="33" r="18" strokeWidth="2.8" opacity="0.94" />
        <ellipse cx="31" cy="33" rx="9" ry="18" strokeWidth="2.1" opacity="0.54" />
        <path d="M13.5 33 H48.5" strokeWidth="2.1" opacity="0.54" />
        <path d="M16.5 23.5 Q31 27.5 45.5 23.5" strokeWidth="1.7" opacity="0.4" />
        <path d="M16.5 42.5 Q31 38.5 45.5 42.5" strokeWidth="1.7" opacity="0.4" />
      </g>

      {/* Active trade-corridor arc & verified destination beacon */}
      <path
        d="M21 38 Q31 19 42 26"
        fill="none"
        stroke="#E5432A"
        strokeWidth="3.4"
        strokeLinecap="round"
      />
      <circle cx="21" cy="38" r="2.7" fill="#FFFFFF" />
      <circle cx="42" cy="26" r="3.4" fill="#C8F23A" />
    </svg>
  );
}
