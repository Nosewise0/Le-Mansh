"""Writes a car's surface as plain triangles, for air.mjs.

    blender -b --factory-startup -P scripts/air/shape.py -- <out folder> <car id> [<car id> ...]
"""
import sys
from pathlib import Path

import bpy
import numpy as np

out, *cars = sys.argv[sys.argv.index("--") + 1 :]
root = Path(__file__).resolve().parents[2]
for car in cars:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(root / "public/cars" / car / "full.glb"))
    found = []
    for part in bpy.context.scene.objects:
        if part.type != "MESH" or part.name.split(".")[0].endswith("__shadow"):
            continue
        mesh = part.data
        mesh.calc_loop_triangles()
        points = np.empty(len(mesh.vertices) * 3, np.float32)
        mesh.vertices.foreach_get("co", points)
        corners = np.empty(len(mesh.loop_triangles) * 3, np.int32)
        mesh.loop_triangles.foreach_get("vertices", corners)
        turn = np.array(part.matrix_world, np.float32)
        points = points.reshape(-1, 3) @ turn[:3, :3].T + turn[:3, 3]
        found.append(points[corners])
    points = np.concatenate(found)
    # Blender axes to the site's
    points = np.stack([points[:, 0], points[:, 2], -points[:, 1]], 1)
    print(car, len(points) // 3, points.min(0), points.max(0))
    points.astype("<f4").tofile(Path(out) / f"{car}.tri")
