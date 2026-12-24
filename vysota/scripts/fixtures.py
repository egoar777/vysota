"""Blender mesh primitives and textures adapted from RoyalPlaza/Walk24.
Coordinates are in metres, with positive Y towards the kitchen.
"""

import random
from math import atan2, copysign, cos, hypot, pi, sin
from pathlib import Path

import bpy as b
import numpy as np

s = b.context.scene
path = Path(__file__).resolve().parent / "assets"
random.seed(8)
M = []


def mat(name, c, m=0.3, r=0.33):
    a = b.data.materials.new(name)
    a.use_nodes = True
    p = a.node_tree.nodes.get("Principled BSDF")
    a.diffuse_color = (*c, 1)
    p.inputs["Base Color"].default_value = a.diffuse_color
    p.inputs["Metallic"].default_value = m
    p.inputs["Roughness"].default_value = r
    M.append(a)


mat("Pearl", (0.68, 0.72, 0.76))
mat("Aluminium", (0.26, 0.32, 0.4), 0.6)
mat("Basalt", (0.034, 0.045, 0.065))
mat("Steel", (0.43, 0.5, 0.56), 0.75)
mat("Champagne", (0.81, 0.46, 0.115), 0.58)
mat("Ruby", (0.58, 0.025, 0.02))
mat("Spandrel", (0.17, 0.26, 0.36))
for i in range(7):
    k = 0.75 + i * 0.08
    mat(f"Vision {i}", (0.047 * k, 0.156 * k, 0.32 * k), 0.52, 0.19)
V = []
F = []
I = []
blade_uv = {}


def flush(name):
    mesh = b.data.meshes.new(name)
    mesh.from_pydata(V, [], F)
    ids = sorted(set(I))
    for i in ids:
        mesh.materials.append(M[i])
    mesh.polygons.foreach_set("material_index", [ids.index(i) for i in I])
    mesh.update()
    o = b.data.objects.new(name, mesh)
    s.collection.objects.link(o)
    uv(o)
    blade_uv.clear()
    V.clear()
    F.clear()
    I.clear()


def box(x, y, z, w, d, h, i=0, a=0, slope=0):
    n = len(V)
    c = cos(a)
    t = sin(a)
    for l in (0, h):
        for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            U = u * w / 2
            W = v * d / 2
            V.append((x + c * U - t * W, y + t * U + c * W, z + l + slope * U))
    for f in [
        (3, 2, 1, 0),
        (4, 5, 6, 7),
        (0, 1, 5, 4),
        (1, 2, 6, 5),
        (2, 3, 7, 6),
        (3, 0, 4, 7),
    ]:
        F.append(tuple(n + j for j in f))
        I.append(i)


for n, c in [
    ("Oak", (0.64, 0.39, 0.19)),
    ("Chalk", (0.86, 0.82, 0.72)),
    ("Ink", (0.021, 0.034, 0.04)),
    ("Lagoon", (0.024, 0.23, 0.22)),
    ("Clay", (0.72, 0.19, 0.075)),
    ("Sage", (0.31, 0.47, 0.38)),
    ("Felt", (0.28, 0.34, 0.36)),
    ("Leaf", (0.077, 0.34, 0.114)),
    ("Display", (0.045, 0.21, 0.34)),
    ("Glass", (0.31, 0.68, 0.78)),
]:
    mat(n, c, 0, 0.53)
M[23].node_tree.nodes.get("Principled BSDF").inputs["Alpha"].default_value = 0.21
M[23].diffuse_color = (0.31, 0.68, 0.78, 0.21)


def cyl(x, y, z, r, h, i):
    n = len(V)
    N = 36
    for t in (z, z + h):
        for j in range(N):
            V.append((x + r * cos(j * pi / 18), y + r * sin(j * pi / 18), t))
    F.extend([tuple(range(n + N - 1, n - 1, -1)), tuple(range(n + N, n + 2 * N))])
    I.extend([i, i])
    for j in range(N):
        u = n + j
        v = n + (j + 1) % N
        F.append((u, v, v + N, u + N))
        I.append(i)


