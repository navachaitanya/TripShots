export function Logo() {
  return (
    <span className="inline-flex items-center gap-2.5 font-display text-xl font-bold tracking-tight">
      <svg viewBox="0 0 32 32" className="size-8" aria-hidden="true">
        <rect width="32" height="32" rx="7" fill="#1f5a41" />
        <path d="M5 25c5 0 3-7 8-7" fill="none" stroke="#e3ebdd" strokeWidth="2" strokeLinecap="round" strokeDasharray="2.5 3" />
        <rect x="12" y="6" width="15" height="15" rx="2" fill="#fffdf8" />
        <path d="M14 17l4-5 3 3 2-2 2 4z" fill="#1f5a41" />
        <circle cx="22.500" cy="10" r="1.500" fill="#c98a3a" />
      </svg>
      TripShots
    </span>
  );
}

export function Loader({ label }: { label: string }) {
  return (
    <div role="status" className="flex flex-col items-center gap-4">
      <svg viewBox="0 0 220 110" className="w-56" aria-hidden="true">
        <defs>
          {/* The mask reveals a dashed line as if it were being drawn. */}
          <mask id="route-reveal" maskUnits="userSpaceOnUse" x="0" y="0" width="220" height="110">
            <path className="loader-route" pathLength={100} d="M16 88C56 96 48 44 88 54s26 46 78 20" fill="none" stroke="#fff" strokeWidth="8" />
          </mask>
        </defs>
        <path mask="url(#route-reveal)" d="M16 88C56 96 48 44 88 54s26 46 78 20" fill="none" stroke="#1f5a41" strokeWidth="2.5" strokeDasharray="6 6" />
        <circle className="loader-stop" cx="16" cy="88" r="5" fill="#c98a3a" />
        <circle className="loader-stop" style={{ animationDelay: "0.45s" }} cx="88" cy="54" r="5" fill="#c98a3a" />
        <g className="loader-photo">
          <rect x="146" y="20" width="52" height="56" rx="4" fill="#fffdf8" stroke="#ddd4c2" />
          <rect x="151" y="25" width="42" height="36" rx="2" fill="#e3ebdd" />
          <path d="M151 61l14-20 9 11 6-7 13 16z" fill="#1f5a41" />
          <circle cx="184" cy="33" r="4" fill="#c98a3a" />
        </g>
      </svg>
      <p className="font-display text-3xl font-bold tracking-tight">TripShots</p>
      <p className="text-muted">{label}</p>
    </div>
  );
}
