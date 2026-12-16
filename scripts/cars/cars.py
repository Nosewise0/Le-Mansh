"""
Cuts an original car model into named parts and writes what the site needs.

    blender -b --factory-startup -P scripts/cars/cars.py -- inspect <car id> <original file>
    blender -b --factory-startup -P scripts/cars/cars.py -- build <car id> [level]

`inspect` drafts scripts/cars/<car id>.json, the recipe. Check it by hand, then `build`.

In a recipe, "parts" maps each original material to a part name that ends in a
site material (the keys of src/three/cars/endings.json):

    "Carpaint": "body__paint"           the body, in the colour the visitor picks
    "Stripes":  "body__paint:stripe"    on the body, in their own colours; a plain paint may cover them
    "Logos":    "body__paint:badge"     on the body, in their own colours, never covered
    "Rubber":   "wheel__tyre"           wheel__ and brake__ are split in four: wheel_FL__tyre...
    "Mesh":     "trim__black:plain"     without the picture it brought, in the plain site material
    "Plane":    null                    left out

A key can also be "Object name/Material name", for a material used in several places.
A material used on the wheels and elsewhere gets two names: "wheel__chrome|trim__chrome".
Where tyre and rim share one material, map it to wheel__tyre and add "rim": 0.8, the rim's
share of the wheel's radius: what lies inside that becomes wheel__rim.
A part that has a picture of its own keeps it. A second one is numbered: cabin_2__cabin.
The originals stay in originals/, which git and the site both ignore.
"""

import json
import math
import re
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[2]
ENDINGS = json.loads((ROOT / "src/three/cars/endings.json").read_text("utf8"))
MODELS = ROOT / "src/content/models.json"

# triangles, paint picture size, other picture size
LEVELS = {"full": (150_000, 2048, 1024), "light": (45_000, 1024, 512), "far": (18_000, 512, 128)}
TRIM_WEIGHT = 3
STRAY = 0.03
PAINT_SHARE = 0.45

# alpha levels of the paint picture, same as in materials.ts
PAINT, STRIPE, BADGE = 1.0, 2 / 3, 0.02

GAP_REACH = 0.035  # metres
SHADOW_REACH = 0.9  # metres
SMOOTH = math.radians(35)

# turn that brings each front to -Y
TURN = {"-Y": 0, "+X": -90, "+Y": 180, "-X": 90}

GUESSES = [
    (r"tyre|tire|rubber.*wheel|wheel.*rubber", "wheel__tyre"),
    (r"caliper|calliper", "brake__caliper"),
    (r"disc|disk|rotor|brake(?!.?light)", "wheel__disc"),
    (r"rim|wheel|alloy", "wheel__rim"),
    (r"tail|rear.?light|brake.?light|red.?glass|glass.?red", "lamps__taillamp"),
    (r"head.?light|lamp|light|led", "lamps__lamp"),
    (r"glass|window|windshield|windscreen", "glass__glass"),
    (r"badge|logo|emblem|decal|plate", "body__paint:badge"),
    (r"stripe|livery", "body__paint:stripe"),
    (r"carbon", "trim__carbon"),
    (r"chrome|mirror|metal|steel|alumin", "trim__chrome"),
    (r"interior|seat|leather|dash|cabin|carpet|alcantara|steering", "cabin__cabin"),
    (r"paint|body|exterior|car.?col", "body__paint"),
    (r"rubber|seal|gasket", "trim__rubber"),
    (r"black|plastic|grill|trim", "trim__black"),
]


# reading


def open_original(path: Path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    kind = path.suffix.lower()
    if kind == ".blend":
        bpy.ops.wm.open_mainfile(filepath=str(path), load_ui=False, use_scripts=False)
    elif kind in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=str(path))
    elif kind == ".fbx":
        bpy.ops.import_scene.fbx(filepath=str(path))
    elif kind == ".obj":
        bpy.ops.wm.obj_import(filepath=str(path))
    else:
        sys.exit(f"Cannot read {kind} files. Use .blend, .glb, .gltf, .fbx or .obj.")


def original_meshes():
    """Every visible mesh, with its modifiers and its place in the world applied."""
    graph = bpy.context.evaluated_depsgraph_get()
    for item in graph.object_instances:
        source = item.object
        if source.type not in {"MESH", "CURVE", "SURFACE", "FONT"} or source.original.hide_render:
            continue
        mesh = bpy.data.meshes.new_from_object(source, depsgraph=graph)
        if not mesh or not mesh.polygons:
            continue
        mesh.transform(item.matrix_world)
        if item.matrix_world.determinant() < 0:
            mesh.flip_normals()
        yield source.original.name, mesh


