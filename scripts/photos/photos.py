"""Makes the site's pictures from the originals: the card, the whole photo and a depth picture.

    python scripts/photos/photos.py <depth-anything-v2-small .onnx>

Originals go in originals/photos. Needs Pillow, numpy and onnxruntime.
"""
import json
import sys
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public/stunts"
LONG = 1920
CARD = 900
# same shape as in src/lib/slide.ts
SHAPE = 390 / 570
SPARE = 0.07
DEPTH = 256

run = ort.InferenceSession(sys.argv[1], providers=["CPUExecutionProvider"])
kind = run.get_inputs()[0]


def depth_of(photo):
    """0 is far away, 255 is near."""
    scale = 518 / min(photo.size)
    # the model wants sides that are multiples of 14
    size = [max(14, round(side * scale / 14) * 14) for side in photo.size]
    pixels = np.asarray(photo.resize(size, Image.BICUBIC), np.float32) / 255
    pixels = (pixels - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]
    feed = pixels.transpose(2, 0, 1)[None].astype(np.float16 if "16" in kind.type else np.float32)
    near = np.squeeze(run.run(None, {kind.name: feed})[0]).astype(np.float32)
    low, high = np.percentile(near, [1, 99])
    near = Image.fromarray((np.clip((near - low) / (high - low), 0, 1) * 255).astype(np.uint8))
    small = near.resize([round(side * DEPTH / max(photo.size)) for side in photo.size], Image.LANCZOS)
    # grow near things a little, so their edges don't tear
    return small.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(1.2))


def smoke_of(photo, size, clouds, solid):
    """Where the smoke is: the soft, bright parts inside the clouds and outside the solid ellipses."""
    if not clouds:
        return Image.new("L", size)
    wide, high = size
    grey = np.asarray(photo.convert("L").resize(size, Image.LANCZOS), np.float32) / 255
    detail = np.hypot(*np.gradient(grey))
    detail = np.asarray(Image.fromarray((np.clip(detail * 6, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3)))
    y, x = np.mgrid[0:high, 0:wide]
    inside = np.zeros((high, wide))
    for cx, cy, rx, ry in clouds:
        far = np.hypot((x / wide - cx) / rx, (y / high - cy) / ry)
        inside = np.maximum(inside, np.clip((1 - far) * 2.5, 0, 1))
    for cx, cy, rx, ry in solid:
        far = np.hypot((x / wide - cx) / rx, (y / high - cy) / ry)
        inside *= np.clip((far - 1) * 4, 0, 1)
    soft = np.clip(1.3 - detail / 255 * 2.2, 0, 1)
    mask = inside * soft * np.clip(grey * 3 - 0.35, 0, 1)
    return Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2.5))


def crop_of(photo, focus, zoom):
    """What a card shows, with some to spare. Shares of the photo, from the top left."""
    shape = photo.width / photo.height
    high = min(1, shape / SHAPE) / zoom
    size = [high * SHAPE / shape, high]
    box = []
    for at, side in zip(focus, size):
        low = min(max(at - side / 2, 0), 1 - side)
        box += [max(0, low - SPARE), min(1, low + side + SPARE)]
    return [round(v, 4) for v in (box[0], box[2], box[1], box[3])]


# focus: the car, x and y from the top left. smoke: ellipses (x, y, rx, ry). drift: where it blows
SHOTS = {
    "drift": dict(focus=(0.55, 0.6), smoke=[(0.2, 0.65, 0.4, 0.13)], drift=(-1, -0.25)),
    "burnout": dict(focus=(0.5, 0.42), smoke=[(0.74, 0.42, 0.2, 0.2)], drift=(1, -0.35)),
    "tandem": dict(focus=(0.33, 0.55), smoke=[(0.4, 0.2, 0.7, 0.35)], drift=(-0.5, -0.9)),
    "ice": dict(focus=(0.68, 0.46), zoom=1.25),
    "chase": dict(focus=(0.4, 0.46), smoke=[(0.4, 0.15, 0.8, 0.3)], drift=(0.5, -0.8)),
    "kerb": dict(focus=(0.6, 0.46)),
    "gravel": dict(focus=(0.5, 0.5), smoke=[(0.4, 0.25, 0.6, 0.25), (0.85, 0.5, 0.3, 0.25)], solid=[(0.4, 0.45, 0.36, 0.2), (0.66, 0.36, 0.12, 0.1)], drift=(1, -0.3)),
    "wheelspin": dict(focus=(0.6, 0.6), smoke=[(0.25, 0.42, 0.5, 0.3)], drift=(-1, -0.3)),
    "city": dict(focus=(0.43, 0.65), zoom=1.15, smoke=[(0.62, 0.58, 0.25, 0.25)], drift=(0.6, -0.8)),
    "smoke-screen": dict(focus=(0.5, 0.52), smoke=[(0.3, 0.42, 0.8, 0.25)], drift=(-1, -0.4)),
    "donut": dict(focus=(0.5, 0.48), zoom=1.45),
    "full-lock": dict(focus=(0.5, 0.52), smoke=[(0.2, 0.42, 0.4, 0.4)], drift=(-1, -0.3)),
    "clutch-kick": dict(focus=(0.5, 0.5), smoke=[(0.8, 0.42, 0.35, 0.45)], drift=(1, -0.4)),
    "countersteer": dict(focus=(0.68, 0.5), smoke=[(0.2, 0.4, 0.4, 0.35)], drift=(-1, -0.2)),
}

OUT.mkdir(parents=True, exist_ok=True)
found = {}
for name, shot in SHOTS.items():
    photo = Image.open(ROOT / f"originals/photos/{name}.jpg").convert("RGB")
    focus, zoom = shot["focus"], shot.get("zoom", 1)
    large = photo.copy()
    large.thumbnail((LONG, LONG), Image.LANCZOS)
    large.save(OUT / f"{name}.webp", quality=76, method=6)
    crop = crop_of(photo, focus, zoom)
    x, y, right, low = (v * side for v, side in zip(crop, photo.size * 2))
    card = photo.crop((round(x), round(y), round(right), round(low)))
    card.thumbnail((9999, CARD), Image.LANCZOS)
    card.save(OUT / f"{name}-card.webp", quality=74, method=6)
    # red is depth, green is smoke
    near = depth_of(photo)
    smoke = smoke_of(photo, near.size, shot.get("smoke"), shot.get("solid", ()))
    Image.merge("RGB", (near, smoke, Image.new("L", near.size))).save(OUT / f"{name}-depth.webp", lossless=True)
    found[name] = {
        "width": large.width,
        "height": large.height,
        "focus": focus,
        "zoom": zoom,
        "crop": crop,
        "drift": shot.get("drift", (0, 0)),
    }
    print(name, card.size, crop)
(ROOT / "src/content/photos.json").write_text(json.dumps(found, indent=2) + "\n", "utf8")
