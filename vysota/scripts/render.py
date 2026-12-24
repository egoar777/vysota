import os
import subprocess
import sys
import tempfile

import bpy as b

sys.path.insert(0, os.path.dirname(__file__))
from math import cos, pi

from furniture import furnish
from mathutils import Vector

b.ops.wm.read_factory_settings(use_empty=True)
s = b.context.scene
output = os.environ.get(
    "RENDER_DIR", os.path.join(tempfile.gettempdir(), "vysota-render")
)
os.makedirs(output, exist_ok=True)
import floor  # Build once, before applying Cycles-only material adjustments.

if os.environ.get("BUILD_FLOOR"):
    b.ops.export_scene.gltf(
        filepath=os.environ["BUILD_FLOOR"],
        export_extras=True,
        export_apply=True,
        export_image_format="JPEG",
        export_jpeg_quality=90,
    )
architecture = set(s.objects)


def material(name, color, metallic=0.05, rough=0.4):
    m = b.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = (*color, 1)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metallic
    return m


for m in b.data.materials:
    if not m.use_nodes:
        continue
    p = m.node_tree.nodes.get("Principled BSDF")
    if not p:
        continue
    if m.name == "Glass":
        p.inputs["Alpha"].default_value = 0.032
    if m.name == "PlazaTV":
        for l in list(p.inputs["Base Color"].links):
            m.node_tree.links.remove(l)
        p.inputs["Base Color"].default_value = (0.02, 0.022, 0.03, 1)
    if m.name == "Diffuser":
        p.inputs["Emission Strength"].default_value = 6
footprints = []


def shape(x, y, z, w, d, h, material, tilt=0, spin=0, r=0.003, cyl=False):
    # Preserve the contact patches below desk accessories as a separate UV layer.
    if (
        not tilt
        and min(w, d) > 0.035
        and any(abs(z - h / 2 - top) < 0.0002 for top in (0.785, 0.80, 1.023))
    ):
        footprints.append((x, y, z - h / 2, w, d, spin, cyl))
    if cyl:
        b.ops.mesh.primitive_cylinder_add(
            vertices=40, radius=1, depth=2, location=(x, y, z)
        )
    else:
        b.ops.mesh.primitive_cube_add(size=2, location=(x, y, z))
    o = b.context.object
    o.scale = (w / 2, d / 2, h / 2)
    b.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.rotation_euler = (tilt, 0, spin)
    o.data.materials.append(material)
    if cyl:
        for face in o.data.polygons:
            face.use_smooth = abs(face.normal.z) < 0.001
    if r:
        mod = o.modifiers.new("Edges", "BEVEL")
        mod.width = r
        mod.segments = 3
        mod.harden_normals = True
    return o


wood = material("Walnut", (0.105, 0.058, 0.032))
al = material("Brushed", (0.34, 0.32, 0.28), 0.63, 0.32)
char = material("graphite", (0.016, 0.017, 0.018))
cream = material("Porcelain", (0.83, 0.74, 0.6), 0.02, 0.22)
brass = material("Brass", (0.53, 0.292, 0.096), 0.78, 0.24)
furnish(shape, material, wood, al, char, cream, brass, footprints)


def lamp(x, y, z):
    for w, h, l in [
        (0.22, 0.012, 0.014),
        (0.029, 0.43, 0.222),
        (0.055, 0.016, 0.435),
        (0.34, 0.022, 0.42),
    ]:
        shape(x, y, z + l, w, w, h, brass, cyl=True)
    b.ops.mesh.primitive_uv_sphere_add(
        segments=72, ring_count=32, location=(x, y, z + 0.43)
    )
    o = b.context.object
    for v in o.data.vertices:
        v.co.z = max(0, v.co.z)
    o.scale = (0.173, 0.173, 0.14)
    o.data.materials.append(brass)
    for f in o.data.polygons:
        f.use_smooth = True
    b.ops.object.light_add(type="POINT", location=(x, y, z + 0.361))
    l = b.context.object.data
    l.color = (1, 0.55, 0.19)
    l.energy = 17
    l.shadow_soft_size = 0.12


lamp(-2.67, -11.85, 0.80)
s.world = b.data.worlds.new("Studio")
s.world.use_nodes = True
world = s.world.node_tree.nodes["Background"]
world.inputs[0].default_value = (0.65, 0.71, 0.83, 1)
world.inputs[1].default_value = 0.66
b.ops.object.light_add(type="SUN")
sun = b.context.object
sun.data.color = (1, 0.62, 0.32)
sun.data.energy = 8.2
sun.data.angle = 0.043
sun.rotation_euler = Vector((0.36, 0.83, -0.41)).to_track_quat("-Z", "Y").to_euler()