def inspect(car: str, file: str):
    path = Path(file).resolve()
    open_original(path)
    counts, corners = {}, []
    for name, mesh in original_meshes():
        slots = [m.name if m else "(none)" for m in mesh.materials] or ["(none)"]
        for face in mesh.polygons:
            key = slots[min(face.material_index, len(slots) - 1)]
            entry = counts.setdefault(key, [0, set()])
            entry[0] += len(face.vertices) - 2
            entry[1].add(name)
        at = positions(mesh)
        corners += [at.min(0), at.max(0)]
    size = np.max(corners, 0) - np.min(corners, 0)
    print(f"\n{path.name}: size {size[0]:.2f} x {size[1]:.2f} x {size[2]:.2f}")
    parts = {}
    for key, (triangles, objects) in sorted(counts.items(), key=lambda entry: -entry[1][0]):
        names = [key, " ".join(objects) if len(objects) < 4 else ""]
        matches = (to for text in names for pattern, to in GUESSES if re.search(pattern, text.lower()))
        parts[key] = next(matches, "trim__black")
        print(f"  {triangles:>9,}  {key}  ->  {parts[key]}   in {', '.join(sorted(objects)[:4])}")

    recipe = ROOT / "scripts/cars" / f"{car}.json"
    if recipe.exists():
        print(f"\n{recipe.name} already exists, so it was left alone.")
        return
    shown = path.relative_to(ROOT) if path.is_relative_to(ROOT) else path
    front = "-Y" if size[1] > size[0] else "+X"
    draft = {"file": shown.as_posix(), "length": None, "front": front, "parts": parts}
    recipe.write_text(json.dumps(draft, indent=2, ensure_ascii=False) + "\n", "utf8")
    print(f"\nDrafted {recipe.name}. Fill in the car's real length in metres, and check front and parts.")


# cutting


def read_recipe(car: str):
    recipe = json.loads((ROOT / "scripts/cars" / f"{car}.json").read_text("utf8"))
    if not recipe["length"]:
        sys.exit("The recipe has no length. Give the car's real length in metres.")
    for key, to in recipe["parts"].items():
        for name in to.split("|") if to else []:
            match = re.fullmatch(r"([a-zA-Z]+)__([a-z]+)(?::(stripe|badge|plain))?", name)
            if not match or match[2] not in ENDINGS or (match[3] in ("stripe", "badge") and match[2] != "paint"):
                sys.exit(f'"{key}": "{name}" is not a part name ending in one of: {", ".join(ENDINGS)}')
    return recipe


def cut(recipe) -> dict[str, bpy.types.Object]:
    """Joins the original and cuts it again by part. Returns the parts by name."""
    rules, unknown, found = recipe["parts"], set(), []
    for name, mesh in original_meshes():
        slots = list(mesh.materials) or [None]
        targets = []
        for material in slots:
            key = material.name if material else "(none)"
            full = f"{name}/{key}"
            if full not in rules and key not in rules:
                unknown.add(key)
            targets.append(rules.get(full, rules.get(key)))
        # one marker material per target, so cutting by material cuts by part
        markers = [marker(to, material) for to, material in zip(targets, slots)]
        faces = np.zeros(len(mesh.polygons), np.int32)
        mesh.polygons.foreach_get("material_index", faces)
        faces = np.clip(faces, 0, len(slots) - 1)
        keep_first_uv(mesh)
        mesh.materials.clear()
        for item in markers:
            mesh.materials.append(item)
        mesh.polygons.foreach_set("material_index", faces)
        found.append(mesh)
    if unknown:
        sys.exit("Not in the recipe's parts: " + ", ".join(sorted(unknown)))

    for thing in list(bpy.data.objects):
        bpy.data.objects.remove(thing)
    scene = bpy.context.scene
    objects = []
    for mesh in found:
        objects.append(bpy.data.objects.new("piece", mesh))
        scene.collection.objects.link(objects[-1])
    select([join(objects)])
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.separate(type="MATERIAL")
    bpy.ops.object.mode_set(mode="OBJECT")

    pieces: dict[tuple, list] = {}
    for piece in list(scene.objects):
        material = material_of(piece.data)
        if not material or not material["part"]:
            bpy.data.objects.remove(piece)
            continue
        picture = own_picture(piece)
        pieces.setdefault((material["part"].split(":")[0], picture.name if picture else ""), []).append(piece)
    joined = {key: join(group) for key, group in pieces.items()}
    tyres = [part for (name, _), part in joined.items() if name == "wheel__tyre"]
    stand(joined.values(), tyres, recipe)

    groups: dict[tuple, list] = {}
    wheels = wheel_boxes(tyres)
    for (name, picture), part in joined.items():
        on_wheels, _, elsewhere = name.partition("|")
        if elsewhere:
            rest = copy_of(part)
            keep_faces(part, lambda at: in_wheel(at, wheels))
            keep_faces(rest, lambda at: not in_wheel(at, wheels))
            groups.setdefault((elsewhere, picture), []).append(rest)
        groups.setdefault((on_wheels, picture), []).append(part)
    parts = {}
    for (name, _), group in sorted(groups.items(), key=lambda g: -sum(len(p.data.polygons) for p in g[1])):
        kind, ending = name.split("__")
        number = 2
        while name in parts:
            name = f"{kind}_{number}__{ending}"
            number += 1
        parts[name] = join(group)
    return split_corners(parts, recipe.get("rim"))


