"""Generate the cutaway and walkthrough architecture in Blender."""

from math import atan2, ceil, cos, dist, pi, sin

import bpy as b
from fixtures import (
    ACOUSTIC,
    LACQUER,
    F,
    I,
    V,
    bank,
    box,
    chair,
    cyl,
    desk,
    dining_chair,
    flush,
    hub,
    line,
    lounge_armchair,
    plant,
    sofa,
    soft,
    television,
    tray,
)

HEIGHT = 3.64
OAK, CHALK, INK, PINE, CLAY, SAGE, FELT, GLASS = 14, 15, 16, 17, 18, 19, 20, 23
arc = [(-2 + 10 * sin(j * pi / 24), -3 - 10 * cos(j * pi / 24)) for j in range(-6, 7)]
P = (
    [(-15, -10)]
    + arc
    + [
        (15, -10),
        (15, 8),
        (14.6, 8),
        (14.6, 14.5),
        (3.4, 14.5),
        (3.4, 13.7),
        (-3, 13.7),
        (-3, 14),
        (-15, 14),
    ]
)
N = len(P)
V.extend([(x, y, z) for z in [-0.16, 0] for x, y in P])
F.extend([tuple(reversed(range(N))), tuple(range(N, 2 * N))])
I.extend([1, 15])
for j, p in enumerate(P):
    k = (j + 1) % N
    F.append((j, k, k + N, j + N))
    I.append(1)
    q = P[k]
    m = ceil(dist(p, q) / 1.5)
    for l in range(m):
        box(
            *(p[t] + (q[t] - p[t]) * l / m for t in range(2)),
            0,
            0.087,
            0.17,
            3.64,
            1,
            a=atan2(q[1] - p[1], q[0] - p[0]),
        )
    for z, h, i in [(0, 0.38, 1), (0.38, 3.12, 23), (3.5, 0.14, 1)]:
        line(p, q, z, 0.042 if i == GLASS else 0.14, h, i)
    for z in (0.373, 3.475):
        line(p, q, z, 0.155, 0.027, INK)
flush("24 | Витражи и перекрытие")
# West lift lobby
box(-11.98, -7.5, 0, 5.85, 4.87, 0.018, FELT)
for y in [-9.91, -7.5]:
    box(-13.49, y, 0, 2.88, 0.115, 3.64, 1)
for y in [-8.705]:
    box(-13.5, y, 0.025, 2.59, 2.2, 0.09, 16)
    box(-13.5, y, 0.115, 2.47, 2.1, 0.03, 14)
    box(-14.76, y, 0.15, 0.05, 2.14, 2.44, 23)
    box(-14.65, y, 1.04, 0.05, 2.1, 0.055, 3)
    for t in [-1, 1]:
        box(-13.5, y + t * 1.07, 0.15, 2.55, 0.064, 2.44, 23)
        box(-12.07, y + t * 0.995, 0, 0.19, 0.4, 3.64, 15)
        box(-12.01, y + t * 0.752, 0, 0.17, 0.1, 2.43, 16)
        box(-12.045, y + t * 0.35, 0, 0.086, 0.687, 2.35, 3)
        box(-11.992, y + t * 0.35, 0.14, 0.026, 0.598, 2.09, 1)
    box(-12.07, y, 2.35, 0.2, 1.61, 1.29, 15)
    box(-11.954, y, 2.57, 0.05, 0.51, 0.28, 16)
    for center, segments in [(-0.095, "abdeg"), (0.095, "bcfg")]:
        for key, z in [("a", 2.797), ("g", 2.71), ("d", 2.623)]:
            if key in segments:
                box(-11.92, y + center, z, 0.02, 0.116, 0.016, 19)
        for key, u, z in [
            ("b", 0.052, 2.753),
            ("c", 0.052, 2.667),
            ("e", -0.052, 2.667),
            ("f", -0.052, 2.753),
        ]:
            if key in segments:
                box(-11.92, y + center + u, z, 0.02, 0.015, 0.087, 19)
    box(-11.84, y, 0.02, 0.23, 1.5, 0.015, 3)
box(-11.94, -7.5, 0.89, 0.1, 0.18, 0.47, 16)
for z in [1.01, 1.21]:
    box(-11.88, -7.5, z, 0.02, 0.079, 0.077, 4)