def grain(m):
    tree = m.node_tree
    nodes = tree.nodes
    links = tree.links
    p = nodes["Principled BSDF"]
    noise = nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 8
    noise.inputs["Detail"].default_value = 6
    uv = nodes.new("ShaderNodeTexCoord")
    vec = nodes.new("ShaderNodeVectorMath")
    vec.operation = "MULTIPLY"
    vec.inputs[1].default_value = (0.85, 44, 2)
    links.new(uv.outputs["Object"], vec.inputs[0])
    links.new(vec.outputs[0], noise.inputs[0])
    clr = nodes.new("ShaderNodeValToRGB")
    clr.color_ramp.elements[0].position = 0.235
    clr.color_ramp.elements[0].color = (0.037, 0.018, 0.009, 1)
    clr.color_ramp.elements[1].position = 0.768
    clr.color_ramp.elements[1].color = (0.23, 0.113, 0.049, 1)
    links.new(noise.outputs[0], clr.inputs[0])
    links.new(clr.outputs[0], p.inputs["Base Color"])


grain(wood)


def plate(file, pos, wide, high, yaw):
    m = material(file, (1, 1, 1))
    nodes = m.node_tree.nodes
    links = m.node_tree.links
    t = nodes.new("ShaderNodeTexImage")
    t.image = b.data.images.load(os.path.abspath("public/views/" + file + ".webp"))
    emit = nodes.new("ShaderNodeEmission")
    emit.inputs[1].default_value = 1.95
    links.new(t.outputs[0], emit.inputs[0])
    links.new(emit.outputs[0], nodes["Material Output"].inputs[0])
    b.ops.mesh.primitive_plane_add(size=2, location=pos, rotation=(pi / 2, 0, yaw))
    o = b.context.object
    o.scale = (wide / 2, high / 2, 1)
    o.data.materials.append(m)
    o.visible_shadow = False
    o.visible_diffuse = False
    return o


front = plate("river", (6, -91, -2.8), 127, 71.5, pi)
plate("avenue", (-98, 5, -21.7), 185, 104, pi / 2)
plate("west", (98, 0, -23), 201, 113, -pi / 2)
plate("rear", (0, 86, -26), 176, 99, 0)
b.ops.object.camera_add()
cam = b.context.object
s.camera = cam
s.render.engine = "CYCLES"
s.cycles.samples = int(os.environ.get("SAMPLES", "48"))
s.cycles.use_denoising = True
s.cycles.transparent_max_bounces = 22
s.cycles.max_bounces = 6
s.cycles.sample_clamp_indirect = 4
s.cycles.use_adaptive_sampling = True
s.cycles.adaptive_threshold = 0.027
s.render.resolution_x = 2560
s.render.resolution_y = 1440
s.render.resolution_percentage = int(os.environ.get("SIZE", "100"))
device = b.context.preferences.addons["cycles"].preferences
if sys.platform == "darwin" and os.environ.get("CPU") != "1":
    device.compute_device_type = "METAL"
    device.get_devices()
    for d in device.devices:
        d.use = d.type == "METAL"
    if any(d.use for d in device.devices):
        s.cycles.device = "GPU"
s.view_settings.view_transform = "AgX"
s.view_settings.look = "AgX - Medium High Contrast"
s.render.image_settings.file_format = "PNG"


def shoot(name, where, target, lens):
    if os.environ.get("SHOTS") and name not in os.environ["SHOTS"].split(","):
        return
    cam.location = where
    cam.rotation_euler = (
        (Vector(target) - Vector(where)).to_track_quat("-Z", "Y").to_euler()
    )
    cam.data.lens = lens
    cam.data.clip_end = 350
    s.render.filepath = os.path.join(output, name + ".png")
    b.ops.render.render(write_still=True)


for x, y in (
    floor.banks
    + floor.lounges
    + floor.dining
    + [
        (-12, -2.5),
        (12, -7.5),
    ]
):
    b.ops.object.light_add(type="AREA", location=(x, y, 2.52))
    l = b.context.object.data
    l.color = (1, 0.76, 0.53)
    l.energy = 52
    l.size = 2.46


def chair(x, y, z):
    leather = material("Charcoal", (0.022, 0.021, 0.017), 0.12, 0.52)
    shape(x, y, z + 0.48, 0.62, 0.56, 0.14, leather, r=0.069)
    shape(x, y + 0.24, z + 0.78, 0.65, 0.16, 0.68, leather, tilt=-0.15, r=0.078)
    for k in (-1, 1):
        shape(x + 0.305 * k, y, z + 0.6, 0.029, 0.052, 0.245, al)
        shape(x + 0.305 * k, y, z + 0.722, 0.073, 0.37, 0.056, leather, r=0.023)
    shape(x, y, z + 0.261, 0.09, 0.09, 0.42, al, cyl=True)
    for j in range(3):
        shape(x, y, z + 0.068, 0.7, 0.045, 0.04, char, spin=j * 2 * pi / 3)


chair(-1.93, -10.93, 0)


def divider():
    shape(-0.94, -11.19, 1.82, 0.12, 2.64, 3.64, wood)
    for i in range(38):
        shape(-1.022, -9.9 - i * 0.070, 1.82, 0.049, 0.038, 3.64, wood)
    for h in [0.66, 1.29, 1.90, 2.53]:
        shape(-1.195, -10.72, h, 0.34, 1.67, 0.04, wood)
        for j in range(4 + int(h * 2)):
            shape(
                -1.186,
                -11.21 + j * 0.056,
                h + 0.17,
                0.197,
                0.053,
                0.29 + cos(j * 3) * 0.035,
                [wood, cream, char][j % 3],
            )
        b.ops.object.light_add(type="AREA", location=(-1.235, -10.79, h - 0.056))
        l = b.context.object.data
        l.color = (1, 0.46, 0.13)
        l.energy = 7
        l.shape = "RECTANGLE"
        l.size = 0.08
        l.size_y = 1.45