def marker(to, source):
    """Carries the part's name, and a link to the original material where its colours are kept."""
    keeps = bool(to and source and (":" in to or (to != "body__paint" and base_colour(source)[0])))
    name = f"{to}|{source.name if keeps else ''}"
    material = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    material["part"] = to or ""
    if keeps:
        material["source"] = source
    return material


def keep_first_uv(mesh):
    layers = mesh.uv_layers
    while len(layers) > 1:
        layers.remove(layers[-1])
    if not layers:
        layers.new(name="source")
    layers[0].name = "source"


def stand(parts, tyres, recipe):
    """Front to -Y, real size, wheels on the ground, centred between the axles."""
    if not tyres:
        sys.exit("No material is mapped to wheel__tyre, so the wheels cannot be found.")
    turn = Matrix.Rotation(math.radians(TURN[recipe["front"]]), 4, "Z")
    for part in parts:
        part.data.transform(turn)
    low, high = bounds(parts)
    wheel_low, wheel_high = bounds(tyres)
    middle = Vector(((low.x + high.x) / 2, (wheel_low.y + wheel_high.y) / 2, wheel_low.z))
    scale = recipe["length"] / (high.y - low.y)
    for part in parts:
        part.data.transform(Matrix.Scale(scale, 4) @ Matrix.Translation(-middle))


def wheel_boxes(tyres):
    """Where each wheel is: its hub, its radius and half its width."""
    at = np.concatenate([positions(tyre.data) for tyre in tyres])
    wheels = []
    for left in (True, False):
        for front in (True, False):
            own = at[((at[:, 0] > 0) == left) & ((at[:, 1] < 0) == front)]
            low, high = own.min(0), own.max(0)
            wheels.append(((low + high) / 2, (high[2] - low[2]) / 2, (high[0] - low[0]) / 2))
    return wheels


def in_wheel(at, wheels) -> bool:
    return any(
        math.hypot(at.y - hub[1], at.z - hub[2]) < radius and abs(at.x - hub[0]) < half + 0.03
        for hub, radius, half in wheels
    )


def keep_faces(part, wanted):
    """Cuts away every face whose middle is not wanted."""
    edit = bmesh.new()
    edit.from_mesh(part.data)
    away = [face for face in edit.faces if not wanted(face.calc_center_median())]
    bmesh.ops.delete(edit, geom=away, context="FACES")
    edit.to_mesh(part.data)
    edit.free()


def split_corners(parts, rim_share):
    """wheel__tyre becomes wheel_FL__tyre and so on, each turning about its own hub."""
    cornered = [name for name in parts if re.match(r"(wheel|brake)(_\d+)?__", name)]
    result = {name: part for name, part in parts.items() if name not in cornered}
    hubs = {}
    # tyres first, they give the hubs
    for name in sorted(cornered, key=lambda name: name != "wheel__tyre"):
        kind, number, ending = re.fullmatch(r"(wheel|brake)(_\d+)?__(.+)", name).groups()
        for corner in ("FL", "FR", "RL", "RR"):
            piece = copy_of(parts[name])
            # looks along -Y, so left is +X
            front, left = corner[0] == "F", corner[1] == "L"
            keep_faces(piece, lambda at: (at.x > 0) == left and (at.y < 0) == front)
            if not piece.data.polygons:
                if name == "wheel__tyre":
                    sys.exit(f"No tyre found at {corner}. Is the recipe's front right?")
                bpy.data.objects.remove(piece)
                continue
            if name == "wheel__tyre":
                low, high = bounds([piece])
                hubs[corner] = (low + high) / 2
            piece.data.transform(Matrix.Translation(-hubs[corner]))
            piece.location = hubs[corner]
            if name == "wheel__tyre" and rim_share:
                rim = copy_of(piece)
                split_rim(piece, rim, rim_share)
                result[f"wheel_{corner}__rim"] = rim
            result[f"{kind}_{corner}{number or ''}__{ending}"] = piece
        bpy.data.objects.remove(parts[name])
    bpy.context.view_layer.update()
    return result


