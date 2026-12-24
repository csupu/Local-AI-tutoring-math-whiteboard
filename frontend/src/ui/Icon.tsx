/** One set of line icons, drawn on a 24-unit grid. */

const PATHS = {
  select: 'M5 3l14 8-6 2-3 6z',
  pencil: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  pen: 'M12 3l5 9-3 8h-4l-3-8zM12 3v9M10 20h4',
  highlighter: 'M9 14l7-10 4 3-7 10zM9 14l4 3-3 2H6zM4 21h16',
  eraser: 'M8 19l-5-5L13 4l7 7-8 8zM8 9l7 7M7 19h13',
  text: 'M5 6V4h14v2M12 4v16M9 20h6',
  rectangle: 'M4 6h16v12H4z',
  ellipse: 'M12 5c5 0 9 3 9 7s-4 7-9 7-9-3-9-7 4-7 9-7z',
  triangle: 'M12 4l9 16H3z',
  line: 'M5 19L19 5',
  arrow: 'M5 19L19 5M11 5h8v8',
  hand: 'M8 13V6a1.5 1.5 0 013 0v5-7a1.5 1.5 0 013 0v7-5a1.5 1.5 0 013 0v8c0 4-2 7-6 7-3 0-4-1-6-4l-2-4c-1-2 1-3 2-2z',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3',
  redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M5 13l4 4L19 7',
  question: 'M9 9a3 3 0 115 2c-1 1-2 1.500-2 3M12 18v.1',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  up: 'M5 15l7-7 7 7',
  down: 'M5 9l7 7 7-7',
  menu: 'M4 7h16M4 12h16M4 17h16',
  more: 'M5 12h.1M12 12h.1M19 12h.1',
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  board: 'M3 5h18v12H3zM8 21l4-4 4 4M7 12c2-4 3 3 5 0s3-1 5-1',
  folder: 'M3 6h6l2 2h10v11H3z',
  practice: 'M12 3a9 9 0 109 9M12 8a4 4 0 104 4M12 12l9-9M17 3v4h4',
  progress: 'M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6',
  book: 'M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1zM12 6v14',
  plug: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 01-12 0zM12 17v4',
  gear: 'M12 9a3 3 0 100 6 3 3 0 000-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M18.400 5.600l-2.100 2.100M7.700 16.300l-2.100 2.100',
  help: 'M12 3a9 9 0 100 18 9 9 0 000-18zM9.500 9.500a2.500 2.500 0 114 2c-1 .7-1.500 1.200-1.500 2.500M12 17v.1',
  send: 'M4 12l16-8-6 16-3-7z',
  stop: 'M7 7h10v10H7z',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z',
  image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.500 9v.1',
  download: 'M12 4v11M7 11l5 5 5-5M4 20h16',
  copy: 'M8 8h12v12H8zM16 8V4H4v12h4',
  keyboard: 'M3 6h18v12H3zM7 10h.1M11 10h.1M15 10h.1M8 14h8',
  sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500L19 19M19 5l-1.500 1.500M6.500 17.500L5 19',
  moon: 'M20 14A8 8 0 0110 4a8 8 0 1010 10z',
  scan: 'M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4M8 12h8',
  panel: 'M3 5h18v14H3zM14 5v14',
  edit: 'M4 20l1-4L16 5l3 3L8 19z',
} as const;

export type IconName = keyof typeof PATHS;

export default function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === 'more' ? 3 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