flush("24 • Панорамный лифт • западный фасад")
# Solid infill flush with the lift portal.
box(-13.46, -6.27, 0, 2.98, 2.41, 3.64, 15)
for k in range(24):
    box(-11.948, -7.37 + k * 0.096, 0.08, 0.048, 0.045, 3.48, 14)
television(-10.52, -5.12, 2.04, 1.97)


# L-shaped counter with a continuous oak top and a return facing the hall.
def counter_layer(z, h, inset, material):
    left, right = -11.94 + inset, -9.12 - inset
    front, back = -7.26 + inset, -5.95 - inset
    outline = [
        (left, front),
        (right, front),
        (right, back),
        (-9.78 + inset, back),
        (-9.78 + inset, -6.63 - inset),
        (left, -6.63 - inset),
    ]
    start = len(V)
    for height in [z, z + h]:
        V.extend((x, y, height) for x, y in outline)
    F.extend(
        [tuple(reversed(range(start, start + 6))), tuple(range(start + 6, start + 12))]
    )
    I.extend([material, material])
    for k in range(6):
        u = start + k
        v = start + (k + 1) % 6
        F.append((u, v, v + 6, u + 6))
        I.append(material)


counter_layer(0.018, 0.09, 0.09, 16)
counter_layer(0.108, 0.85, 0.047, 17)
counter_layer(0.958, 0.065, 0, 14)
for k in range(43):
    box(-11.84 + k * 0.062, -7.217, 0.13, 0.031, 0.034, 0.80, 14)
for k in range(19):
    box(-9.164, -7.16 + k * 0.062, 0.13, 0.034, 0.031, 0.80, 14)
chair(-10.52, -6.03, pi)
flush("Ресепшен")
# Recessed thresholds, brass frames, door guides and control plates
for y in [-8.705]:
    for t in [-1, 1]:
        box(-11.913, y + t * 0.792, 0, 0.032, 0.028, 2.44, 4)
        box(-11.91, y + t * 0.692, 0.04, 0.021, 0.022, 2.29, 1)
        for j in range(7):
            box(-11.915, y + t * 0.87, 1.28 + j * 0.019, 0.017, 0.065, 0.005, 16)
    box(-11.915, y, 2.41, 0.03, 1.61, 0.033, 4)
    for j in range(6):
        box(-11.94 + j * 0.033, y, 0.036, 0.012, 1.49, 0.004, 1)
    for j in range(8):
        box(-11.959, y - 0.22 + j * 0.062, 2.81, 0.02, 0.025, 0.024, 3)
for y in [-9.88, -7.5]:
    for j in range(9):
        box(-12.012, y, 0.31 + j * 0.29, 0.015, 0.29, 0.007, 1)

for k in range(5):
    box(-10.52, -6.91, 2.82 + k * 0.035, 2.18, 0.36, 0.018, 14)
box(-10.52, -6.91, 2.808, 1.98, 0.20, 0.012, 25)
for u in [-0.84, 0.84]:
    cyl(-10.52 + u, -6.91, 2.96, 0.008, 0.68, 16)
flush("24 • Детали порталов и свет над стойкой")
for x, y in [
    (-10, -8),
    (-11.8, 2),
    (-5, -6),
    (5, -6),
    (-4, 2),
    (5, 2),
    (12, -7),
    (12, 0),
    (-10, 11),
    (0.2, 10),
    (9, 11),
]:
    cyl(x, y, 3.54, 0.133, 0.1, 15)
    cyl(x, y, 3.532, 0.104, 0.01, 22)
    cyl(x, y, 3.526, 0.09, 0.009, 15)
    cyl(x, y, 3.64, 0.045, 0.15, 1)
flush("Wi-Fi • 11 потолочных точек доступа")


