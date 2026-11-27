// Each person gets a stable colour based on their id.
const PALETTE = [
  ["var(--accent-soft)", "var(--accent)"],
  ["var(--info-soft)", "var(--info)"],
  ["var(--warn-soft)", "var(--warn)"],
  ["var(--bad-soft)", "var(--bad)"],
] as const;

function paletteFor(id: string) {
  let n = 0;
  for (const ch of id) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[n % PALETTE.length];
}

export function Avatar({ name, id, size = 28, ring = false }: { name: string; id: string; size?: number; ring?: boolean }) {
  const [bg, fg] = paletteFor(id);
  const initial = name.trim()[0]?.toUpperCase() ?? "?";
  return (
    <span
      title={name}
      className={`inline-grid shrink-0 place-items-center rounded-full font-bold ${ring ? "ring-2 ring-bg" : ""}`}
      style={{ width: size, height: size, backgroundColor: bg, color: fg, fontSize: size * 0.42 }}
    >
      {initial}
    </span>
  );
}