def split_rim(tyre, rim, share: float):
    """Leaves each with its own faces: the rim what is near the hub, the tyre the rest."""
    at = positions(tyre.data)
    edge = np.hypot(at[:, 1], at[:, 2]).max() * share
    keep_faces(tyre, lambda at: math.hypot(at.y, at.z) >= edge)
    keep_faces(rim, lambda at: math.hypot(at.y, at.z) < edge)


def tidy(parts):
    """Closes the seams that file formats leave, so thinning does not tear them open."""
    for part in parts.values():
        edit = bmesh.new()
        edit.from_mesh(part.data)
        bmesh.ops.remove_doubles(edit, verts=edit.verts, dist=0.0002)
        bmesh.ops.triangulate(edit, faces=edit.faces)
        loose = [vert for vert in edit.verts if not vert.link_faces]
        bmesh.ops.delete(edit, geom=loose, context="VERTS")
        edit.to_mesh(part.data)
        edit.free()
        if part.data.has_custom_normals:
            select([part])
            bpy.ops.mesh.customdata_custom_splitnormals_clear()


# fewer triangles


def thin(parts, budget: int, cabin: float = 1, wheel: float = 1):
    """Copies of the parts, with about `budget` triangles at most in all. `cabin` below 1 gives
    the cabin less, `wheel` above 1 gives the wheels more."""
    counts = {name: len(part.data.polygons) for name, part in parts.items()}
    paint = counts.pop("body__paint")
    rest = sum(counts.values())
    for_paint = min(paint, max(budget * PAINT_SHARE, budget - rest))
    # thin flat parts fall apart first
    weights = {name: {"cabin": cabin, "wheel": wheel, "trim": TRIM_WEIGHT, "engine": TRIM_WEIGHT, "glass": TRIM_WEIGHT}.get(name.split("_")[0], 1) for name in counts}
    keep = share_out(counts, weights, budget - for_paint) | {"body__paint": for_paint}
    counts["body__paint"] = paint
    result = {}
    for name, part in parts.items():
        copy = copy_of(part)
        ratio = keep[name] / counts[name]
        select([copy])
        if ratio < 1:
            modifier = copy.modifiers.new("thin", "DECIMATE")
            modifier.ratio = ratio
            modifier.use_collapse_triangulate = True
            bpy.ops.object.modifier_apply(modifier=modifier.name)
            copy.data.validate()
            if name.startswith(("engine", "cabin", "trim")):
                drop_strays(copy, part)
        if not copy.data.polygons:
            bpy.data.objects.remove(copy)
            continue
        bpy.ops.object.shade_smooth_by_angle(angle=SMOOTH)
        result[name] = copy
    return result


def drop_strays(thinned, part):
    """Thinned too far, tangled parts such as an engine can throw out spikes. Whatever ends up
    away from the original surface is cut off."""
    surface = BVHTree.FromPolygons([v.co for v in part.data.vertices], [p.vertices for p in part.data.polygons])
    edit = bmesh.new()
    edit.from_mesh(thinned.data)
    away = [v for v in edit.verts if surface.find_nearest(v.co, STRAY)[0] is None]
    bmesh.ops.delete(edit, geom=away, context="VERTS")
    away = [f for f in edit.faces if surface.find_nearest(f.calc_center_median(), STRAY)[0] is None]
    bmesh.ops.delete(edit, geom=away, context="FACES")
    edit.to_mesh(thinned.data)
    edit.free()


def share_out(counts, weights, budget: float):
    """Big parts give up the most: a five-spoke rim cannot spare what a tyre can."""
    def shares(level):
        return {name: min(count, level * weights[name] * math.sqrt(count)) for name, count in counts.items()}

    low, high = 0.0, float(max(counts.values(), default=0))
    for _ in range(40):
        middle = (low + high) / 2
        if sum(shares(middle).values()) > budget:
            high = middle
        else:
            low = middle
    return shares(high)


# pictures


