"""Sample the Blender floor and furnishings for collision and indirect light."""

from collections import deque
import gzip
from pathlib import Path
import subprocess
import numpy as np


def surfaces(obj):
    mesh = obj.data
    coords = np.empty(len(mesh.vertices) * 3, np.float32)
    mesh.vertices.foreach_get("co", coords)
    transform = np.asarray(obj.matrix_world)
    world = coords.reshape(-1, 3) @ transform[:3, :3].T + transform[:3, 3]
    # Blender Z-up to glTF Y-up.
    points = world[:, [0, 2, 1]] * [1, 1, -1]
    ids = np.empty(len(mesh.loop_triangles) * 3, np.int32)
    mesh.loop_triangles.foreach_get("vertices", ids)
    slots = np.empty(len(mesh.loop_triangles), np.int32)
    mesh.loop_triangles.foreach_get("material_index", slots)
    return points[ids.reshape(-1, 3)], slots


def sample(triangles):
    # Recursively bisect long edges until no grid cell can be skipped.
    while len(triangles):
        yield triangles.reshape(-1, 3)
        edges = np.roll(triangles, -1, axis=1) - triangles
        lengths = (edges * edges).sum(axis=2)
        rows = np.where(lengths.max(axis=1) > 1)[0]
        i = lengths[rows].argmax(axis=1)
        a, b, c = (triangles[rows, (i + k) % 3] for k in range(3))
        mid = (a + b) / 2
        triangles = np.concatenate([np.stack([a, mid, c], 1), np.stack([mid, b, c], 1)])


def reachable(obstacles):
    # 5 cm cells, with 35 cm of clearance around obstacles.
    blocked = obstacles.copy()
    for dx in range(-7, 8):
        for dz in range(-7, 8):
            if dx * dx + dz * dz <= 49:
                blocked |= np.roll(obstacles, (dz, dx), (0, 1))
    seen = np.zeros_like(blocked)
    pending = deque([(110, 494)])  # Lift
    while pending:
        x, z = pending.popleft()
        if seen[z, x] or blocked[z, x]:
            continue
        assert 0 < x < 639 and 0 < z < 639, "Open perimeter"
        seen[z, x] = True
        pending.extend(((x + 1, z), (x - 1, z), (x, z + 1), (x, z - 1)))
    assert seen.sum() > 60000, "Check the path from the lift"
    return np.packbits(seen)


def bake(scene, work):
    volume = np.zeros((64, 512, 512), np.uint8)
    obstacles = np.zeros((640, 640), bool)
    scene.view_layers[0].update()
    for obj in scene.objects:
        if obj.type != "MESH" or obj.get("slidingDoor"):
            continue
        materials = obj.data.materials
        if materials[0].name in ("river", "avenue", "west", "rear"):
            continue
        faces, slots = surfaces(obj)
        body = faces[(faces[:, :, 1].max(1) > 0.075) & (faces[:, :, 1].min(1) < 1.86)]
        for points in sample(body * 20):
            x, z = np.rint(points[:, [0, 2]]).astype(int).T + 320
            obstacles[z, x] = True
        solid = faces[slots != materials.find("Glass")]
        for points in sample(solid * 16 + [256, 1, 256]):
            cells = points.astype(int)
            valid = ((cells >= 0) & (cells < [512, 64, 512])).all(axis=1)
            x, y, z = cells[valid].T
            volume[y, z, x] = 255
    output = Path("public/models")
    walk = reachable(obstacles)
    compiler = Path(work) / "daylight"
    subprocess.run(
        [
            "c++",
            "-O3",
            "-std=c++17",
            "-pthread",
            Path(__file__).resolve().parent / "assets" / "daylight.cpp",
            "-o",
            compiler,
        ],
        check=True,
    )
    light = subprocess.check_output([compiler], input=volume.tobytes())
    walk.tofile(output / "walk.bin")
    (output / "occupancy.bin").write_bytes(gzip.compress(volume.tobytes(), mtime=0))
    (output / "daylight.bin").write_bytes(gzip.compress(light, mtime=0))
