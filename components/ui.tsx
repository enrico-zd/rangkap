/** Merah muda = kamu berutang ke dia, kuning = dia berutang ke kamu. */
export function Avatar({ name, tone }: { name: string; tone: "out" | "in" | "me" | "none" }) {
  return (
    <span className={`avatar avatar-${tone}`} aria-hidden="true">
      {name.replace(/[^a-z0-9]/gi, "").charAt(0).toUpperCase() || "?"}
    </span>
  );
}

const PATHS = {
  bell: "M6 16.5V11a6 6 0 0112 0v5.5l1.5 1.5h-15L6 16.5zM10 20.5h4",
  copy: "M9 9h10v11H9zM15 9V4.5H5V16h4",
  plus: "M12 5v14M5 12h14",
  up: "M7 17L17 7M8.5 7H17v8.5",
  down: "M17 7L7 17M15.5 17H7V8.5",
  heart: "M12 19.5l-7-7a4.2 4.2 0 016-6l1 1 1-1a4.2 4.2 0 016 6z",
  back: "M15 5l-7 7 7 7",
  check: "M5 12.5l4.5 4.5L19 7.5",
  close: "M6.5 6.5l11 11M17.5 6.5l-11 11",
  clock: "M12 7v5l3 2M12 3.5a8.5 8.5 0 100 17 8.5 8.5 0 000-17z",
  upload: "M12 16V5M7.5 9L12 4.5 16.5 9M5 15.5v3A1.5 1.5 0 006.5 20h11a1.5 1.5 0 001.5-1.5v-3",
  exit: "M14 4.5H7A1.5 1.5 0 005.5 6v12A1.5 1.5 0 007 19.5h7M11 12h9M16.5 8.5L20 12l-3.5 3.5",
} as const;

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

/** Warna dan label tiap jenis baris tagihan. Dipakai sama di beranda dan halaman orang. */
export type Tone = "mine" | "theirs" | "paid" | "forgiven" | "void";

const TONE_ICON = { mine: "up", theirs: "down", paid: "check", forgiven: "heart", void: "close" } as const;

export function ToneTile({ tone }: { tone: Tone }) {
  return (
    <span className={`tile tone-${tone}`}>
      <Icon name={TONE_ICON[tone]} />
    </span>
  );
}
