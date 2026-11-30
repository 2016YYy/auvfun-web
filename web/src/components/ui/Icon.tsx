/** 一套对齐的 24px 填充图标（内联，无外部依赖） */
const PATHS = {
  play: 'M8 5v14l11-7z',
  pause: 'M6 5h4v14H6zm8 0h4v14h-4z',
  next: 'M16 6h2v12h-2zM6 18V6l8.5 6z',
  prev: 'M6 6h2v12H6zm12 0v12l-8.5-6z',
  volume: 'M4 9v6h4l5 4V5L8 9H4zm12.5 3a4.5 4.5 0 00-2.5-4v8a4.5 4.5 0 002.5-4z',
  'volume-off':
    'M4 9v6h4l5 4V5L8 9H4zm12.5 3l2.5 2.5-1 1L15.5 13 13 15.5l-1-1L14.5 12 12 9.5l1-1L15.5 11 18 8.5l1 1z',
  search: 'M10 4a6 6 0 104.47 10.03l4.25 4.25 1.41-1.41-4.25-4.25A6 6 0 0010 4zm0 2a4 4 0 110 8 4 4 0 010-8z',
  home: 'M12 3 2 11h3v9h5v-6h4v6h5v-9h3z',
  grid: 'M4 4h7v7H4zm9 0h7v7h-7zM4 13h7v7H4zm9 0h7v7h-7z',
  history: 'M12 4a8 8 0 108 8h-2a6 6 0 11-6-6v2l3-3-3-3zm-1 4v5l4 2 .8-1.5-3.3-1.7V8z',
  bookmark: 'M6 3h12v18l-6-4.5L6 21z',
  'chevron-left': 'M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12z',
  'chevron-right': 'M8.6 16.6 10 18l6-6-6-6-1.4 1.4L13.2 12z',
  'chevron-down': 'M7 10l5 5 5-5z',
  close: 'M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12 19 6.4 17.6 5 12 10.6z',
  fullscreen: 'M5 5h5v2H7v3H5V5zm9 0h5v5h-2V7h-3V5zM5 14h2v3h3v2H5v-5zm12 0h2v5h-5v-2h3v-3z',
  exitfs: 'M9 3h2v5H6V6h3V3zm4 0h2v3h3v2h-5V3zM6 17h5v5H9v-3H6v-2zm9 0h3v2h-3v3h-2v-5h2z',
  pip: 'M4 5h16v14H4V5zm2 2v10h12V7H6zm6 4h5v4h-5v-4z',
  refresh: 'M12 5V2L8 6l4 4V7a5 5 0 11-5 5H5a7 7 0 107-7z',
  danmaku: 'M3 5h18v12h-5l-4 3.5L8 17H3V5zm2 2v8h4l3 2.6L15 15h4V7H5z',
  layers: 'M12 2 2 8l10 6 10-6zM2 12.8l10 6 10-6-1.2-.7-8.8 5.3-8.8-5.3zM2 17l10 6 10-6-1.2-.7-8.8 5.3L3.2 17z',
  check: 'M9.6 16.2 5.4 12l-1.4 1.4 5.6 5.6 12-12-1.4-1.4z',
  trash: 'M6 7h12v13H6V7zm3-4h6l1 2h4v2H4V5h4l1-2z',
  plus: 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z',
  info: 'M11 7h2v2h-2zm0 4h2v6h-2zm1-9a10 10 0 100 20 10 10 0 000-20z',
  back: 'M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z',
  star: 'M12 17.3 6.2 21l1.6-6.6L2.4 9.6l6.8-.5L12 3l2.8 6.1 6.8.5-5.4 4.8 1.6 6.6z',
  list: 'M4 6h16v2H4zm0 5h16v2H4zm0 5h16v2H4z',
  swap: 'M7 7h10l-3-3 1.4-1.4L21 8l-5.6 5.4L14 12l3-3H7V7zm10 10H7l3 3-1.4 1.4L3 16l5.6-5.4L10 12l-3 3h10v2z',
  speed: 'M12 4a8 8 0 100 16 8 8 0 000-16zm1 8V7h-2v6h5v-2h-3z',
  sparkle: 'M12 2l1.9 5.6L19.5 9.5 13.9 11.4 12 17l-1.9-5.6L4.5 9.5l5.6-1.9z',
  wifi: 'M12 18.5 9.5 16l2.5-2.5L14.5 16zM12 4a12 12 0 019 4l-1.5 1.6A10 10 0 0012 6.4 10 10 0 004.5 9.6L3 8a12 12 0 019-4zm0 4.2a7.7 7.7 0 015.6 2.4L16.1 12A5.7 5.7 0 0012 10.5 5.7 5.7 0 007.9 12l-1.5-1.4A7.7 7.7 0 0112 8.2z',
} as const;

export type IconName = keyof typeof PATHS;

interface IconProps {
  name: IconName;
  size?: number;
  className?: string;
  strokeWidth?: number;
}

export function Icon({ name, size = 20, className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path fill="currentColor" d={PATHS[name]} />
    </svg>
  );
}