def front(name, x, y, length, angle, gap=1.28, privacy=False):
    """Fixed glazing with a sliding leaf at the positive end of its local U axis."""
    c, s = cos(angle), sin(angle)

    def part(u, z, w, d, h, material, v=0):
        box(x + c * u - s * v, y + s * u + c * v, z, w, d, h, material, angle)

    width = length - gap
    end = length / 2
    jamb = end - gap
    center = end - gap / 2
    assert width >= gap
    # Solid backing masks laptop screens from the corridor.
    if privacy:
        part(-gap / 2, 0, width, 0.115, 2.4, FELT)
        count = round(width / 0.10)
        for i in range(count):
            u = -end + (i + 0.5) * width / count
            for side in (-1, 1):
                part(u, 0.055, 0.05, 0.035, 2.29, OAK, side * 0.075)
    else:
        part(-gap / 2, 0, width, 0.04, 2.4, GLASS)
        for h in (0.87, 0.96):
            part(-gap / 2, h, width, 0.045, 0.032, SAGE)
    part(0, 2.4, length, 0.04, HEIGHT - 2.4, GLASS)
    part(-gap / 2, 0, width, 0.095, 0.055, INK)
    for h in (2.37, 3.55):
        part(0, h, length, 0.10, 0.08, INK)
    panes = ceil(width / 1.26)
    for i in range(panes + 1):
        part(-end + width * i / panes, 0, 0.055, 0.115, HEIGHT, INK)
    part(end, 0, 0.055, 0.115, HEIGHT, INK)
    slide = 0.136 if privacy else 0.082
    part(jamb, 2.35, gap * 2, 0.115, 0.06, INK, slide)
    flush(name + " • фасад")
    part(center, 0.015, gap - 0.018, 0.035, 2.33, GLASS, slide)
    for h in (0.015, 2.30):
        part(center, h, gap - 0.018, 0.05, 0.045, INK, slide)
    for u in (jamb + 0.03, end - 0.03):
        part(u, 0.015, 0.045, 0.05, 2.33, INK, slide)
    if privacy:
        # Opaque waist-to-eye level band on the sliding panel.
        part(center, 0.77, gap - 0.075, 0.039, 1.04, SAGE, slide)
    for h in (0.87, 0.96):
        part(center, h, gap - 0.056, 0.041, 0.033, CHALK if privacy else SAGE, slide)
    for side in (-1, 1):
        part(end - 0.115, 0.88, 0.031, 0.048, 0.39, 4, slide + side * 0.044)
    leaf = name + " • дверь"
    flush(leaf)
    b.data.objects[leaf]["slidingDoor"] = [
        x + c * center - s * slide,
        -y - s * center - c * slide,
        -c * gap,
        s * gap,
    ]


# No public route through either bookable room. Offset the meeting entrance
# away from the head chair. The presentation screen faces all eight places.
for x, y in [(-12, -2.5), (12, -7.5)]:
    box(x, y, 0, 5.94, 4.91, 0.013, FELT)
    box(x, y + 2.5, 0, 6, 0.14, HEIGHT, CHALK)
    for j in range(9):
        box(x - 2.67 + j * 0.145, y + 2.39, 0.25, 0.082, 0.078, 2.69, OAK)
    for j in range(5):
        box(
            x + 1.43 + j * 0.244,
            y + 2.36,
            1.06,
            0.213,
            0.088,
            1.25,
            ACOUSTIC if j % 2 else SAGE,
        )
    if x < 0:
        box(x, y - 2.5, 0, 6, 0.14, HEIGHT, CHALK)
        bank(x, y, 2)
        plant(-14.35, -4.37)
        flush("Тихий кабинет")
        front("Тихий кабинет", -9, y, 5, pi / 2)
    else:
        desk(x, y, 2.64, 1.25)
        tray(x, y, 2.64)
        for k in range(4):
            hub(x + 0.42 * (k - 1.5), y)
        for t in [-1, 1]:
            chair(x + 1.75 * t, y, t * pi / 2, CLAY)
            for k in range(3):
                chair(x + (k - 1) * 0.82, y + t * 1.04, pi if t > 0 else 0, CLAY)
        television(x, y + 2.38, 1.635, 2.18, standby=True)
        box(x, y + 2.32, 0.82, 1.09, 0.116, 0.084, INK)
        cyl(x, y + 2.32, 2.28, 0.071, 0.11, INK)
        plant(14.35, -9.37)
        flush("Переговорная")
        front("Переговорная", 9, y, 5, -pi / 2, 1.48)

banks = [(x, y) for x in (-5.46, 0, 5.46) for y in (-4.7, 1.35)]
for x, y in banks:
    soft(x, y, 0, 4.55, 3.6, 0.009, FELT, 0, 0.86, 0.004)
    bank(x, y, 3)
    flush("Открытый зал • 6 мест")

