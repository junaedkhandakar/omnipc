import React from "react";

export const OmniLogo: React.FC<{ className?: string }> = ({
  className = "h-8 w-8",
}) => (
  <svg
    viewBox="0 0 512 512"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-label="OmniPC Logo"
  >
    <rect x="24" y="24" width="464" height="464" rx="112" fill="#141519" />
    <rect
      x="28"
      y="28"
      width="456"
      height="456"
      rx="108"
      stroke="#FFFFFF"
      strokeOpacity="0.14"
      strokeWidth="10"
    />
    <path
      d="M 192 142 A 128 128 0 1 0 320 142"
      stroke="#F4F4F5"
      strokeWidth="36"
      strokeLinecap="round"
    />
    <line
      x1="256"
      y1="104"
      x2="256"
      y2="216"
      stroke="#F4F4F5"
      strokeWidth="36"
      strokeLinecap="round"
    />
    <circle cx="256" cy="272" r="25" fill="#38BDF8" />
  </svg>
);