def plant(x, y):
    soft(x, y, 0.009, 0.57, 0.57, 0.48, 15, r=0.285, b=0.024)
    cyl(x, y, 0.48, 0.287, 0.042, 14)
    cyl(x, y, 0.522, 0.268, 0.012, SOIL)
    for j in range(24):
        a = j * 2.4 + random.uniform(-0.2, 0.2)
        h = random.uniform(0.39, 1.16)
        d = 0.71 - 0.43 * h
        arch = 0.59 - 0.29 * h
        twist = random.uniform(-0.64, 0.64)
        breadth = random.uniform(0.058, 0.103)
        for k in range(13):
            t = k / 12
            r = 0.043 + d * t**1.65
            w = 0.002 + breadth * sin(pi * t**1.65) ** 0.77
            for l in (-1, -0.48, 0, 0.48, 1):
                u = l * w
                v = r + abs(u) * 0.28
                curl = u * twist * t + w * abs(l) * (0.32 - t)
                blade_uv[len(V)] = (0.5 + l * 0.5, t)
                V.append(
                    (
                        x + v * cos(a) - u * sin(a),
                        y + v * sin(a) + u * cos(a),
                        0.53 + h * (t + arch * sin(pi * t)) + curl,
                    )
                )
            if k:
                for m in range(4):
                    u = len(V) - 10 + m
                    F.append((u, u + 1, u + 6, u + 5))
                    I.append(21)


def line(p, q, z, d, h, i):
    x, y = p
    u, v = q
    box((x + u) / 2, (y + v) / 2, z, hypot(u - x, v - y), d, h, i, atan2(v - y, u - x))


def soft(x, y, z, w, d, h, i, a=0, r=0.12, b=0.018):
    r = min(r, w * 0.499, d * 0.499)
    b = min(b, h * 0.475, r * 0.93)
    L = 9
    n = len(V)
    N = 4 * L
    rows = []
    for t in range(5):
        ang = t * pi / 8
        rows.append((b * (1 - cos(ang)), b * (1 - sin(ang))))
    rows += [(h - v, q) for v, q in reversed(rows)]
    for Z, q in rows:
        for j in range(4):
            for k in range(L):
                ang = (j + k / (L - 1)) * pi / 2
                u = (w / 2 - r) * (1 if j in [0, 3] else -1) + (r - q) * cos(ang)
                v = (d / 2 - r) * (1 if j < 2 else -1) + (r - q) * sin(ang)
                V.append(
                    (x + u * cos(a) - v * sin(a), y + u * sin(a) + v * cos(a), z + Z)
                )
    for k in range(len(rows) - 1):
        for j in range(N):
            u = n + k * N + j
            v = n + k * N + (j + 1) % N
            F.append((u, v, v + N, u + N))
            I.append(i)
    F.extend([tuple(reversed(range(n, n + N))), tuple(range(len(V) - N, len(V)))])
    I.extend([i, i])


def dining_chair(x, y, angle):
    """Bent oak back, upholstered seat and four tapered legs facing local +Y."""
    start = len(V)
    oak, clay = 14, 18
    soft(0, 0, 0.398, 0.466, 0.44, 0.037, oak, r=0.11, b=0.011)
    soft(0, 0.006, 0.432, 0.451, 0.415, 0.049, clay, r=0.109, b=0.022)
    for side in (-1, 1):
        for end in (-1, 1):
            leg = len(V)
            cyl(0, 0, 0, 0.022, 0.413, oak)
            for i in range(leg, len(V)):
                u, v, h = V[i]
                t = h / 0.413
                radius = 0.69 + 0.31 * t
                V[i] = (
                    side * (0.214 - 0.054 * t) + u * radius,
                    end * (0.202 - 0.056 * t) + v * radius,
                    h,
                )
        post = len(V)
        cyl(side * 0.167, -0.193, 0.407, 0.017, 0.364, oak)
        for i in range(post, len(V)):
            u, v, h = V[i]
            V[i] = (u, v - 0.10 * (h - 0.407), h)

    # Curve the back around the seat and rake it gently away from the table.
    back = len(V)
    segments = 32
    for j in range(segments + 1):
        u = 0.244 * (2 * j / segments - 1)
        rounding = 0.027 * (abs(u) / 0.244) ** 16
        for depth, height in [
            (-0.014, 0.665 + rounding),
            (0.014, 0.665 + rounding),
            (0.014, 0.826 - rounding),
            (-0.014, 0.826 - rounding),
        ]:
            v = depth - 0.263 + 1.24 * u * u - 0.10 * (height - 0.74)
            V.append((u, v, height - 0.29 * u * u))
        if j:
            row = back + 4 * (j - 1)
            for k in range(4):
                first, second = row + k, row + (k + 1) % 4
                F.append((first, second, second + 4, first + 4))
                I.append(oak)
    F.extend([tuple(reversed(range(back, back + 4))), tuple(range(len(V) - 4, len(V)))])
    I.extend([oak, oak])
    c, s = cos(angle), sin(angle)
    for i in range(start, len(V)):
        u, v, h = V[i]
        V[i] = (x + c * u - s * v, y + s * u + c * v, h)


