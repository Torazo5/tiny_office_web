/** The mark: three sleeves in a wooden crate. The files in app/ (icon, favicon, link preview) are the same drawing. */
export function CrateLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={className}>
      <rect x="7" y="3" width="18" height="12" rx="1.5" fill="#1f7a78" />
      <rect x="5.5" y="7.5" width="21" height="12" rx="1.5" fill="#e6a52d" />
      <rect x="4" y="12" width="24" height="12" rx="1.5" fill="#c8402b" />
      <path d="M2 17h28v10.5a2.5 2.5 0 0 1-2.5 2.5h-23A2.5 2.5 0 0 1 2 27.5z" fill="#e0a05c" />
      <rect x="10.5" y="21" width="11" height="4.5" rx="2.25" fill="#1f1410" />
    </svg>
  );
}
