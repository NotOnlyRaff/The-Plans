export type IconName = keyof typeof iconPaths;

const iconPaths = {
  study: <><path d="m2 9 10-5 10 5-10 5-10-5Z"/><path d="M6 11v5c3 2 9 2 12 0v-5M22 9v6"/></>,
  work: <><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M3 12c5 3 13 3 18 0m-9 1v3"/></>,
  music: <><path d="M9 17V6l11-2v11M9 9l11-2"/><ellipse cx="6" cy="17" rx="3" ry="2.5"/><ellipse cx="17" cy="15" rx="3" ry="2.5"/></>,
  rap: <><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5.5 11v1a6.5 6.5 0 0 0 13 0v-1M12 18.5V22m-3 0h6M9 7h3m-3 3h3"/></>,
  training: <><path d="M2 12h4l3-7 4 14 3-7h6"/><path d="M2 5v2m20 10v2" opacity=".55"/></>,
  mind: <><path d="M2 12c3-4 6.3-6 10-6s7 2 10 6c-3 4-6.3 6-10 6s-7-2-10-6Z"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2.5v1m0 17v1"/></>,
  activity: <path d="M2 12h4l3.5-6 4 12 3.5-6h5"/>,
  previous: <path d="m14.5 5.5-6 6.5 6 6.5"/>,
  next: <path d="m9.5 5.5 6 6.5-6 6.5"/>,
  lock: <><rect x="5.5" y="10" width="13" height="10.5" rx="2"/><path d="M8.5 10V7a3.5 3.5 0 1 1 7 0v3M12 14.5v2"/></>,
  unlock: <><rect x="5.5" y="10" width="13" height="10.5" rx="2"/><path d="M8.5 10V7a3.5 3.5 0 0 1 6.7-1.4M12 14.5v2"/></>,
  book: <><path d="M12 6c-3-2-6-2-9-1v13c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Zm0 0v13"/><path d="M6 8.5c1-.15 2 0 3 .3m6 0c1-.3 2-.45 3-.3"/></>,
  expand: <path d="M14 4h6v6m0-6-6 6M10 20H4v-6m0 6 6-6"/>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  right: <path d="M4 12h15m-6-6 6 6-6 6"/>,
  left: <path d="M20 12H5m6-6-6 6 6 6"/>,
  terminal: <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m7 9 3 3-3 3m6 0h4"/></>,
};

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {iconPaths[name]}
    </svg>
  );
}