def caster(x, y, a):
    # Twin wheels on an axle perpendicular to each spoke.
    n = len(V)
    for v, radius in [
        (-0.026, 0.023),
        (-0.023, 0.031),
        (-0.004, 0.031),
        (0, 0.021),
        (0.004, 0.031),
        (0.023, 0.031),
        (0.026, 0.023),
    ]:
        for j in range(16):
            u = radius * cos(j * pi / 8)
            V.append(
                (
                    x + u * cos(a) - v * sin(a),
                    y + u * sin(a) + v * cos(a),
                    0.044 + radius * sin(j * pi / 8),
                )
            )
    for k in range(6):
        for j in range(16):
            u = n + 16 * k + j
            v = n + 16 * k + (j + 1) % 16
            F.append((u, u + 16, v + 16, v))
            I.append(16)
    F.extend([tuple(range(n, n + 16)), tuple(reversed(range(n + 96, n + 112)))])
    I.extend([16, 16])


def chair(x, y, a=0, i=17):
    for k in range(5):
        r = k * 2 * pi / 5 + a
        px, py = x + 0.255 * cos(r), y + 0.255 * sin(r)
        caster(px, py, r)
        cyl(px, py, 0.058, 0.015, 0.039, 3)
        box(
            x + 0.145 * cos(r),
            y + 0.145 * sin(r),
            0.085,
            0.26,
            0.039,
            0.035,
            16,
            r,
            -0.078,
        )
    cyl(x, y, 0.081, 0.067, 0.042, 3)
    cyl(x, y, 0.09, 0.048, 0.36, 16)

    def loft(rows, idx):
        n = len(V)
        N = 44
        for z, w, d, v0, bend in rows:
            for j in range(N):
                r = j * 2 * pi / N
                u = w * copysign(abs(cos(r)) ** 0.45, cos(r))
                v = v0 + d * copysign(abs(sin(r)) ** 0.45, sin(r)) + bend * u * u
                V.append((x + u * cos(a) - v * sin(a), y + u * sin(a) + v * cos(a), z))
        for k in range(len(rows) - 1):
            for j in range(N):
                u = n + k * N + j
                v = n + k * N + (j + 1) % N
                F.append((u, v, v + N, u + N))
                I.append(idx)
        F.extend([tuple(reversed(range(n, n + N))), tuple(range(len(V) - N, len(V)))])
        I.extend([idx, idx])

    loft(
        [
            (0.396, 0.18, 0.17, 0, 0),
            (0.435, 0.234, 0.222, 0, 0),
            (0.446, 0.239, 0.23, 0, 0),
        ],
        16,
    )
    loft(
        [
            (0.444, 0.226, 0.221, 0, 0),
            (0.462, 0.245, 0.242, 0, 0),
            (0.489, 0.246, 0.243, 0, 0),
            (0.506, 0.246, 0.243, 0, 0),
            (0.523, 0.243, 0.240, 0, 0),
            (0.533, 0.235, 0.234, 0, 0),
            (0.547, 0.193, 0.196, 0, 0),
        ],
        i,
    )
    trim = RUST_SEAM if i == 18 else GREEN_SEAM
    loft(
        [
            (0.48, 0.247, 0.244, 0, 0),
            (0.482, 0.248, 0.245, 0, 0),
            (0.485, 0.247, 0.244, 0, 0),
        ],
        trim,
    )
    back = [
        (0.504, 0.166, 0.019, -0.25, 0.85),
        (0.518, 0.20, 0.032, -0.25, 0.85),
        (0.546, 0.219, 0.039, -0.25, 0.84),
        (0.597, 0.228, 0.045, -0.245, 0.84),
        (0.69, 0.235, 0.052, -0.238, 0.84),
        (0.76, 0.239, 0.051, -0.244, 0.85),
        (0.85, 0.241, 0.046, -0.263, 0.86),
        (0.95, 0.241, 0.045, -0.287, 0.87),
        (1.01, 0.236, 0.043, -0.296, 0.89),
        (1.043, 0.224, 0.04, -0.30, 0.9),
        (1.063, 0.204, 0.033, -0.30, 0.9),
        (1.072, 0.178, 0.016, -0.30, 0.9),
    ]
    loft(back, i)
    # Piping follows the outside of the backrest, including both shoulders.
    cord = []
    for side in (-1, 1):
        for z, w, d, offset, bend in back if side < 0 else reversed(back):
            u = side * w * cos(3 * pi / 22) ** 0.45
            cord.append((u, offset - d * sin(3 * pi / 22) ** 0.45 + bend * u * u, z))
    for j in range(1, 16):
        u = -0.178 * copysign(
            abs(cos((3 + j) * pi / 22)) ** 0.45, cos((3 + j) * pi / 22)
        )
        cord.insert(len(back) + j - 1, (u, -0.312 + 0.9 * u * u, 1.072))
    start = len(V)
    for j, (u, v, z) in enumerate(cord):
        prev, nxt = cord[j - 1], cord[(j + 1) % len(cord)]
        ang = atan2(nxt[2] - prev[2], nxt[0] - prev[0])
        for k in range(6):
            r = 0.0026 * cos(k * pi / 3)
            U, W = u - r * sin(ang), v + 0.0026 * sin(k * pi / 3)
            V.append(
                (
                    x + U * cos(a) - W * sin(a),
                    y + U * sin(a) + W * cos(a),
                    z + r * cos(ang),
                )
            )
            b0 = start + j * 6
            b1 = start + ((j + 1) % len(cord)) * 6
            l = (k + 1) % 6
            F.append((b0 + k, b0 + l, b1 + l, b1 + k))
            I.append(trim)
    for t in [-1, 1]:

        def arm(u, v, z, w, d, h, idx):
            soft(
                x + u * cos(a) - v * sin(a),
                y + u * sin(a) + v * cos(a),
                z,
                w,
                d,
                h,
                idx,
                a,
            )

        arm(t * 0.254, 0, 0.46, 0.023, 0.052, 0.25, 3)
        arm(t * 0.254, 0, 0.698, 0.061, 0.274, 0.032, 16)
        arm(t * 0.23, 0, 0.45, 0.07, 0.07, 0.022, 16)
        arm(t * 0.083, -0.277, 0.404, 0.023, 0.03, 0.17, 16)


