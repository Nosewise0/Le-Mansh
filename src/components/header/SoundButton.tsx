import { toggleSound, useSound } from "@/lib/sound";

export function SoundButton({ className }: { className: string }) {
  const on = useSound();
  return (
    <button
      className={className}
      type="button"
      aria-label="Sound"
      aria-pressed={on}
      title={on ? "Turn sound off" : "Turn sound on"}
      onClick={toggleSound}
    >
      <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
        <path d="M2.5 7.5v5h3L10 16V4L5.5 7.5z" fill="currentColor" />
        <path
          d={on ? "M12.8 7.2a4 4 0 0 1 0 5.6M15.2 4.8a7.4 7.4 0 0 1 0 10.4" : "M13 7.5l5 5M18 7.5l-5 5"}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    </button>
  );
}
