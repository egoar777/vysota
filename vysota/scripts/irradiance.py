"""Bake linear irradiance / pi for the floor, ceiling, worktops and plaster walls of Floor24."""

from math import pi

import bpy
import numpy as np
from mathutils import Vector


def bake(scene, camera, sun, world, floor, output, night_only=False):
    # The upper slab ends at the glass, including the curved facade.
    mesh = bpy.data.meshes.new("Upper slab")
    mesh.from_pydata([(x, y, 3.64) for x, y in floor.P], [], [tuple(range(floor.N))])
    scene.collection.objects.link(bpy.data.objects.new("Upper slab", mesh))
    mesh.materials.append(bpy.data.materials["Chalk"])
    for x, y in [(-10.52, -6.91), (-7.96, -9.48), (3.36, -8.51)] + [
        (13.38, y + 0.85) for y in floor.calls
    ]:
        bpy.ops.object.light_add(type="AREA", location=(x, y, 2.19))
        lamp = bpy.context.object.data
        lamp.energy = 32
        lamp.color = (1, 0.76, 0.53)
        lamp.size = 0.55

    # A white camera-only receiver records the light at each height. Secondary
    # rays still see the original surfaces, including their colour and finish.
    bpy.ops.mesh.primitive_plane_add(size=32)
    receiver = bpy.context.object
    receiver.visible_shadow = False
    receiver.visible_diffuse = False
    receiver.visible_glossy = False
    receiver.visible_transmission = False
    white = bpy.data.materials.new("Irradiance")
    white.use_nodes = True
    tree = white.node_tree
    diffuse = tree.nodes.new("ShaderNodeBsdfDiffuse")
    diffuse.inputs[0].default_value = (1, 1, 1, 1)
    tree.links.new(diffuse.outputs[0], tree.nodes["Material Output"].inputs[0])
    receiver.data.materials.append(white)
    for obj in scene.objects:
        if obj != receiver and obj.type == "MESH":
            obj.visible_camera = False
            if obj.get("slidingDoor"):
                obj.hide_render = True
    world.inputs[0].default_value = (0.65, 0.79, 1, 1)
    world.inputs[1].default_value = 1.05
    # Match the two warm directional sources in office.js. Reflected light
    # from the opposite facade reaches the rooms facing away from the key.
    sun.rotation_euler = (
        Vector((-0.92, 0.62, -0.46)).to_track_quat("-Z", "Y").to_euler()
    )
    sun.data.color = (1, 0.70, 0.43)
    sun.data.energy = 6.4
    sun.data.angle = 0.046
    fill = sun.copy()
    fill.data = sun.data.copy()
    scene.collection.objects.link(fill)
    fill.rotation_euler = Vector((1, -0.45, -0.42)).to_track_quat("-Z", "Y").to_euler()
    fill.data.energy = 5.1
    fill.data.angle = 0.062
    scene.render.use_persistent_data = True
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = -2
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.quality = 97
    scene.render.image_settings.color_mode = "RGB"
    scene.cycles.max_bounces = 4
    scene.cycles.adaptive_threshold = 0.05
    camera.data.type = "ORTHO"
    camera.data.clip_start = 0.001
    if not night_only:
        render_maps(scene, camera, receiver, output)

    # Keep the same receivers and UV coordinates, but remove every daylight
    # source, including the emissive backplates beyond the glass.
    sun.hide_render = fill.hide_render = True
    world.inputs[0].default_value = (0.25, 0.43, 1, 1)
    world.inputs[1].default_value = 0.075
    for obj in scene.objects:
        if (
            obj.type == "MESH"
            and obj.active_material
            and obj.active_material.name in ("river", "avenue", "west", "rear")
        ):
            obj.hide_render = True
        if obj.type == "LIGHT" and obj.data.type == "AREA":
            obj.data.energy *= 1.35
    diffuser = bpy.data.materials["Diffuser"].node_tree.nodes["Principled BSDF"]
    diffuser.inputs["Emission Strength"].default_value = 10
    diffuser.inputs["Emission Color"].default_value = (1, 0.71, 0.43, 1)
    render_maps(scene, camera, receiver, output, night=True)


def render_maps(scene, camera, receiver, output, night=False):
    suffix = "-night" if night else ""
    camera.data.ortho_scale = 32
    # The softer penumbrae of the room lights need fewer texels.
    for name, height, size in [
        ("ground", 0.021, 1536 if night else 3072),
        ("ceiling", 3.615, 768 if night else 1024),
        ("desks", 0.788, 1536 if night else 3072),
    ]:
        ceiling = name == "ceiling"
        receiver.location = (0, 0, height)
        receiver.rotation_euler = (pi if ceiling else 0, 0, 0)
        camera.location = (0, 0, height + (-0.01 if ceiling else 0.01))
        camera.rotation_euler = receiver.rotation_euler
        scene.render.resolution_x = scene.render.resolution_y = size
        scene.render.filepath = str(output / (name + suffix + ".webp"))
        bpy.ops.render.render(write_still=True)

    # Stack eight six-metre elevations. The camera and receiver are just
    # inside each wall, so furniture still casts shadows on the plaster.
    w, h = (384, 240) if night else (768, 480)
    scene.render.resolution_x, scene.render.resolution_y = w, h
    camera.data.ortho_scale = 6.1
    atlas = np.zeros((8, h, w, 4), dtype=np.float32)
    walls = [
        (-12, -4.93, 1),
        (12, -5.07, -1),
        (-12, -0.07, -1),
        (-12, 5.67, 1),
        (12, 5.67, 1),
        (13, 5.53, -1),
        (13, 5.53 - 10.6 / 3, -1),
        (13, 5.53 - 2 * 10.6 / 3, -1),
    ]
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_depth = "16"
    import tempfile

    with tempfile.TemporaryDirectory() as work:
        for i, (x, y, side) in enumerate(walls):
            receiver.rotation_euler = (pi / 2, 0, pi if side > 0 else 0)
            camera.rotation_euler = receiver.rotation_euler
            receiver.location = (x, y + side * 0.005, 1.82)
            camera.location = (x, y + side * 0.025, 1.82)
            scene.render.filepath = work + "/wall.exr"
            bpy.ops.render.render(write_still=True)
            image = bpy.data.images.load(scene.render.filepath)
            image.pixels.foreach_get(atlas[i].ravel())
            bpy.data.images.remove(image)
            if side > 0:
                atlas[i] = atlas[i, :, ::-1].copy()
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.color_depth = "8"
    image = bpy.data.images.new(
        "Walls", width=w, height=h * len(walls), float_buffer=True
    )
    image.pixels.foreach_set(atlas.ravel())
    image.save_render(filepath=str(output / ("walls" + suffix + ".webp")), scene=scene)