def desk(x, y, w, d):
    meeting = abs(d - 1.25) < 0.01
    soft(x, y, 0.722, w, d, 0.063, 14, 0, 0.61 if meeting else 0.245, 0.019)
    soft(x, y, 0.696, w - 0.12, d - 0.11, 0.028, 16, 0, 0.54 if meeting else 0.21, 0.01)
    if meeting:
        for t in [-1, 1]:
            cyl(x + t * w * 0.255, y, 0, 0.139, 0.7, 16)
            cyl(x + t * w * 0.255, y, 0, 0.28, 0.024, 3)
        return
    for u in [-1, 1]:
        for v in [-1, 1]:
            cyl(x + u * (w / 2 - 0.175), y + v * (d / 2 - 0.14), 0, 0.037, 0.705, 16)


def bank(x, y, n):
    desk(x, y, n * 1.4, 1.55)
    soft(x, y, 0.79, n * 1.4 - 0.14, 0.065, 0.285, DIVIDER, 0, 0.032, 0.029)
    for u in [-1, 1]:
        soft(
            x + u * (n * 0.7 - 0.21), y, 0.782, 0.069, 0.081, 0.102, 4, r=0.01, b=0.005
        )
    for k in range(1, n):
        box(x - n * 0.7 + k * 1.4, y, 0.785, 0.004, 1.54, 0.002, 16)
    for j in range(n):
        X = x + 1.4 * (j - (n - 1) / 2)
        for t in [-1, 1]:
            chair(X, y + t * 1.1, pi if t > 0 else 0)
            hub(X + 0.43 * t, y + t * 0.13)
    tray(x, y, n * 1.4)


