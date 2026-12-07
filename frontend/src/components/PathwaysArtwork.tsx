/** A quiet, local illustration for LiveYours' global opportunity and daily-focus panels. */
export default function PathwaysArtwork({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 420 300"
      fill="none"
      className={className}
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id="ly-orbit-bg" x1="52" y1="36" x2="365" y2="278" gradientUnits="userSpaceOnUse">
          <stop stopColor="#A88BFF" />
          <stop offset=".52" stopColor="#637AE8" />
          <stop offset="1" stopColor="#3CB7C4" />
        </linearGradient>
        <linearGradient id="ly-orbit-hill" x1="105" y1="175" x2="340" y2="281" gradientUnits="userSpaceOnUse">
          <stop stopColor="#B3A2FF" />
          <stop offset="1" stopColor="#5A68D5" />
        </linearGradient>
        <linearGradient id="ly-orbit-path" x1="90" y1="184" x2="321" y2="207" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFF" stopOpacity=".15" />
          <stop offset=".52" stopColor="#FFF" />
          <stop offset="1" stopColor="#FFF" stopOpacity=".32" />
        </linearGradient>
        <radialGradient id="ly-orbit-glow" cx="0" cy="0" r="1" gradientTransform="matrix(0 102 -137 0 286 75)" gradientUnits="userSpaceOnUse">
          <stop stopColor="#A6F3F1" stopOpacity=".72" />
          <stop offset="1" stopColor="#A6F3F1" stopOpacity="0" />
        </radialGradient>
        <clipPath id="ly-orbit-clip"><rect width="420" height="300" rx="28" /></clipPath>
      </defs>
      <g clipPath="url(#ly-orbit-clip)">
        <rect width="420" height="300" rx="28" fill="#241C45" />
        <rect width="420" height="300" fill="url(#ly-orbit-bg)" opacity=".44" />
        <ellipse cx="286" cy="75" fill="url(#ly-orbit-glow)" rx="137" ry="102" />
        <circle cx="327" cy="60" r="31" fill="#FFF" fillOpacity=".12" />
        <circle cx="327" cy="60" r="19" fill="#D5FFFA" fillOpacity=".7" />
        <circle cx="92" cy="73" r="2" fill="white" fillOpacity=".8" />
        <circle cx="142" cy="44" r="1.5" fill="white" fillOpacity=".65" />
        <circle cx="224" cy="84" r="1.5" fill="white" fillOpacity=".75" />
        <circle cx="371" cy="126" r="2" fill="white" fillOpacity=".75" />
        <path d="M-22 233C55 188 98 176 148 195c41 16 68 45 121 23 41-17 75-48 173-34v138H-22v-89Z" fill="url(#ly-orbit-hill)" />
        <path d="M-20 253c67-32 110-28 166-7 45 17 77 24 129 2 49-20 76-38 165-24v87H-20v-58Z" fill="#283766" fillOpacity=".8" />
        <path d="M82 198c57-35 91-38 131-21 31 13 48 29 84 24 27-4 44-17 70-34" stroke="url(#ly-orbit-path)" strokeWidth="2" strokeDasharray="4 8" />
        <circle cx="95" cy="190" r="14" fill="#B4A0FF" fillOpacity=".25" />
        <circle cx="95" cy="190" r="7" fill="#F4ECFF" stroke="#8671E9" strokeWidth="3" />
        <circle cx="214" cy="181" r="17" fill="#84EEE2" fillOpacity=".2" />
        <circle cx="214" cy="181" r="8" fill="#C7FFF7" stroke="#4CC6BE" strokeWidth="3" />
        <circle cx="366" cy="165" r="15" fill="#FFF" fillOpacity=".18" />
        <circle cx="366" cy="165" r="7" fill="#FFF" stroke="#8E83EC" strokeWidth="3" />
        <path d="M97 217v21m117-29v24m152-50v27" stroke="white" strokeOpacity=".32" strokeWidth="1.5" strokeDasharray="3 4" />
        <rect x="20" y="22" width="118" height="31" rx="15.5" fill="#211B3F" fillOpacity=".42" stroke="white" strokeOpacity=".18" />
        <circle cx="38" cy="37.5" r="4" fill="#93F1E3" />
        <path d="M50 37.5h72" stroke="white" strokeOpacity=".76" strokeWidth="3" strokeLinecap="round" />
        <path d="M26 266h97m14 0h48" stroke="white" strokeOpacity=".23" strokeWidth="2" strokeLinecap="round" />
      </g>
    </svg>
  );
}
