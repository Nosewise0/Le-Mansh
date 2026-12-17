export function Arrows({ label, step }: { label: string; step: (way: number) => void }) {
  return (
    <div className="arrows">
      {[-1, 1].map((way) => (
        <button key={way} type="button" aria-label={`${way < 0 ? "Previous" : "Next"} ${label}`} onClick={() => step(way)}>
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d={way < 0 ? "M15 8H2M7 3 2 8l5 5" : "M1 8h13M9 3l5 5-5 5"} />
          </svg>
        </button>
      ))}
    </div>
  );
}
