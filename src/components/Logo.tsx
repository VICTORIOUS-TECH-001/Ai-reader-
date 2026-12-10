export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex select-none items-center gap-3" aria-label="Fire Counsel AI Reader">
      <img
        src="/brand/fire-counsel-logo.png"
        alt=""
        className="h-10 w-12 shrink-0 rounded-lg border border-counsel-line/70 object-contain"
        style={{ background: "#0B080A" }}
      />
      {!compact && (
        <div className="min-w-0 leading-tight">
          <div className="truncate text-sm font-semibold tracking-tight text-counsel-mist">
            Fire Counsel
          </div>
          <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-counsel-glow">
            AI Reader
          </div>
        </div>
      )}
    </div>
  );
}