def tray(x, y, w):
    box(x, y, 0.596, w - 0.24, 0.19, 0.04, 16)
    for u in [-1, 1]:
        box(x + u * (w / 2 - 0.16), y, 0.63, 0.038, 0.19, 0.09, 16)
    box(x, y, 0, 0.105, 0.1, 0.6, 1)


def hub(x, y):
    box(x, y, 0.785, 0.272, 0.106, 0.007, 16)
    box(x, y, 0.792, 0.258, 0.094, 0.003, 1)
    for u in [-0.086, -0.013]:
        cyl(x + u, y, 0.795, 0.032, 0.002, 16)
        cyl(x + u, y, 0.797, 0.026, 0.002, 15)
        for t in [-1, 1]:
            cyl(x + u + t * 0.0095, y, 0.799, 0.0028, 0.001, 16)
            box(x + u - 0.0, y + t * 0.022, 0.799, 0.008, 0.004, 0.001, 4)
    for t in [-1, 1]:
        box(x + 0.053, y + t * 0.013, 0.795, 0.029, 0.015, 0.002, 15)
        box(x + 0.053, y + t * 0.013, 0.797, 0.015, 0.006, 0.001, 16)
    box(x + 0.097, y, 0.795, 0.029, 0.031, 0.002, 16)
    box(x + 0.097, y, 0.797, 0.017, 0.014, 0.001, 22)
    for j in range(8):
        box(x + 0.09 + 0.002 * j, y - 0.004, 0.798, 0.001, 0.005, 0.001, 4)


def television(x, y, z, width, standby=False):
    height = width * 9 / 16
    box(x, y, z - height / 2 - 0.03, width + 0.06, 0.09, height + 0.06, 16)
    start = len(V)
    for u, v in [(-1, -1), (1, -1), (1, 1), (-1, 1)]:
        V.append((x + u * width / 2, y - 0.048, z + v * height / 2))
    F.append(tuple(range(start, start + 4)))
    I.append(STANDBY if standby else tv_material)


tv_material = len(M)
mat("PlazaTV", (1, 1, 1), 0, 0.28)
tv_nodes = M[tv_material].node_tree
screen = tv_nodes.nodes.new("ShaderNodeTexImage")
screen.image = b.data.images.load(str(path / "PlazaTV.png"))
screen.image.pack()
tv_nodes.links.new(
    screen.outputs[0], tv_nodes.nodes.get("Principled BSDF").inputs["Base Color"]
)


def sofa(x, y, a, i):
    def pad(u, v, z, w, d, h, c, r, b, tilt=0):
        soft(
            x + u * cos(a) - v * sin(a),
            y + u * sin(a) + v * cos(a),
            z,
            w,
            d,
            h,
            c,
            a + tilt,
            r,
            b,
        )

    pad(0, 0, 0.055, 2.35, 0.86, 0.16, 16, 0.39, 0.052)
    pad(0, 0, 0.13, 2.64, 1, 0.26, i, 0.49, 0.108)
    for t in [-1, 1]:
        pad(t * 0.535, 0.068, 0.335, 1.065, 0.773, 0.158, i, 0.155, 0.069)
        pad(t * 1.142, 0, 0.309, 0.37, 0.98, 0.374, i, 0.182, 0.129)
        pad(t * 0.526, -0.312, 0.407, 1.135, 0.3, 0.551, i, 0.144, 0.132, -t * 0.095)
        pad(t * 0.82, -0.091, 0.461, 0.37, 0.27, 0.39, 19, 0.126, 0.112, -t * 0.31)
    pad(0, -0.415, 0.26, 2.17, 0.23, 0.514, i, 0.112, 0.096)


