export function Logo({ size = 40 }: { size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="inline-grid shrink-0 place-items-center rounded-[30%] bg-accent font-display font-extrabold tracking-tight text-accent-ink"
      style={{ width: size, height: size, fontSize: size * 0.42 }}
    >
      Bb
    </span>
  );
}

export function Wordmark() {
  return (
    <span className="font-display text-xl font-extrabold tracking-tight">
      Budget<span className="text-accent">Budie</span>
    </span>
  );
}