# P-01. The two full-height returns terminate at the curved mullions.
# The built-in bookcase in render.py lines the east wall.
left, right = -4.15, -0.82
for x, depth in [(left, 12.72), (right, 12.87)]:
    box(x, -(8.35 + depth) / 2, 0, 0.14, depth - 8.35, HEIGHT, CHALK)
    box(x, -(8.35 + depth) / 2, 0, 0.16, depth - 8.35, 0.09, INK)
    outer = x + (-0.092 if x == left else 0.092)
    for j in range(44):
        box(outer, -8.4 - j * 0.1, 0, 0.05, 0.047, HEIGHT, OAK)
    for k in range(4):
        box(
            x + (0.074 if x == left else -0.074),
            -8.92 - k * 0.99,
            0.28,
            0.024,
            0.944,
            2.77,
            SAGE,
        )
soft(-2.48, -10.51, 0.001, 3.13, 4.24, 0.012, FELT, 0, 0.2, 0.004)
plant(-3.59, -11.99)
flush("Панорама • кабинет на одного")
front("Панорама", (left + right) / 2, -8.35, right - left, pi, 1.25, True)


# Low window gardens flank the study. Only the lift has a waiting bench.
def planter(x, y, n):
    length = n * 0.78
    soft(x, y, 0, length, 0.72, 0.48, CHALK, r=0.15)
    soft(x, y, 0.477, length - 0.075, 0.64, 0.04, OAK, r=0.123)
    for k in range(n):
        plant(x + (k - (n - 1) / 2) * 0.78, y)


planter(-5.65, -10.96, 3)
planter(0.92, -11.35, 3)
planter(4.65, -9.19, 3)
plant(6.6, -9.29)
soft(-7.82, -9.46, 0.05, 1.95, 0.58, 0.34, OAK, r=0.11)
soft(-7.82, -9.46, 0.39, 1.95, 0.595, 0.115, PINE, r=0.11, b=0.05)
soft(-7.82, -9.70, 0.47, 1.95, 0.135, 0.45, PINE, r=0.065, b=0.055)
plant(-6.48, -10.03)
flush("Холл • ожидание у лифта и зимний сад")

# Storage separates quiet work from food service. Two runs of lockers,
# a central bench, and the equipment cabinet on the kitchen side.
box(-12, 5.6, 0, 6, 0.14, HEIGHT, CHALK)
for sign in [-1, 1]:
    y = 2.8 + sign * 2.39
    count = 9 if sign == -1 else 7
    for j in range(count):
        x = -9.52 - 0.565 * j
        box(x, y, 0, 0.562, 0.60, 2.08, OAK)
        for k in range(2):
            box(
                x,
                y - sign * 0.31,
                0.08 + k,
                0.536,
                0.037,
                0.969,
                SAGE if sign < 0 else CHALK,
            )
            box(x + 0.186, y - sign * 0.34, 0.5 + k, 0.035, 0.038, 0.145, INK)
soft(-11.89, 2.8, 0, 2.59, 0.61, 0.38, OAK, r=0.16)
soft(-11.89, 2.8, 0.38, 2.59, 0.62, 0.107, PINE, r=0.15, b=0.048)
plant(-14.27, 2.7)
flush("Гардероб и шкафчики")
x, y = -14.22, 4.97
box(x, y, 0, 0.79, 0.91, 1.89, 16)
for j in range(12):
    z = 0.16 + j * 0.135
    box(x, y - 0.46, z, 0.68, 0.038, 0.116, 1)
    for k in range(16):
        X = x - 0.29 + k * 0.038
        box(X, y - 0.484, z + 0.03, 0.029, 0.015, 0.032, 16)
        box(X, y - 0.486, z + 0.078, 0.011, 0.014, 0.008, 21 if k % 3 else 4)
for t in [-1, 1]:
    box(x + t * 0.378, y - 0.47, 0, 0.034, 0.08, 1.89, 3)
box(x, y - 0.53, 0.06, 0.71, 0.015, 1.77, 23)
box(x, y + 0.32, 1.89, 0.18, 0.1, 1.75, 1)
flush("Сетевой шкаф • маршрутизатор и коммутаторы")

# Each call room has a window and its own sliding door off a shared corridor.
bay = (5.6 + 5) / 3
calls = [-5 + (i + 0.5) * bay for i in range(3)]
for y in (-5 + bay, -5 + 2 * bay):
    box(13.02, y, 0, 3.96, 0.14, HEIGHT, CHALK)
