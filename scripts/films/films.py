"""Cuts the seven films to the same length and puts small copies of all of them in one sheet video.

    python scripts/films/films.py <ffmpeg>

Originals go in originals/films.
"""
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "originals/films"
OUT = ROOT / "public/films"

# keep all of these in sync with src/content/films.ts
FPS = 24
FRAMES = 168
COLUMNS = 2
CELL = (640, 360)
# frames that fade the end into the start
BLEND = 8

# in dial order: file, seconds to skip
FILMS = [
    ("inside-bmw", 4.5),
    ("parked-bmw", 1),
    ("tunnel", 5.2),
    ("wheel", 0.5),
    ("redline", 0),
    ("revs", 0.3),
    ("night", 4),
]
NAMES = ["cabin", "parked", "tunnel", "wheel", "open-road", "revs", "rush"]

H264 = "-an -c:v libx264 -preset veryslow -profile:v high -pix_fmt yuv420p -g 24 -movflags +faststart -map_metadata -1".split()


def ffmpeg(*args):
    subprocess.run([sys.argv[1], "-y", "-loglevel", "error", *map(str, args)], check=True)


def loop(size):
    """Every frame counts as 1/24 s, so all films have exactly as many. The tail fades over the start."""
    w, h = size
    last = f"trim=start_frame={FRAMES}:end_frame={FRAMES + BLEND},setpts=N/{FPS}/TB"
    return (
        f"setpts=N/{FPS}/TB,fps={FPS},scale={w}:{h}:flags=lanczos,split=3[a][b][c];"
        f"[a]trim=end_frame={BLEND},setpts=N/{FPS}/TB[head];[b]{last}[tail];"
        f"[c]trim=start_frame={BLEND}:end_frame={FRAMES},setpts=N/{FPS}/TB[rest];"
        f"[tail][head]blend=all_expr='A*(1-(N+1)/{BLEND + 1})+B*(N+1)/{BLEND + 1}'[mix];"
        f"[mix][rest]concat,fps={FPS},setsar=1"
    )


OUT.mkdir(parents=True, exist_ok=True)
small = []
for (file, skip), name in zip(FILMS, NAMES):
    source = SOURCE / f"{file}.mp4"
    for size, crf, end in [((1920, 1080), 25, ""), ((1280, 720), 27, "-small")]:
        ffmpeg("-ss", skip, "-i", source, "-filter_complex", loop(size), "-frames:v", FRAMES, *H264, "-crf", crf, OUT / f"{name}{end}.mp4")
    small += ["-i", OUT / f"{name}-small.mp4"]

w, h = CELL
cells = "".join(f"[{i}]scale={w}:{h}[c{i}];" for i in range(len(NAMES)))
places = "|".join(f"{i % COLUMNS * w}_{i // COLUMNS * h}" for i in range(len(NAMES)))
grid = cells + "".join(f"[c{i}]" for i in range(len(NAMES))) + f"xstack=inputs={len(NAMES)}:layout={places}:fill=black"
ffmpeg(*small, "-filter_complex", grid, "-frames:v", FRAMES, *H264, "-crf", 28, OUT / "sheet.mp4")
ffmpeg("-i", OUT / "sheet.mp4", "-frames:v", 1, "-quality", 72, OUT / "sheet.webp")