def baking_material(to: str, source, output: str):
    """Emits either what the picture shows or its see-through level, to be baked."""
    material, nodes, links, emit = emitter()
    occlusion = nodes.new("ShaderNodeAmbientOcclusion")
    occlusion.samples = 16
    occlusion.inputs["Distance"].default_value = GAP_REACH
    shade = nodes.new("ShaderNodeMapRange")
    shade.inputs["From Min"].default_value = 0.2
    shade.inputs["From Max"].default_value = 0.85
    shade.inputs["To Min"].default_value = 0.15
    links.new(occlusion.outputs["AO"], shade.inputs["Value"])

    kind = to.partition(":")[2]
    if not kind:
        if output == "shade":
            links.new(shade.outputs[0], emit.inputs["Color"])
        else:
            emit.inputs["Color"].default_value = (PAINT, PAINT, PAINT, 1)
        return material

    # stripes and badges keep their own colours
    picture, colour = base_colour(source) if source else (None, (0.5, 0.5, 0.5, 1))
    mix = nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    share, under, over, result = mix.inputs[0], mix.inputs[6], mix.inputs[7], mix.outputs[2]
    share.default_value = 1
    level = STRIPE if kind == "stripe" else BADGE
    if output == "shade":
        links.new(shade.outputs[0], under)
        lit = nodes.new("ShaderNodeMix")
        lit.data_type, lit.blend_type = "RGBA", "MULTIPLY"
        lit.inputs[0].default_value = 1 if kind == "stripe" else 0
        lit.inputs[6].default_value = colour
        links.new(shade.outputs[0], lit.inputs[7])
        links.new(lit.outputs[2], over)
    else:
        under.default_value = (PAINT, PAINT, PAINT, 1)
        over.default_value = (level, level, level, 1)
    if picture:
        texture = picture_node(nodes, links, picture)
        links.new(texture.outputs["Alpha"], share)
        if output == "shade":
            links.new(texture.outputs["Color"], lit.inputs[6])
    links.new(result, emit.inputs["Color"])
    return material


def picture_node(nodes, links, picture):
    """A picture laid on as the original had it."""
    texture = nodes.new("ShaderNodeTexImage")
    texture.image = picture
    uv = nodes.new("ShaderNodeUVMap")
    uv.uv_map = "source"
    links.new(uv.outputs[0], texture.inputs[0])
    return texture


def own_picture(part):
    """The picture a part brought along, if any. The paint has its own, baked here."""
    material = material_of(part.data)
    source = material.get("source") if material else None
    if not source or material["part"].startswith("body__paint") or material["part"].endswith(":plain"):
        return None
    return base_colour(source)[0]


def base_colour(material):
    """The picture, if any, and the plain colour of an original material."""
    return behind(material, "Base Color") or (None, tuple(material.diffuse_color))