flush("Кабины • разделительные стены")
for i, y in enumerate(calls):
    box(13.02, y, 0, 3.89, bay - 0.15, 0.012, FELT)
    for k in range(5):
        box(
            11.62 + k * 0.66,
            y + bay / 2 - 0.095,
            0.32,
            0.6,
            0.05,
            2.76,
            ACOUSTIC if k % 2 else SAGE,
        )
    desk(13.38, y + 0.91, 1.66, 0.72)
    hub(13.94, y + 1.11)
    chair(13.38, y + 0.12)
    plant(14.31, y - 0.88)
    flush("Кабина " + str(i + 1))
    # Leave a fixed return between the handle and the transverse wall.
    reveal = 0.32
    box(11.04, y + (bay - reveal) / 2, 0, 0.115, reveal, HEIGHT, CHALK)
    flush(f"Звонки {i + 1} • простенок")
    front(f"Звонки {i + 1}", 11.04, y - reveal / 2, bay - reveal, pi / 2, 1.19, True)

# A continuous glazed wall keeps kitchen and lounge traffic out of the hall.
# The rear aisle links both doors, with no passage between sofas and tables.
front("Кухня", -6.75, 6.4, 4.5, 0, 1.48)
front("Гостиная", 2.25, 6.4, 13.5, 0, 1.55)
for x in (-9, 9):
    box(x, 6, 0, 0.14, 0.8, HEIGHT, CHALK)
box(12, 5.6, 0, 6, 0.14, HEIGHT, CHALK)
for j in range(9):
    x = -14.4 + j * 1.16
    box(x, 13.51, 0, 1.14, 0.8, 0.91, LACQUER)
    box(x, 13.51, 0.91, 1.16, 0.85, 0.065, 14)
    box(x, 13.72, 1.56, 1.14, 0.45, 0.78, 15)
    box(x, 13.62, 1.552, 1.11, 0.024, 0.009, 25)
for x in [-13, -9.3]:
    box(x, 13.48, 0.98, 0.74, 0.57, 0.035, 3)
    box(x, 13.48, 1.02, 0.61, 0.43, 0.01, 16)
box(-6, 13.45, 0.98, 0.66, 0.48, 0.54, 16)
for j in range(9):
    x = -14.4 + j * 1.16
    for z in [0.79, 1.66]:
        box(x, 13.089 if z < 1 else 13.48, z, 0.32, 0.045, 0.028, 16)
for x in [-13, -9.3]:
    # Brushed steel gooseneck tap with a separate lever.
    cyl(x, 13.78, 0.975, 0.035, 0.088, 3)
    cyl(x, 13.78, 1.06, 0.016, 0.22, 3)
    cyl(x + 0.071, 13.78, 0.975, 0.023, 0.072, 3)
    box(x + 0.071, 13.735, 1.047, 0.012, 0.12, 0.012, 3)
    n = len(V)
    for k in range(17):
        angle = k * pi / 16
        for j in range(12):
            radius = 0.148 + 0.016 * sin(j * pi / 6)
            V.append(
                (
                    x + 0.016 * cos(j * pi / 6),
                    13.632 + radius * cos(angle),
                    1.28 + radius * sin(angle),
                )
            )
            if k:
                u, v = n + (k - 1) * 12 + j, n + (k - 1) * 12 + (j + 1) % 12
                F.append((u, v, v + 12, u + 12))
                I.append(3)
    cyl(x, 13.484, 1.212, 0.016, 0.07, 3)
    cyl(x, 13.484, 1.208, 0.019, 0.025, 16)
box(-6, 13.196, 1.09, 0.51, 0.027, 0.29, 1)
for x in [-6.13, -5.87]:
    cyl(x, 13.1, 0.98, 0.066, 0.108, 15)
    cyl(x, 13.1, 1.088, 0.057, 0.003, 2)
    box(x, 13.12, 1.29, 0.041, 0.19, 0.048, 16)
dining = [(-13.14, 7.63), (-13.14, 10.96), (-9.53, 10.96), (-6.11, 10.96)]
for x, y in dining:
    cyl(x, y, 0, 0.12, 0.72, INK)
    soft(x, y, 0.72, 1.32, 1.32, 0.07, OAK, r=0.66, b=0.017)
    for j in range(3):
        a = j * 2 * pi / 3 + (-pi / 2 if x < -12 else pi / 2)
        dining_chair(x + 0.87 * sin(a), y - 0.87 * cos(a), a)