divider()

if os.environ.get("BUILD_FLOOR"):
    from bake import bake

    bake(s, os.path.dirname(os.environ["BUILD_FLOOR"]))

b.ops.object.light_add(type="AREA", location=(-2, -10.54, 2.4))
l = b.context.object.data
l.color = (1, 0.76, 0.53)
l.energy = 7
l.size = 2.46


# Export only the new pieces. Use identical meshes and transforms for all views.
if not os.environ.get("SKIP_EXPORT"):
    contacts = [material(n, (0, 0, 0)) for n in ("Contact", "RoundContact")]
    for x, y, z, w, d, spin, cyl in footprints:
        b.ops.mesh.primitive_plane_add(
            size=2, location=(x, y, z + 0.0015), rotation=(0, 0, spin)
        )
        o = b.context.object
        o.scale = (w * 0.78, d * 0.78, 1)
        o.data.materials.append(contacts[int(cyl)])
        o.hide_render = True
    b.ops.object.select_all(action="DESELECT")
    for o in s.objects:
        if (
            o not in architecture
            and o.type == "MESH"
            and not o.data.materials[0].name in ("river", "avenue", "west", "rear")
        ):
            o.select_set(True)
    with tempfile.TemporaryDirectory() as work:
        path = os.path.join(work, "objects.glb")
        b.ops.export_scene.gltf(
            filepath=path, use_selection=True, export_apply=True, export_texcoords=True
        )
        subprocess.run(
            [
                "node_modules/.bin/gltfpack",
                "-i",
                path,
                "-o",
                "public/models/Objects.glb",
                "-cc",
                "-ce",
                "ext",
                "-vp",
                "16",
                "-vtf",
                "-km",
                "-mi",
                "-kv",
            ],
            check=True,
        )

# The light fixture and ceiling are omitted only from the cutaway.
if not os.environ.get("SHOTS") or "plan" in os.environ["SHOTS"].split(","):
    hidden = [
        o
        for o in s.objects
        if o.name.startswith(("Светильники", "Wi-Fi"))
        or (
            o.type == "MESH"
            and o.data.materials[0].name in ("river", "avenue", "west", "rear")
        )
    ]
    for o in hidden:
        o.hide_render = True
    s.render.film_transparent = True
    s.render.image_settings.color_mode = "RGBA"
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 42
    s.render.resolution_x = 2048
    s.render.resolution_y = 1600
    shoot("plan", (-13, -40, 42), (0, 0, 0.7), 30)
    for o in hidden:
        o.hide_render = False
    s.render.film_transparent = False
    cam.data.type = "PERSP"
    s.render.resolution_x = 2560
    s.render.resolution_y = 1440

interior = set(s.objects)
shape(0, 0, 3.713, 32, 31, 0.14, material("Concrete", (0.36, 0.34, 0.30)))
for i in range(-23, 24):
    shape(i * 0.66, 0, 3.633, 0.019, 31, 0.023, char, r=0)
studio_roof = set(s.objects) - interior
screen = b.data.materials["Retina"].node_tree
photo = screen.nodes.new("ShaderNodeTexImage")
photo.image = b.data.images.load(os.path.abspath("public/views/night.webp"))
p = screen.nodes["Principled BSDF"]
screen.links.new(photo.outputs[0], p.inputs["Emission Color"])
p.inputs["Emission Strength"].default_value = 0.82

shoot("view", (-2.76, -9.29, 1.60), (-1.47, -11.75, 1.41), 23)
front.scale = (102, 57.4, 1)
front.location = (10, -91, -6.4)
s.view_settings.exposure = 0.62
shoot("hall", (-7.89, -0.92, 1.43), (0.21, -6.83, 1.32), 24)
s.view_settings.exposure = 0
shoot("study", (-9.45, -1.05, 1.45), (-12.26, -2.95, 1.23), 23)
shoot("meeting", (9.39, -9.34, 1.45), (12.16, -7.35, 1.32), 23)

# Radiance reference for polished surfaces and glazing.
cam.data.type = "PANO"
cam.data.panorama_type = "EQUIRECTANGULAR"
s.render.resolution_x = 2048
s.render.resolution_y = 1024
shoot("reflections", (0, -2, 1.55), (1, -2, 1.55), 24)

if os.environ.get("BUILD_FLOOR") or os.environ.get("SHOTS") in ("irradiance", "night"):
    from pathlib import Path

    from irradiance import bake as bake_irradiance

    for obj in studio_roof:
        obj.hide_render = True
    target = Path("public/models") if os.environ.get("BUILD_FLOOR") else Path(output)
    bake_irradiance(
        s, cam, sun, world, floor, target, night_only=os.environ.get("SHOTS") == "night"
    )
