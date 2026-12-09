// Fire Counsel Reader — wordmark + mark. Uses the same molten-orange-on-dark-AI
// palette as the SVG logo in /public. The provided PNG could not be inspected in
// this environment, so this is an original mark built from the brand colours.
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <svg viewBox="0 0 64 64" width="34" height="34" aria-hidden className="shrink-0">
        <defs>
          <radialGradient id="bgc" cx="50%" cy="35%" r="75%">
            <stop offset="0%" stopColor="#1b2034" />
            <stop offset="100%" stopColor="#05060a" />
          </radialGradient>
          <linearGradient id="fl" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="#ff6a1a" />
            <stop offset="100%" stopColor="#ffd9b0" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="14" fill="url(#bgc)" />
        <path
          fill="url(#fl)"
          d="M32 12c5 8-3 10-3 16 0 0 4-2 5-6 5 4 9 9 9 16a14 14 0 0 1-28 0c0-7 5-11 8-17 3 5 4 7 1 11 4-3 6-9 8-20z"
        />
        <circle cx="32" cy="42" r="3.2" fill="#fff7ee" />
      </svg>
      {!compact && (
        <div className="leading-tight">
          <div className="font-semibold text-counsel-mist tracking-tight">
            Fire Counsel
          </div>
          <div className="text-[10px] uppercase tracking-[0.2em] text-counsel-ember">
            Reader
          </div>
        </div>
      )}
    </div>
  );
}