def lounge_armchair(x, y, a):
    def pad(u, v, z, w, d, h, r, b, i=17):
        soft(
            x + u * cos(a) - v * sin(a),
            y + u * sin(a) + v * cos(a),
            z,
            w,
            d,
            h,
            i,
            a,
            r,
            b,
        )

    pad(0, 0, 0.023, 0.75, 0.72, 0.105, 0.25, 0.035, 16)
    pad(0, 0, 0.098, 0.98, 0.89, 0.24, 0.29, 0.097)
    pad(0, 0.085, 0.29, 0.665, 0.715, 0.17, 0.155, 0.078)
    for side in (-1, 1):
        pad(side * 0.403, 0.015, 0.25, 0.202, 0.846, 0.385, 0.101, 0.092)
    pad(0, -0.335, 0.235, 0.96, 0.26, 0.602, 0.13, 0.115)
    pad(0, -0.211, 0.419, 0.672, 0.206, 0.456, 0.102, 0.093)


mat("Diffuser", (1, 0.87, 0.61), 0, 0.38)
bs = M[-1].node_tree.nodes.get("Principled BSDF")
bs.inputs["Emission Color"].default_value = (1, 0.87, 0.67, 1)
bs.inputs["Emission Strength"].default_value = 4
# Surface scans are shared by all rooms and loaded once by Three.js.
# These linear albedos also drive diffuse bounce in the irradiance pass.
for idx, colour in [
    (14, (0.53, 0.28, 0.13)),
    (15, (0.66, 0.58, 0.49)),
    (17, (0.105, 0.18, 0.124)),
    (18, (0.46, 0.125, 0.043)),
    (19, (0.24, 0.32, 0.222)),
    (20, (0.16, 0.145, 0.13)),
]:
    p = M[idx].node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*colour, 1)
    p.inputs["Roughness"].default_value = 0.38 if idx == 14 else 0.79

DIVIDER, SOIL, RUST_SEAM, GREEN_SEAM = range(len(M), len(M) + 4)
mat("Oatmeal", (0.49, 0.405, 0.27), 0, 0.87)
mat("Soil", (0.057, 0.044, 0.017), 0, 0.98)
mat("RustPiping", (0.31, 0.073, 0.021), 0, 0.74)
mat("PinePiping", (0.059, 0.1, 0.069), 0, 0.77)


ACOUSTIC, LACQUER, STANDBY = range(len(M), len(M) + 3)
mat("Acoustic", (0.021, 0.124, 0.114), 0, 0.87)
mat("Lacquer", (0.062, 0.13, 0.106), 0, 0.34)
mat("Standby", (0.013, 0.014, 0.017), 0.28, 0.27)


def uv(obj):
    m = obj.data
    if not m.polygons:
        return

    def arr(seq, key, n, t):
        a = np.empty(len(seq) * n, dtype=t)
        seq.foreach_get(key, a)
        return a.reshape(-1, n)

    pos = arr(m.vertices, "co", 3, np.float32)
    ids = arr(m.loops, "vertex_index", 1, np.int32).ravel()
    norm = arr(m.polygons, "normal", 3, np.float32)
    axis = np.repeat(
        abs(norm).argmax(1), arr(m.polygons, "loop_total", 1, np.int32).ravel()
    )
    q = pos[ids]
    a = (
        np.stack(
            (
                np.where(axis == 0, q[:, 1], q[:, 0]),
                np.where(axis == 2, q[:, 1], q[:, 2]),
            ),
            1,
        )
        * 0.84
    )
    if blade_uv:
        # Keep the leaf midrib along U=.5 through bends and twists.
        for j, idx in enumerate(ids):
            if idx in blade_uv:
                a[j] = blade_uv[idx]
    if m.materials.get("Oak"):
        # Grain on tall slats and locker sides runs up the long edge.
        oak = m.materials.find("Oak")
        for face in m.polygons:
            if face.material_index != oak or len(face.vertices) != 4:
                continue
            loops = list(face.loop_indices)
            span = np.ptp(q[loops], axis=0)
            if span[2] > 0.32 and span[2] > max(span[:2]):
                a[loops] = a[loops, ::-1]
    if m.materials.get("PlazaTV"):
        for face in m.polygons:
            if m.materials[face.material_index].name == "PlazaTV":
                a[list(face.loop_indices)] = [(0, 0), (1, 0), (1, 1), (0, 1)]
    layer = m.uv_layers.new()
    layer.data.foreach_set("uv", a.astype("float32").ravel())
