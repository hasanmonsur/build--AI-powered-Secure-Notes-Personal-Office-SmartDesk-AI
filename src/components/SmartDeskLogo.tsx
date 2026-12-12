interface SmartDeskLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  subtitle?: string;
}

export function SmartDeskLogo({
  size = 'md',
  showWordmark = true,
  subtitle,
}: SmartDeskLogoProps) {
  const iconBoxClass =
    size === 'sm' ? 'w-7 h-7 rounded-lg' : size === 'lg' ? 'w-10 h-10 rounded-xl' : 'w-8 h-8 rounded-lg';
  const titleClass =
    size === 'sm' ? 'text-sm' : size === 'lg' ? 'text-lg' : 'text-base';

  return (
    <span className="inline-flex items-center gap-2.5 shrink-0 select-none">
      <span
        className={`${iconBoxClass} overflow-hidden shrink-0 border border-blue-500/30 shadow-xs bg-slate-900 inline-flex items-center justify-center`}
      >
        <svg
          viewBox="0 0 512 512"
          fill="none"
          className="w-full h-full"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="sdLogoBg" x1="0" y1="0" x2="512" y2="512" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#0f172a" />
              <stop offset="55%" stopColor="#1e3a8a" />
              <stop offset="100%" stopColor="#1d4ed8" />
            </linearGradient>
          </defs>
          <rect width="512" height="512" fill="url(#sdLogoBg)" />
          <path
            d="M256 106L374 152V244C374 318.8 323.7 386.6 256 406C188.3 386.6 138 318.8 138 244V152L256 106Z"
            fill="#0f172a"
            fillOpacity="0.35"
            stroke="#60a5fa"
            strokeWidth="22"
            strokeLinejoin="round"
          />
          <rect x="208" y="232" width="96" height="76" rx="16" fill="#60a5fa" />
          <path
            d="M226 232V208C226 191.4 239.4 178 256 178C272.6 178 286 191.4 286 208V232"
            stroke="#60a5fa"
            strokeWidth="18"
            strokeLinecap="round"
          />
          <circle cx="256" cy="264" r="10" fill="#0f172a" />
          <path d="M256 270V288" stroke="#0f172a" strokeWidth="9" strokeLinecap="round" />
          <path
            d="M256 192L262 206L276 212L262 218L256 232L250 218L236 212L250 206L256 192Z"
            fill="#ffffff"
          />
        </svg>
      </span>
      {showWordmark && (
        <span className="flex flex-col leading-none">
          <span
            className={`${titleClass} font-bold tracking-tight text-slate-900 dark:text-white font-[family-name:var(--font-display)] whitespace-nowrap`}
          >
            SmartDesk AI
          </span>
          {subtitle && (
            <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 tracking-wide mt-0.5 whitespace-nowrap">
              {subtitle}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
