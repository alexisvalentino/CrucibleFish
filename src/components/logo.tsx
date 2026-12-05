export function Logo() {
  return (
    <span className="flex items-center gap-2 px-1.5">
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3 18 L9 8 L13 13 L21 4" fill="none" stroke="#2962FF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M3 21 H21" stroke="#131722" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="21" cy="4" r="2" fill="#2962FF" />
      </svg>
      <span className="hidden text-[14px] font-semibold tracking-[-0.02em] text-tv-ink sm:inline">CrucibleFish</span>
    </span>
  )
}
