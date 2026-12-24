"""Desk accessories shared by the Cycles photographs and the WebGL tour.
Blender's +Y is the negative Z axis in the exported glTF.
"""

from math import cos, pi, sin

import bpy as b


def furnish(shape, material, wood, al, char, cream, brass, footprints):
    black = material("Keycaps", (0.009, 0.010, 0.012), 0.08, 0.45)
    silver = material("Silver", (0.56, 0.58, 0.60), 0.68, 0.28)
    paper = material("Paper", (0.76, 0.71, 0.61), 0, 0.8)
    leather = material("Leather", (0.032, 0.027, 0.02), 0.04, 0.54)
    coffee = material("Coffee", (0.038, 0.012, 0.004), 0, 0.13)
    screen = material("Retina", (0.018, 0.04, 0.055), 0.09, 0.16)
    green = material("Linen", (0.07, 0.13, 0.099), 0, 0.85)

    def keys(x, y, z, side, mat):
        vertices, faces = [], []
        for row in range(6):
            for col in range(15):
                if row == 5 and col in (5, 6, 7, 8, 9):
                    continue
                span = 6 if row == 5 and col == 4 else 1
                u = x + (col - 7 + (span - 1) * 0.5) * 0.019
                v = y + side * (row - 2.5) * 0.018
                w = span * 0.0095 - 0.0011
                i = len(vertices)
                for h in (0, 0.002):
                    for a, c in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                        vertices.append((u + a * w, v + c * 0.0078, z + h))
                faces.append(tuple(range(i + 4, i + 8)))
                for a in range(4):
                    j, k = i + a, i + (a + 1) % 4
                    faces.append((j, k, k + 4, j + 4))
        mesh = b.data.meshes.new("Keys")
        mesh.from_pydata(vertices, [], faces)
        # Use a common legends texture with the top row furthest from each chair.
        uv = mesh.uv_layers.new()
        for loop in mesh.loops:
            a, c, _ = vertices[loop.vertex_index]
            uv.data[loop.index].uv = (
                0.5 - side * (a - x) / (0.019 * 15),
                0.5 - side * (c - y) / (0.018 * 6),
            )
        mesh.materials.append(mat)
        b.context.collection.objects.link(b.data.objects.new("Keys", mesh))

    def panel(x, y, z, w, h, side, tilt):
        # Local U points to the right of the person using the computer.
        b.ops.mesh.primitive_plane_add(
            size=2,
            location=(x, y, z),
            rotation=(pi / 2 - tilt, 0, pi if side > 0 else 0),
        )
        o = b.context.object
        o.scale = (w / 2, h / 2, 1)
        o.data.materials.append(screen)

    def laptop(x, y, side, top=0.785):
        # The hinge always sits on the edge away from the chair.
        shape(x, y, top + 0.007, 0.347, 0.236, 0.014, al, r=0.006)
        shape(x, y - side * 0.04, top + 0.014, 0.29, 0.112, 0.001, char, r=0.0004)
        keys(x, y - side * 0.04, top + 0.0145, side, black)
        shape(x, y + side * 0.063, top + 0.014, 0.135, 0.081, 0.0006, silver, r=0.00025)
        tilt = 0.215
        length = 0.218
        hinge = y - side * 0.114
        cy = hinge - side * sin(tilt) * length / 2
        cz = top + 0.012 + cos(tilt) * length / 2
        shape(x, cy, cz, 0.347, 0.008, length, al, tilt * side, r=0.0038)
        shape(
            x,
            cy + side * 0.004,
            cz + 0.001,
            0.344,
            0.0015,
            length - 0.003,
            char,
            tilt * side,
            r=0.00068,
        )
        # Give the active glass a millimetre of clearance after mesh quantization.
        panel(x, cy + side * 0.0062, cz + 0.003, 0.333, 0.196, side, tilt)

    def mug(x, y, z=0.785):
        footprints.append((x, y, z, 0.14, 0.14, 0, True))

        # Revolve a continuous porcelain profile from foot to rolled lip.
        # The coffee sits inside the rim instead of on top of a solid cylinder.
        def porcelain(profile):
            vertices, faces = [], []
            for row, (radius, h) in enumerate(profile):
                for i in range(40):
                    a = 2 * pi * i / 40
                    vertices.append((radius * cos(a), radius * sin(a), h))
                    if row:
                        u, v = (row - 1) * 40 + i, (row - 1) * 40 + (i + 1) % 40
                        faces.append((u, v, v + 40, u + 40))
            mesh = b.data.meshes.new("Ceramic")
            mesh.from_pydata(vertices, [], faces)
            mesh.materials.append(cream)
            for face in mesh.polygons:
                face.use_smooth = True
            cup = b.data.objects.new("Ceramic", mesh)
            cup.location = (x, y, z)
            b.context.collection.objects.link(cup)

        porcelain(
            [
                (0, 0.001),
                (0.038, 0.001),
                (0.063, 0.009),
                (0.070, 0.014),
                (0.069, 0.016),
                (0.065, 0.016),
                (0.046, 0.008),
                (0.032, 0.006),
                (0, 0.006),
            ]
        )
        porcelain(
            [
                (0, 0.006),
                (0.025, 0.006),
                (0.026, 0.009),
                (0.026, 0.013),
                (0.032, 0.017),
                (0.039, 0.031),
                (0.042, 0.057),
                (0.043, 0.090),
                (0.042, 0.093),
                (0.040, 0.093),
                (0.039, 0.091),
                (0.038, 0.067),
            ]
        )
        shape(x, y, z + 0.082, 0.078, 0.078, 0.002, coffee, r=0, cyl=True)
        b.ops.mesh.primitive_torus_add(
            location=(x - 0.046, y, z + 0.056),
            rotation=(pi / 2, 0, 0),
            major_segments=36,
            minor_segments=10,
            major_radius=0.022,
            minor_radius=0.0045,
        )
        handle = b.context.object
        handle.data.materials.append(cream)
        for face in handle.data.polygons:
            face.use_smooth = True

    def book(x, y, z, cover, angle=0):
        shape(x, y, z + 0.015, 0.238, 0.172, 0.028, cover, spin=angle)
        shape(x, y - 0.003, z + 0.015, 0.233, 0.171, 0.021, paper, spin=angle, r=0.001)

    for x in (-5.46, 0, 5.46):
        for y in (-4.7, 1.35):
            for side in (-1, 1):
                laptop(x + side * 1.4, y + side * 0.448, side)
                mug(x + side * 1.055, y + side * 0.435)
            book(x - 0.1, y - 0.42, 0.785, green, 0.08)
            book(x + 0.15, y + 0.43, 0.785, leather, -0.12)
            book(x + 0.145, y + 0.43, 0.815, cream, 0.08)
    laptop(-12.7, -2.055, 1)
    mug(-12.35, -2.065)
    book(-11.25, -2.08, 0.785, green, 0.1)
    # The four meeting-room outlets occupy the centre line y=-7.50.
    laptop(11.18, -7.17, 1)
    for x, y in [(11.56, -7.19), (12.47, -7.81), (12.65, -7.18)]:
        mug(x, y)
    book(11.98, -7.883, 0.785, green, -0.1)
    book(12.05, -7.15, 0.785, leather, 0.05)

    # Curved facade desk. The armchair is on the +Y side.
    shape(-2, -11.68, 0.762, 1.98, 0.83, 0.076, wood, r=0.025)
    for side in (-1, 1):
        shape(-2 + side * 0.895, -11.68, 0.37, 0.10, 0.72, 0.74, wood)
    laptop(-1.93, -11.60, 1, 0.80)
    mug(-2.27, -11.56, 0.80)
    for i, mat in enumerate((char, cream, wood)):
        book(-2.65, -11.54, 0.8 + i * 0.03, mat, 0.19 - i * 0.095)

    # Breakfast tables and the coffee station use the same porcelain service.
    for i, (x, y) in enumerate(
        [(-13.14, 7.63), (-13.14, 10.96), (-9.53, 10.96), (-6.11, 10.96)]
    ):
        mug(x - 0.20, y + 0.1, 0.79)
        if i % 2:
            mug(x + 0.22, y - 0.16, 0.79)
        else:
            book(x + 0.14, y - 0.06, 0.79, green, -0.35)
    for j in range(3):
        shape(
            -7.07 + j * 0.205,
            13.65,
            1.095,
            0.167,
            0.167,
            0.24,
            cream,
            cyl=True,
            r=0.012,
        )
        shape(-7.07 + j * 0.205, 13.65, 1.222, 0.169, 0.169, 0.022, wood, cyl=True)
        shape(-7.07 + j * 0.205, 13.65, 1.24, 0.034, 0.034, 0.015, brass, cyl=True)
    shape(-6, 13.19, 1.42, 0.51, 0.024, 0.094, al)
    for j in range(4):
        shape(-6.134 + 0.088 * j, 13.172, 1.42, 0.045, 0.009, 0.031, char, r=0.004)

    # 24-inch silver iMac. Screen and keyboard face the receptionist at -6.03.
    x, y, z = -10.52, -6.99, 1.023
    shape(x, y, z + 0.004, 0.135, 0.147, 0.008, silver, r=0.003)
    shape(x, y - 0.039, z + 0.103, 0.115, 0.013, 0.205, silver, tilt=-0.235, r=0.005)
    shape(x, y - 0.027, z + 0.201, 0.092, 0.057, 0.032, silver, r=0.009)
    shape(x, y, z + 0.268, 0.547, 0.018, 0.378, silver, r=0.008)
    shape(x, y + 0.009, z + 0.292, 0.542, 0.003, 0.323, cream, r=0.001)
    panel(x, y + 0.011, z + 0.292, 0.519, 0.293, 1, 0)
    shape(x, y + 0.011, z + 0.446, 0.005, 0.002, 0.005, char, r=0.0009)
    shape(x, y + 0.211, z + 0.005, 0.293, 0.115, 0.01, silver)
    keys(x, y + 0.211, z + 0.01, 1, paper)
    shape(x - 0.212, y + 0.211, z + 0.011, 0.059, 0.11, 0.022, cream, r=0.01)
    # Use the Apple glyph installed on macOS, with a plain case elsewhere.
    import os

    font = "/System/Library/Fonts/Helvetica.ttc"
    if os.path.isfile(font):
        b.ops.object.text_add(
            location=(x, y - 0.0095, z + 0.285), rotation=(pi / 2, 0, 0)
        )
        o = b.context.object
        f = o.data
        f.font = b.data.fonts.load(font)
        f.body = "\uf8ff"
        f.size = 0.095
        f.align_x = "CENTER"
        f.align_y = "CENTER"
        f.materials.append(char)
        b.ops.object.convert(target="MESH")