def behind(material, socket: str):
    """The picture that feeds a socket of the original's shader, if any, and the socket's own value."""
    tree = material.node_tree
    node = next((n for n in tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if tree else None
    if not node:
        return None
    slot = node.inputs[socket]
    steps = [link.from_node for link in slot.links]
    while steps:
        step = steps.pop()
        if step.type == "TEX_IMAGE" and step.image:
            return step.image, tuple(slot.default_value)
        steps += [link.from_node for item in step.inputs for link in item.links]
    return None, tuple(slot.default_value)


def bake_paint(level, finest, size: int, file: Path):
    """White on plain paint, darker in the gaps. The see-through level says what is there.

    Every level is baked from the finest one, so the far model shows the same gaps.
    Only the finest level may be visible to the renderer when this is called.
    """
    target, source = level["body__paint"], finest["body__paint"]
    same = target is source

    select([target])
    layers = target.data.uv_layers
    layers.new(name="paint")
    layers["paint"].active = True
    layers["paint"].active_render = True
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=4 / size)
    bpy.ops.object.mode_set(mode="OBJECT")

    target.hide_render = False
    originals = list(source.data.materials)
    results = {}
    for output in ("shade", "level"):
        image = bpy.data.images.new(output, size, size, float_buffer=True, is_data=True)
        image.pixels.foreach_set(np.ones(size * size * 4, np.float32))
        baking = [baking_material(item["part"], item.get("source"), output) for item in originals]
        for index, material in enumerate(baking):
            source.data.materials[index] = material
        if not same:
            baking = [emitter()[0]]
            for index in range(len(target.data.materials)):
                target.data.materials[index] = baking[0]
        for material in baking:
            bake_into(material, image)
        select([target] if same else [source, target], active=target)
        bpy.context.scene.cycles.samples = 8 if output == "shade" else 4
        bpy.ops.object.bake(
            type="EMIT",
            margin=max(2, size // 128),
            use_clear=False,
            use_selected_to_active=not same,
            cage_extrusion=0 if same else 0.03,
            max_ray_distance=0 if same else 0.08,
        )
        results[output] = pixels(image)
    for index, material in enumerate(originals):
        source.data.materials[index] = material
    if not same:
        target.hide_render = True

    picture = results["shade"]
    flat = np.clip(picture[:, :3], 0, 1)
    picture[:, :3] = np.where(flat <= 0.0031308, flat * 12.92, 1.055 * flat ** (1 / 2.4) - 0.055)
    picture[:, 3] = results["level"][:, 0]
    save_picture(picture, size, file, quality=90)


def add_shadow(parts, size: int, file: Path):
    """A flat sheet under the car, and how dark the ground is there. Bright means dark."""
    low, high = bounds(parts.values())
    middle = (low + high) / 2
    x, y = (high.x - low.x) / 2 + SHADOW_REACH, (high.y - low.y) / 2 + SHADOW_REACH
    mesh = bpy.data.meshes.new("ground__shadow")
    mesh.from_pydata([(-x, -y, 0), (x, -y, 0), (x, y, 0), (-x, y, 0)], [], [(0, 1, 2, 3)])
    uv = mesh.uv_layers.new(name="paint")
    for loop, at in zip(uv.data, ((0, 0), (1, 0), (1, 1), (0, 1))):
        loop.uv = at
    sheet = bpy.data.objects.new("ground__shadow", mesh)
    sheet.location = (middle.x, middle.y, 0.002)
    bpy.context.scene.collection.objects.link(sheet)

    image = bpy.data.images.new("shadow", size, size, float_buffer=True, is_data=True)
    material, nodes, links, emit = emitter()
    occlusion = nodes.new("ShaderNodeAmbientOcclusion")
    occlusion.inputs["Distance"].default_value = SHADOW_REACH
    occlusion.samples = 64
    links.new(occlusion.outputs["AO"], emit.inputs["Color"])
    bake_into(material, image)
    mesh.materials.append(material)
    select([sheet])
    bpy.context.scene.cycles.samples = 16
    bpy.ops.object.bake(type="EMIT", margin=0)
    picture = pixels(image)
    picture[:, :3] = np.clip((1 - picture[:, :3]) * 1.05 - 0.02, 0, 1)
    picture[:, 3] = 1
    save_picture(picture, size, file, quality=80)
    return sheet


def side_picture(parts, pictures, file: Path):
    """The car from its right, nose to the right, with nothing behind it."""
    scene = bpy.context.scene

    def look_of(name):
        ending = name.split("__")[1]
        look = ENDINGS[ending]
        material = bpy.data.materials.new(f"look {ending}")
        material.use_nodes = True
        nodes, links = material.node_tree.nodes, material.node_tree.links
        shader = next(n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        shader.inputs["Base Color"].default_value = (*linear(look["color"]), 1)
        shader.inputs["Roughness"].default_value = look["roughness"]
        shader.inputs["Metallic"].default_value = look["metalness"]
        shader.inputs["Alpha"].default_value = look.get("opacity", 1)
        if pictures[name]:
            texture = picture_node(nodes, links, pictures[name])
            links.new(texture.outputs["Color"], shader.inputs["Base Color"])
        elif ending == "paint":
            # same as in materials.ts
            texture = nodes.new("ShaderNodeTexImage")
            texture.image = bpy.data.images.load(str(file.with_name("full-paint.webp")))
            texture.image.alpha_mode = "CHANNEL_PACKED"
            is_paint = nodes.new("ShaderNodeMath")
            is_paint.operation = "GREATER_THAN"
            is_paint.inputs[1].default_value = 0.83
            links.new(texture.outputs["Alpha"], is_paint.inputs[0])
            coat = nodes.new("ShaderNodeMix")
            coat.data_type, coat.blend_type = "RGBA", "MULTIPLY"
            links.new(is_paint.outputs[0], coat.inputs[0])
            links.new(texture.outputs["Color"], coat.inputs[6])
            coat.inputs[7].default_value = (*linear(look["color"]), 1)
            links.new(coat.outputs[2], shader.inputs["Base Color"])
        return material

    for name, part in parts.items():
        material = look_of(name)
        part.data.materials.clear()
        part.data.materials.append(material)
        part.data.polygons.foreach_set("material_index", np.zeros(len(part.data.polygons), np.int32))

    low, high = bounds(parts.values())
    length, height = high.y - low.y, high.z - low.z
    camera = bpy.data.objects.new("side", bpy.data.cameras.new("side"))
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = length * 1.02
    camera.location = (low.x - 10, (low.y + high.y) / 2, (low.z + high.z) / 2)
    camera.rotation_euler = (math.pi / 2, 0, -math.pi / 2)
    scene.collection.objects.link(camera)
    scene.camera = camera
    for at, power, size in [((-3, 0, 6), 380, 5), ((-7, -4, 1.5), 60, 3), ((-7, 5, 1.5), 60, 3)]:
        light = bpy.data.objects.new("light", bpy.data.lights.new("light", "AREA"))
        light.data.energy, light.data.size = power, size
        light.location = at
        light.rotation_euler = (Vector((0, 0, 0.6)) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(light)
    scene.world = bpy.data.worlds.new("side")
    scene.world.use_nodes = True
    for node in scene.world.node_tree.nodes:
        if node.type == "BACKGROUND":
            node.inputs[0].default_value = (0.5, 0.55, 0.62, 1)
            node.inputs[1].default_value = 0.35
    render = scene.render
    render.film_transparent = True
    render.resolution_percentage = 100
    render.resolution_x = 1200
    render.resolution_y = math.ceil(1200 * height / length)
    render.image_settings.file_format = "WEBP"
    render.image_settings.color_mode = "RGBA"
    render.image_settings.quality = 88
    render.filepath = str(file)
    scene.view_settings.view_transform = "Standard"
    scene.cycles.samples = 96
    scene.cycles.use_denoising = True
    bpy.ops.render.render(write_still=True)


# writing


def own_glow(part):
    """The picture of what shines on a part, such as a rear light."""
    source = material_of(part.data).get("source")
    found = behind(source, "Emission Color") if source else None
    return found[0] if found else None


def export(parts, pictures, glows, size: int, sheet, file: Path):
    """Only parts with a picture of their own carry a material. The site dresses the rest."""
    carriers = {}
    for name, part in parts.items():
        part.name = name
        mesh = part.data
        picture = pictures[name]
        mesh.materials.clear()
        if picture:
            if picture.name not in carriers:
                carriers[picture.name] = carrier(picture, glows[name], size)
            mesh.materials.append(carriers[picture.name])
            mesh.polygons.foreach_set("material_index", np.zeros(len(mesh.polygons), np.int32))
        wanted = "source" if picture else "paint"
        for layer in [layer.name for layer in mesh.uv_layers if layer.name != wanted]:
            mesh.uv_layers.remove(mesh.uv_layers[layer])
        for layer in [layer.name for layer in mesh.color_attributes]:
            mesh.color_attributes.remove(mesh.color_attributes[layer])
    select([*parts.values(), sheet])
    bpy.ops.export_scene.gltf(
        filepath=str(file),
        export_format="GLB",
        use_selection=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=85,
        export_animations=False,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )


def carrier(picture, glow, size: int):
    material = bpy.data.materials.new("picture")
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    shader = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    texture = picture_node(nodes, links, smaller(picture, size))
    links.new(texture.outputs["Color"], shader.inputs["Base Color"])
    if picture.channels == 4 and pixels(picture)[:, 3].min() < 0.99:
        links.new(texture.outputs["Alpha"], shader.inputs["Alpha"])
    if glow:
        shine = picture_node(nodes, links, smaller(glow, size))
        links.new(shine.outputs["Color"], shader.inputs["Emission Color"])
        shader.inputs["Emission Strength"].default_value = 1
    return material


def smaller(picture, size: int):
    """A fresh copy, as Blender cannot save some pictures, greyscale ones for one, the way they came."""
    width, height = picture.size
    data = np.empty(width * height * picture.channels, np.float32)
    picture.pixels.foreach_get(data)
    data = data.reshape(-1, picture.channels)
    full = np.ones((width * height, 4), np.float32)
    if picture.channels >= 3:
        full[:, : picture.channels] = data
    else:
        full[:, :3] = data[:, :1]
    copy = bpy.data.images.new(picture.name, width, height, alpha=True)
    copy.colorspace_settings.name = picture.colorspace_settings.name
    copy.alpha_mode = "CHANNEL_PACKED"
    copy.pixels.foreach_set(full.ravel())
    if max(width, height) > size:
        copy.scale(max(1, width * size // max(width, height)), max(1, height * size // max(width, height)))
    return copy


def build(car: str, only: str | None = None):
    """Writes every level, or just the one named in `only`."""
    recipe = read_recipe(car)
    original = (ROOT / recipe["file"]).resolve()
    if original.is_relative_to(ROOT / "public"):
        sys.exit("The original is inside public/, so the site would serve it. Move it to originals/.")
    open_original(original)
    bpy.context.scene.render.engine = "CYCLES"
    parts = cut(recipe)
    if "body__paint" not in parts:
        sys.exit("No material is mapped to body__paint.")
    tidy(parts)

    out = ROOT / "public/cars" / car
    out.mkdir(parents=True, exist_ok=True)
    full = thin(parts, LEVELS["full"][0])
    for part in parts.values():
        bpy.data.objects.remove(part)
    levels = {"full": full}
    for level in [name for name in ("light", "far") if only in (None, name)]:
        levels[level] = thin(full, LEVELS[level][0], cabin=0.3, wheel=4 if level == "far" else 1)
        for part in levels[level].values():
            part.hide_render = True
    wanted = {level: made for level, made in levels.items() if only in (None, level)}
    for level, made in wanted.items():
        bake_paint(made, full, LEVELS[level][1], out / f"{level}-paint.webp")
    sheet = add_shadow(full, 256, out / "shadow.webp")

    pictures = {name: own_picture(part) for name, part in full.items()}
    glows = {name: own_glow(part) if pictures[name] else None for name, part in full.items()}
    models = json.loads(MODELS.read_text("utf8"))
    report = models.get(car, {}) if only else {}
    for level, made in wanted.items():
        for part in made.values():
            part.hide_render = False
        # names are unique in Blender, so free them first
        for part in (part for other in levels.values() for part in other.values()):
            part.name = "-"
        export(made, pictures, glows, LEVELS[level][2], sheet, out / f"{level}.glb")
        report[level] = sum(len(part.data.polygons) for part in made.values())
        print(f"{level}: {report[level]:,} triangles, {(out / f'{level}.glb').stat().st_size / 1024:.0f} KB")
        if made is not full:
            for part in made.values():
                part.hide_render = True
    bpy.data.objects.remove(sheet)
    if not only:
        side_picture(full, pictures, out / "side.webp")

    models[car] = report
    MODELS.write_text(json.dumps(models, indent=2) + "\n", "utf8")
    print("Parts:", ", ".join(sorted(full)))


# helpers


def select(objects, active=None):
    if bpy.context.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    for thing in bpy.context.view_layer.objects:
        thing.select_set(False)
    for thing in objects:
        thing.select_set(True)
    bpy.context.view_layer.objects.active = active or objects[0]


def join(objects):
    if len(objects) > 1:
        select(objects)
        bpy.ops.object.join()
    return objects[0]


def material_of(mesh):
    """The one material of a mesh that was cut by material."""
    return mesh.materials[mesh.polygons[0].material_index] if mesh.polygons and mesh.materials else None


def copy_of(part):
    copy = part.copy()
    copy.data = part.data.copy()
    bpy.context.scene.collection.objects.link(copy)
    return copy


def emitter():
    material = bpy.data.materials.new("bake")
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()
    emit, out = nodes.new("ShaderNodeEmission"), nodes.new("ShaderNodeOutputMaterial")
    links.new(emit.outputs[0], out.inputs[0])
    return material, nodes, links, emit


def bake_into(material, image):
    node = material.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = image
    material.node_tree.nodes.active = node


def positions(mesh):
    at = np.empty(len(mesh.vertices) * 3, np.float32)
    mesh.vertices.foreach_get("co", at)
    return at.reshape(-1, 3)


def bounds(objects):
    corners = []
    for thing in objects:
        at = positions(thing.data) + np.array(thing.location)
        corners += [at.min(0), at.max(0)]
    return Vector(np.min(corners, 0).tolist()), Vector(np.max(corners, 0).tolist())


def pixels(image):
    data = np.empty(image.size[0] * image.size[1] * 4, np.float32)
    image.pixels.foreach_get(data)
    return data.reshape(-1, 4)


def save_picture(data, size: int, file: Path, quality: int):
    image = bpy.data.images.new("out", size, size, alpha=True, is_data=True)
    # alpha is data here, it mustn't dim the colours
    image.alpha_mode = "CHANNEL_PACKED"
    image.pixels.foreach_set(np.clip(data, 0, 1).astype(np.float32).ravel())
    image.file_format = "WEBP"
    image.filepath_raw = str(file)
    image.save(quality=quality)


def linear(color: str):
    channels = [int(color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels]


if __name__ == "__main__":
    match sys.argv[sys.argv.index("--") + 1 :]:
        case ["inspect", car, file]:
            inspect(car, file)
        case ["build", car]:
            build(car)
        case ["build", car, level] if level in LEVELS:
            build(car, level)
        case _:
            sys.exit(__doc__)