flush("Кухня и столовая")

# Dining ends at a planted screen. The lounge opens towards the skyline.
for i in range(21):
    box(-3.38, 9.52 + 0.19 * i, 0.04, 0.17, 0.055, 3.60, OAK)
for y in (9.74, 10.52, 11.3, 12.08, 12.86):
    plant(-3.82, y)
lounges = [(-0.54, 10.9), (4.67, 10.9), (11.09, 10.9)]
for x, y in lounges:
    soft(x, y, 0, 4.44, 4.36, 0.017, FELT, r=0.87)
    if x < 9:
        sofa(x, y + 1.31, pi, CLAY)
        for t in (-1, 1):
            lounge_armchair(x + t * 0.82, y - 1.17, t * 0.38)
    else:
        for t in (-1, 1):
            sofa(x, y + t * 1.49, pi if t > 0 else 0, PINE)
    cyl(x, y, 0.017, 0.28, 0.342, PINE)
    soft(x, y, 0.359, 1.14, 1.14, 0.051, OAK, r=0.57, b=0.014)
    for j in range(3):
        box(
            x - 0.2,
            y,
            0.41 + 0.028 * j,
            0.27,
            0.19,
            0.027,
            [CLAY, CHALK, PINE][j],
            0.16 * j,
        )
    soft(x + 0.25, y, 0.41, 0.15, 0.15, 0.14, CHALK, r=0.075, b=0.014)
    cyl(x + 0.25, y, 0.549, 0.062, 0.002, INK)
    for j in range(9):
        a = j * 2.4
        for k in range(7):
            t = k / 6
            r = (0.072 + j * 0.009) * t**1.5
            w = 0.002 + 0.031 * sin(t * pi)
            for l in [-1, 0, 1]:
                V.append(
                    (
                        x + 0.25 + r * cos(a) - l * w * sin(a),
                        y + r * sin(a) + l * w * cos(a),
                        0.55
                        + (0.24 - 0.017 * j) * t
                        - 0.024 * t * t
                        - 0.34 * w * abs(l),
                    )
                )
            if k:
                for m in (-6, -5):
                    u = len(V) + m
                    F.append((u, u + 1, u + 4, u + 3))
                    I.append(SAGE)
for x in (-2.46, 2.02, 6.81, 9.02, 13.49):
    plant(x, 12.99)
planter(11.89, 6.24, 6)
flush("Гостиная")

for x, y in banks + [(-12, 2.8), (-12, -2.5), (12, -7.5)]:
    for t in [-1, 1]:
        for u in [-1, 1]:
            cyl(x + u * 1.14, y + t * 0.65, 2.69, 0.009, 0.95, 16)
        box(x, y + t * 0.65, 2.62, 2.94, 0.09, 0.08, 16)
        box(x, y + t * 0.65, 2.608, 2.88, 0.074, 0.014, 25)
    for j in range(5):
        box(
            x, y - 0.36 + j * 0.18, 3.07, 3.15, 0.058, 0.32, SAGE if j % 2 else ACOUSTIC
        )
for x, y in (
    dining
    + lounges
    + [(13.38, y + 0.85) for y in calls]
    + [(-7.96, -9.48), (3.36, -8.51)]
):
    cyl(x, y, 2.39, 0.012, 1.25, INK)
    cyl(x, y, 2.24, 0.29, 0.15, CLAY)
    cyl(x, y, 2.21, 0.26, 0.03, 25)
flush("Светильники и акустические баффлы")

for obj in b.context.scene.objects:
    for poly in obj.data.polygons:
        material = obj.data.materials[poly.material_index].name
        if len(poly.vertices) == 4 and (
            material in {"Leaf", "PinePiping", "RustPiping"}
            or (
                material in {"Lagoon", "Clay", "Oatmeal", "Oak", "Sage", "Felt"}
                and poly.area < 0.12
            )
            or (abs(poly.normal.z) < 0.999 and poly.area < 0.095)
        ):
            poly.use_smooth = True
    if "Витражи" not in obj.name:
        mod = obj.modifiers.new("Edges", "BEVEL")
        mod.width = 0.002
        mod.segments = 2
        mod.harden_normals = True
        mod.angle_limit = 1.24
