interface BrandLogoProps {
  size?: 'sm' | 'md';
}

export function BrandLogo({ size = 'md' }: BrandLogoProps) {
  const iconSize = size === 'sm' ? 'w-7 h-7' : 'w-8 h-8';
  const textSize = size === 'sm' ? 'text-base' : 'text-lg';

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <svg
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${iconSize} shrink-0`}
        aria-hidden="true"
      >
        {/* Japanese Hanko-inspired rounded stamp frame */}
        <rect x="2" y="2" width="32" height="32" rx="8" fill="#DC2626" />
        {/* Minimalist Torii crossbar + study book silhouette */}
        <path
          d="M8.5 11.5C11.5 10.6 24.5 10.6 27.5 11.5"
          stroke="#FFFFFF"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M10.5 15.5H25.5"
          stroke="#FFFFFF"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M13 11.5V26M23 11.5V26"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle cx="18" cy="21" r="2.2" fill="#FFFFFF" />
      </svg>
      <span className={`font-display ${textSize} font-bold tracking-tight text-slate-900 dark:text-slate-100`}>
        NihongoManabi
      </span>
    </span>
  );
}
