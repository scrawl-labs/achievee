"""
Mallow, second look: a small felt plush with a stitched face, acting in each place instead of standing in front of it.
Usage: PLACE=subway [MODE=base|patch] python mallow_v2.py OUT.png VIEW(wide|tall) FACE SPP [W H]
MODE=base (default) renders the whole picture and writes OUT.json (face box, head and jar in pixels);
MODE=patch renders only the face box, to drop onto the base for each expression. render_v2.sh does a whole place.

What changed from mallow_places.py, and why (the first look read as a generic AI render):
- Mallow is a handmade plush about 70 cm tall, in a real-sized place, not a 2 m clay blob filling the frame.
- Felt with fine fibres and a stitched face (thread eyes and mouth), no glossy beads, no pink blush ovals.
- The body is a little lopsided: the head tilts, one ear droops.
- The jar holds folded paper notes, not glowing orbs; nothing in the scene glows for decoration.
- The camera sits off to the side at a person's eye level, with only mild depth of field.
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

OUT, VIEW, FACE, SPP = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
W, H = (int(sys.argv[5]), int(sys.argv[6])) if len(sys.argv) > 6 else ((1920, 1080) if VIEW == "wide" else (1080, 1920))
PLACE = os.environ.get("PLACE", "subway")
MODE = os.environ.get("MODE", "base")
rng = np.random.default_rng(11)
import time
T0 = time.time()


def stage(name):
    print(f"[{time.time() - T0:6.1f}s] {name}", flush=True)


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection


def link(o):
    col.objects.link(o)
    return o


def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def principled(name, **inputs):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    for k, v in inputs.items():
        b.inputs[k].default_value = v
    return m, b


def emissive(name, color, strength):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    e = nt.nodes.new("ShaderNodeEmission")
    e.inputs["Color"].default_value = (*srgb(color), 1)
    e.inputs["Strength"].default_value = strength
    nt.links.new(e.outputs[0], nt.nodes.new("ShaderNodeOutputMaterial").inputs[0])
    return m


def fibres(nt, b, scale=900.0, strength=0.35, coord=None):
    """Fine fuzz on fabric: high-frequency noise into the normal."""
    n = nt.nodes.new("ShaderNodeTexNoise")
    n.inputs["Scale"].default_value = scale
    n.inputs["Detail"].default_value = 4
    if coord is not None:
        nt.links.new(coord, n.inputs["Vector"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = strength
    bump.inputs["Distance"].default_value = 0.004
    nt.links.new(n.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs[0], b.inputs["Normal"])
    return n


def box(name, loc, size, mat, bevel=0.0, segs=3, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel:
        bv = o.modifiers.new("round", "BEVEL")
        bv.width, bv.segments, bv.limit_method = bevel, segs, "NONE"
    o.data.materials.append(mat)
    return o


def cyl(name, loc, r, depth, mat, verts=32, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    for p in o.data.polygons:
        p.use_smooth = True
    o.data.materials.append(mat)
    return o


def look_at(o, target):
    o.rotation_euler = (Vector(target) - o.location).to_track_quat("-Z", "Y").to_euler()


def area_light(name, loc, energy, color, size, target):
    l = bpy.data.lights.new(name, "AREA")
    l.energy, l.color, l.size = energy, srgb(color), size
    o = link(bpy.data.objects.new(name, l))
    o.location = loc
    look_at(o, target)
    return o


# ================================================================ Mallow, built at 2 units tall, then shrunk into place
# my coordinates: x right, y up, z forward  ->  Blender: (x, -z, y)
def ell(p, c, r):
    q = (p - np.array(c)) / np.array(r)
    k0 = np.linalg.norm(q, axis=1)
    k1 = np.linalg.norm((p - np.array(c)) / (np.array(r) ** 2), axis=1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-9)


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def rot_about(p, centre, axis, deg):
    """Rotate points p about centre: axis 'z' turns in the x-y (front view) plane."""
    a = math.radians(deg)
    q = p - np.array(centre)
    if axis == "z":
        x, y = q[:, 0] * math.cos(a) - q[:, 1] * math.sin(a), q[:, 0] * math.sin(a) + q[:, 1] * math.cos(a)
        q = np.stack([x, y, q[:, 2]], 1)
    return q + np.array(centre)


def sdf(p):
    # sitting: a squatter pear, the bottom spread a little, the feet poking forward
    d = ell(p, (0, 1.0, 0), (0.9, 0.92, 0.8))
    d = smin(d, ell(p, (0, 0.55, 0.04), (1.04, 0.55, 0.9)), 0.42)
    # ears: the right one stands, the left one droops outward (asymmetry reads handmade)
    d = smin(d, ell(rot_about(p, (0.47, 1.84, -0.08), "z", -8), (0.47, 1.84, -0.08), (0.19, 0.18, 0.13)), 0.12)
    d = smin(d, ell(rot_about(p, (-0.56, 1.74, -0.06), "z", 38), (-0.56, 1.74, -0.06), (0.2, 0.15, 0.12)), 0.1)
    # feet sticking out in front, as a plush sits
    d = smin(d, ell(p, (-0.36, 0.16, 0.62), (0.22, 0.17, 0.3)), 0.12)
    d = smin(d, ell(p, (0.4, 0.15, 0.6), (0.22, 0.17, 0.3)), 0.12)
    return d


bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=6, radius=1)
body = bpy.context.active_object
body.name = "Mallow"
me = body.data
co = np.zeros(len(me.vertices) * 3)
me.vertices.foreach_get("co", co)
dirs_b = co.reshape(-1, 3)
dirs_b /= np.linalg.norm(dirs_b, axis=1, keepdims=True)
dirs = np.stack([dirs_b[:, 0], dirs_b[:, 2], -dirs_b[:, 1]], 1)
C = np.array([0, 0.95, 0.02])
t = np.full(len(dirs), 2.3)
t_out = t.copy()
done = np.zeros(len(dirs), bool)
for _ in range(160):
    p = C + dirs * t[:, None]
    v = sdf(p)
    inside = (v < 0) & ~done
    done |= inside
    t_out = np.where(done, t_out, t)
    t = np.where(done, t, t - np.maximum(v * 0.7, 0.003))
lo, hi = t.copy(), t_out.copy()
for _ in range(14):
    m = (lo + hi) / 2
    ins = sdf(C + dirs * m[:, None]) < 0
    lo, hi = np.where(ins, m, lo), np.where(ins, hi, m)
pts = C + dirs * ((lo + hi) / 2)[:, None]
me.vertices.foreach_set("co", np.stack([pts[:, 0], -pts[:, 2], pts[:, 1]], 1).ravel())
me.update()
for poly in me.polygons:
    poly.use_smooth = True
sub = body.modifiers.new("smooth", "SUBSURF")
sub.levels, sub.render_levels = 1, 2

# felt: warm off-white, soft sheen at grazing angles, a faint mottling, fine fibres
felt, fb = principled("felt", **{"Roughness": 0.92, "Sheen Weight": 1.0, "Sheen Roughness": 0.3, "Subsurface Weight": 0.12,
                                  "Subsurface Scale": 0.03, "Specular IOR Level": 0.2})
fnt = felt.node_tree
mott = fnt.nodes.new("ShaderNodeTexNoise")
mott.inputs["Scale"].default_value = 6
mott.inputs["Detail"].default_value = 3
ramp = fnt.nodes.new("ShaderNodeValToRGB")
ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[0].color = 0.35, (*srgb("#ebe1cf"), 1)
ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = 0.7, (*srgb("#f6eee1"), 1)
fnt.links.new(mott.outputs["Fac"], ramp.inputs[0])
fnt.links.new(ramp.outputs[0], fb.inputs["Base Color"])
fibres(fnt, fb, 900, 0.35)
speck = fnt.nodes.new("ShaderNodeTexNoise"); speck.inputs["Scale"].default_value = 420; speck.inputs["Detail"].default_value = 2
spr = fnt.nodes.new("ShaderNodeValToRGB")
spr.color_ramp.elements[0].position, spr.color_ramp.elements[0].color = 0.45, (0.86, 0.84, 0.8, 1)
spr.color_ramp.elements[1].position, spr.color_ramp.elements[1].color = 0.62, (1, 1, 1, 1)
fnt.links.new(speck.outputs["Fac"], spr.inputs[0])
spm = fnt.nodes.new("ShaderNodeMix"); spm.data_type = "RGBA"; spm.blend_type = "MULTIPLY"; spm.inputs[0].default_value = 1.0
fnt.links.new(ramp.outputs[0], spm.inputs[6]); fnt.links.new(spr.outputs[0], spm.inputs[7])
# fuzzy rim: felt catches light at grazing angles, so the edges read paler and soft
lw = fnt.nodes.new("ShaderNodeLayerWeight"); lw.inputs["Blend"].default_value = 0.35
rim = fnt.nodes.new("ShaderNodeMix"); rim.data_type = "RGBA"
rim.inputs[7].default_value = (*srgb("#fbf8f2"), 1)
fnt.links.new(lw.outputs["Facing"], rim.inputs[0])
fnt.links.new(spm.outputs[2], rim.inputs[6])
fnt.links.new(rim.outputs[2], fb.inputs["Base Color"])
# lumpy felt: a soft mid-scale unevenness under the fine fibres
lump = fnt.nodes.new("ShaderNodeTexNoise"); lump.inputs["Scale"].default_value = 38; lump.inputs["Detail"].default_value = 3
lb = fnt.nodes.new("ShaderNodeBump"); lb.inputs["Strength"].default_value = 0.18; lb.inputs["Distance"].default_value = 0.01
fnt.links.new(lump.outputs["Fac"], lb.inputs["Height"])
fnt.links.new(lb.outputs[0], fnt.nodes["Bump"].inputs["Normal"])
fz = fnt.nodes.new("ShaderNodeTexNoise"); fz.inputs["Scale"].default_value = 140; fz.inputs["Detail"].default_value = 8; fz.inputs["Roughness"].default_value = 0.7
fzb = fnt.nodes.new("ShaderNodeBump"); fzb.inputs["Strength"].default_value = 0.25; fzb.inputs["Distance"].default_value = 0.006
fnt.links.new(fz.outputs["Fac"], fzb.inputs["Height"]); fnt.links.new(fnt.nodes["Bump"].outputs[0], fzb.inputs["Normal"]); fnt.links.new(fzb.outputs[0], fb.inputs["Normal"])
fuzz_m, _ = principled("fuzz", **{"Base Color": (*srgb("#f1e9db"), 1), "Roughness": 0.85})  # plain: subsurface on hair is slow
body.data.materials.append(felt)
body.data.materials.append(fuzz_m)

stage("body shape")
dg = bpy.context.evaluated_depsgraph_get()
body_eval = body.evaluated_get(dg)


def on_skin(x, z, inset=0.0):
    hit, loc, nor, _ = body_eval.ray_cast(Vector((x, -3.0, z)), Vector((0, 1, 0)))
    assert hit, (x, z)
    return loc - nor * inset, nor


# thread: dark brown embroidery floss, matte, with the twist of the strands in the bump
thread, tb = principled("thread", **{"Base Color": (*srgb("#1e1714"), 1), "Roughness": 0.7, "Sheen Weight": 0.15})
tw = thread.node_tree.nodes.new("ShaderNodeTexWave")
tw.inputs["Scale"].default_value = 160
tw.inputs["Distortion"].default_value = 2
tbump = thread.node_tree.nodes.new("ShaderNodeBump")
tbump.inputs["Strength"].default_value = 0.5
thread.node_tree.links.new(tw.outputs["Fac"], tbump.inputs["Height"])
thread.node_tree.links.new(tbump.outputs[0], tb.inputs["Normal"])
EX, EZ, MZ = 0.24, 1.5, 1.36


def qcurve(a, c, b, n=10):
    return [((1 - t) ** 2 * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1])
            for t in (i / n for i in range(n + 1))]


face_objs = []


def stitch(name, pts, thick=0.011):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth, cu.bevel_resolution, cu.use_fill_caps = thick, 3, True
    spl = cu.splines.new("NURBS")
    spl.points.add(len(pts) - 1)
    for i, (x, z) in enumerate(pts):
        p, _ = on_skin(x, z, inset=0.002)
        spl.points[i].co = (*p, 1)
    spl.use_endpoint_u, spl.order_u = True, min(4, len(pts))
    o = link(bpy.data.objects.new(name, cu))
    o.data.materials.append(thread)
    face_objs.append(o)
    return o


def satin_eye(cx, cz, rx=0.042, rz=0.058, rows=9):
    """A filled oval of satin stitches: short vertical threads side by side."""
    for i in range(rows):
        u = -1 + 2 * (i + 0.5) / rows
        h = rz * math.sqrt(max(0.0, 1 - u * u))
        stitch(f"eye{cx:+.2f}_{i}", [(cx + u * rx, cz - h), (cx + u * rx, cz + h)], 0.0062)


def eyes_open(dx=0.0, dz=0.0):
    for s in (-1, 1):
        satin_eye(s * EX + dx, EZ + dz)


def eyes_closed(up=False):
    for s in (-1, 1):
        cx = s * EX
        if up:
            stitch(f"eye{s}", qcurve((cx - 0.055, EZ - 0.01), (cx, EZ + 0.055), (cx + 0.055, EZ - 0.01)))
        else:
            stitch(f"eye{s}", qcurve((cx - 0.05, EZ), (cx, EZ - 0.03), (cx + 0.05, EZ)))


def mouth_w(k=1.0):
    stitch("mouth", [(x * k, MZ + z * k) for x, z in [(-0.05, 0.0), (-0.034, -0.028), (-0.012, -0.028), (0.0, -0.006),
                                                       (0.012, -0.028), (0.034, -0.028), (0.05, 0.0)]], 0.008)


def mouth_open(w=0.04, h=0.032):
    pts = [(w * math.cos(a), MZ - h * 0.5 + h * 0.5 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 14)]
    stitch("mouth", pts, 0.008)


FACES = {
    "idle": lambda: (eyes_open(), mouth_w()),
    "blink": lambda: (eyes_closed(), mouth_w()),
    "talk": lambda: (eyes_open(), mouth_open()),
    "happy": lambda: (eyes_closed(True), mouth_w(1.2)),
    "joy": lambda: (eyes_closed(True), mouth_open(0.05, 0.045)),
    "sad": lambda: (eyes_open(0, -0.01), [stitch(f"brow{s}", qcurve((s * 0.32, EZ + 0.1), (s * 0.25, EZ + 0.13), (s * 0.17, EZ + 0.16)), 0.007) for s in (-1, 1)],
                    stitch("mouth", qcurve((-0.05, MZ - 0.02), (0, MZ + 0.015), (0.05, MZ - 0.02)), 0.008)),
    "think": lambda: (eyes_open(0.03, 0.02), stitch("brow", qcurve((0.17, EZ + 0.15), (0.25, EZ + 0.19), (0.33, EZ + 0.16)), 0.007),
                      stitch("mouth", [(-0.035, MZ - 0.004), (0.04, MZ + 0.01)], 0.008)),
}
FACES[FACE]()

# a sewn-on label on his side: the kind of small detail a real plush has
label_m, lbsdf = principled("label", **{"Roughness": 0.8, "Sheen Weight": 0.5})
_lt = label_m.node_tree
_lc = _lt.nodes.new("ShaderNodeTexCoord"); _ls = _lt.nodes.new("ShaderNodeSeparateXYZ"); _lt.links.new(_lc.outputs["Generated"], _ls.inputs[0])
_lr = _lt.nodes.new("ShaderNodeValToRGB"); _lr.color_ramp.interpolation = "CONSTANT"
_lr.color_ramp.elements[0].color = (*srgb("#f7f3ea"), 1)
_e = _lr.color_ramp.elements.new(0.62); _e.color = (*srgb("#f29ab4"), 1)
_e2 = _lr.color_ramp.elements.new(0.74); _e2.color = (*srgb("#f7f3ea"), 1)
_lt.links.new(_ls.outputs["Z"], _lr.inputs[0]); _lt.links.new(_lr.outputs[0], lbsdf.inputs["Base Color"])
lp, ln = None, None
hit, lp, ln, _ = body_eval.ray_cast(Vector((3.0, -0.22, 0.62)), Vector((-1, 0, 0)))
if hit:
    bpy.ops.mesh.primitive_cube_add(size=1, location=lp + ln * 0.004)
    lab = bpy.context.active_object
    lb_ = lab.modifiers.new("round", "BEVEL"); lb_.width, lb_.segments = 0.004, 2
    lab.scale = (0.012, 0.13, 0.15)
    lab.rotation_euler = (0, 0, math.radians(-25))
    lab.location = lp + ln * 0.055
    lab.data.materials.append(label_m)
    face_objs.append(lab)

seam_m, _ = principled("seam", **{"Base Color": (*srgb("#b9ad9b"), 1), "Roughness": 0.95, "Sheen Weight": 0.6})
for sx in (-1, 1):
    pts3 = []
    for zz in np.linspace(0.3, 1.95, 26):
        hit, loc, nor, _ = body_eval.ray_cast(Vector((sx * 3.0, -0.22, zz)), Vector((-sx, 0, 0)))
        if hit:
            pts3.append(loc - nor * 0.002)
    cu = bpy.data.curves.new(f"seam{sx}", "CURVE")
    cu.dimensions, cu.bevel_depth, cu.bevel_resolution = "3D", 0.009, 2
    spl = cu.splines.new("NURBS")
    spl.points.add(len(pts3) - 1)
    for i, q in enumerate(pts3):
        spl.points[i].co = (*q, 1)
    spl.use_endpoint_u, spl.order_u = True, 4
    so_ = link(bpy.data.objects.new(f"seam{sx}", cu))
    so_.data.materials.append(seam_m)
    face_objs.append(so_)

stage("face and seams")
# arms (metaballs) holding the jar on his lap
JAR = Vector((0.0, -1.05, 0.72))
mb = bpy.data.metaballs.new("arms")
mb.resolution, mb.render_resolution = 0.025, 0.012
for s in (-1, 1):
    a = Vector((s * 0.74, -0.22, 0.95))
    b = Vector((s * 0.23, JAR.y + 0.06, JAR.z - 0.02))
    for i in range(9):
        k = i / 8
        el = mb.elements.new()
        el.co = a.lerp(b, k) + Vector((0, 0, -0.07 * math.sin(k * math.pi)))
        el.radius = 0.21 - 0.03 * k
arms = link(bpy.data.objects.new("arms", mb))
arms.data.materials.append(felt)
arms.data.materials.append(fuzz_m)

# the jar of feelings: clear glass, a cork, and folded paper notes inside
glass_m, _ = principled("glass", **{"Base Color": (1, 1, 1, 1), "Roughness": 0.04, "Transmission Weight": 1.0, "IOR": 1.45})
bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.2, depth=0.32, location=JAR)
jar = bpy.context.active_object
jar.data.materials.append(glass_m)
jar.visible_shadow = False  # clear glass: let the light reach the notes inside
jar.modifiers.new("wall", "SOLIDIFY").thickness = 0.008
jb = jar.modifiers.new("round", "BEVEL")
jb.width, jb.segments = 0.035, 5
jar.modifiers.new("smooth", "SUBSURF").render_levels = 2
for poly in jar.data.polygons:
    poly.use_smooth = True
cork_m, ck = principled("cork", **{"Base Color": (*srgb("#a9805a"), 1), "Roughness": 0.9})
fibres(cork_m.node_tree, ck, 300, 0.6)
cork = cyl("cork", JAR + Vector((0, 0, 0.18)), 0.155, 0.07, cork_m, 48)
cb = cork.modifiers.new("round", "BEVEL")
cb.width, cb.segments = 0.015, 3
NOTE = ["#f4d27a", "#f2a99b", "#a9d8c0", "#c9b8ea", "#a9c8ea", "#f6e6b8"]
note_objs = []
for i in range(9):
    pm, _ = principled(f"note{i}", **{"Base Color": (*srgb(NOTE[i % len(NOTE)]), 1), "Roughness": 0.85, "Subsurface Weight": 0.3, "Subsurface Scale": 0.01})
    a, rr = rng.uniform(0, 2 * math.pi), 0.12 * math.sqrt(rng.uniform())
    loc = JAR + Vector((math.cos(a) * rr * 0.8, math.sin(a) * rr * 0.8, -0.11 + i * 0.022))
    n = box(f"note{i}", loc, (0.12, 0.07, 0.014), pm, 0.004, 2,
            rot=(rng.uniform(-0.6, 0.6), rng.uniform(-0.6, 0.6), rng.uniform(0, math.pi)))
    note_objs.append(n)

stage("jar")
# arms to a mesh so they can carry fuzz too
for ob in bpy.context.selected_objects:
    ob.select_set(False)
bpy.context.view_layer.objects.active = arms
arms.select_set(True)
bpy.ops.object.convert(target="MESH")
arms = bpy.context.active_object
arms.select_set(False)


def add_fuzz(ob, count, face_free=False):
    """Felt fuzz: many short, fine fibres standing off the surface (particle hair), none over the face."""
    if face_free:
        vg = ob.vertex_groups.new(name="fuzz")
        for v in ob.data.vertices:
            x, z, front = v.co.x, v.co.z, -v.co.y
            on_face = abs(x) < 0.5 and 1.18 < z < 1.78 and front > 0.3
            vg.add([v.index], 0.0 if on_face else 1.0, "REPLACE")
    mod = ob.modifiers.new("fuzz", "PARTICLE_SYSTEM")
    ps = ob.particle_systems[-1]
    st = ps.settings
    st.type, st.count, st.hair_length = "HAIR", count, 0.016
    st.use_advanced_hair = True
    st.factor_random = 0.6
    st.child_type = "INTERPOLATED"
    st.child_percent = st.rendered_child_count = 4
    st.child_length = 0.9
    st.child_length_threshold = 0.4
    st.roughness_2 = 0.02
    st.roughness_endpoint = 0.01
    st.root_radius, st.tip_radius, st.radius_scale = 1.0, 0.0, 0.0012
    st.material = 1
    st.hair_step, st.render_step, st.display_step = 2, 2, 2  # fuzz is short: a few segments are plenty
    if face_free:
        ps.vertex_group_density = "fuzz"


if int(os.environ.get("FUZZ", 0)):
    add_fuzz(body, int(os.environ.get("FUZZ", 0)), face_free=True)
if int(os.environ.get("FUZZ", 0)):
    add_fuzz(arms, 6000)

stage("fuzz")
# gather Mallow under one empty, then pose and shrink him into the place
rig = link(bpy.data.objects.new("mallow rig", None))
for o in [body, arms, jar, cork] + face_objs + note_objs:
    o.parent = rig


# ================================================================ places
def sky_world(strength, color_top="#9fb6d8"):
    w = bpy.data.worlds.new("sky")
    scene.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (*srgb(color_top), 1)
    bg.inputs["Strength"].default_value = strength


def place_subway():
    """Going home at sunset: Mallow sits on the bench with his jar on his lap, a tote bag beside him.
    The low sun comes in through the windows behind the camera and lays warm window shapes across the seat."""
    sky_world(1.1, "#f2d3c4")
    WY = 1.9
    wall_m = principled("car wall", **{"Base Color": (*srgb("#e4ded2"), 1), "Roughness": 0.5})[0]
    panel_m = principled("panel", **{"Base Color": (*srgb("#c9cfd2"), 1), "Roughness": 0.4, "Metallic": 0.15})[0]
    steel = principled("steel", **{"Base Color": (*srgb("#cfd4da"), 1), "Roughness": 0.18, "Metallic": 1.0})[0]
    glass = principled("glass", **{"Base Color": (1, 1, 1, 1), "Roughness": 0.02, "Transmission Weight": 1.0, "IOR": 1.45})[0]
    # back wall with windows
    box("lower wall", (0, WY + 0.05, 0.55), (14, 0.1, 1.1), panel_m, 0.02)
    box("upper wall", (0, WY + 0.05, 2.55), (14, 0.1, 0.5), wall_m, 0.02)
    for x in (-5.4, -1.8, 1.8, 5.4):
        box("pillar", (x, WY + 0.05, 1.7), (0.7, 0.14, 1.2), wall_m, 0.08)
    for x in (-3.6, 0.0, 3.6):
        box("window", (x, WY + 0.06, 1.7), (2.9, 0.02, 1.2), glass)
        for (fx, fz, fw, fh) in ((x, 2.3, 2.95, 0.05), (x, 1.1, 2.95, 0.05), (x - 1.45, 1.7, 0.05, 1.25), (x + 1.45, 1.7, 0.05, 1.25)):
            box("frame", (fx, WY + 0.02, fz), (fw, 0.04, fh), steel, 0.015)
    # adverts above the windows: plain paper posters, nothing lit
    for i, x in enumerate((-3.0, -0.6, 1.9, 4.2)):
        pc = ["#e9d9c4", "#d8e2e6", "#efe0e4", "#e2e6d6"][i]
        box("poster", (x, WY - 0.01, 2.52), (1.3, 0.01, 0.36), principled(f"poster{i}", **{"Base Color": (*srgb(pc), 1), "Roughness": 0.7})[0])
    # the bench: moquette with a woven pattern
    def moquette(nt, b):
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (40, 40, 40)
        nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
        ch = nt.nodes.new("ShaderNodeTexChecker")
        ch.inputs["Color1"].default_value = (*srgb("#2d5f68"), 1)
        ch.inputs["Color2"].default_value = (*srgb("#244e57"), 1)
        nt.links.new(mp.outputs["Vector"], ch.inputs["Vector"])
        nt.links.new(ch.outputs["Color"], b.inputs["Base Color"])
        b.inputs["Roughness"].default_value = 0.9
        b.inputs["Sheen Weight"].default_value = 0.8
        fibres(nt, b, 500, 0.3)
    fab = bpy.data.materials.new("moquette")
    fab.use_nodes = True
    moquette(fab.node_tree, fab.node_tree.nodes["Principled BSDF"])
    box("seat", (0, WY - 0.3, 0.47), (12, 0.6, 0.14), fab, 0.05, 6)
    box("backrest", (0, WY - 0.05, 0.86), (12, 0.12, 0.62), fab, 0.05, 6)
    box("seat base", (0, WY - 0.25, 0.2), (12, 0.5, 0.4), panel_m, 0.03)
    for x in (-1.25, 1.95):  # dividers between seats
        cyl("divider", (x, WY - 0.45, 0.8), 0.018, 0.6, steel, 16)
        cyl("divider top", (x, WY - 0.25, 1.1), 0.018, 0.42, steel, 16, rot=(math.radians(90), 0, 0))
    floor_m = principled("floor", **{"Base Color": (*srgb("#8a857b"), 1), "Roughness": 0.55, "Coat Weight": 0.25, "Coat Roughness": 0.3})[0]
    box("floor", (0, 0, -0.05), (16, 12, 0.1), floor_m)
    box("ceiling", (0, 0, 2.95), (16, 12, 0.1), wall_m)
    lamp = emissive("ceiling light", "#f4f1ea", 1.4)
    area_light("ceiling fill", (0.3, 0.6, 2.8), 80, "#eef1f5", 3.0, (0.3, 1.4, 0.6))  # the car's own cool light
    for y in (-0.6, 1.0):
        box("light strip", (0, y, 2.89), (12, 0.18, 0.02), lamp)
    for x in (-2.6, 3.2):
        cyl("pole", (x, 0.3, 1.45), 0.032, 2.9, steel, 24)
    cyl("rail", (0, 1.2, 2.42), 0.022, 14, steel, 16, rot=(0, math.radians(90), 0))
    strap_m = principled("strap", **{"Base Color": (*srgb("#efebe3"), 1), "Roughness": 0.55})[0]
    for x in [-4.5 + i * 0.75 for i in range(13)]:
        sw = rng.uniform(-0.12, 0.12)  # the straps sway a little with the train
        box("strap", (x, 1.2, 2.25), (0.04, 0.012, 0.3), strap_m, rot=(sw, 0, 0))
        bpy.ops.mesh.primitive_torus_add(major_radius=0.07, minor_radius=0.013, location=(x, 1.2 - sw * 0.25, 2.04), rotation=(math.radians(90) + sw, 0, 0))
        bpy.context.active_object.data.materials.append(strap_m)
    # the camera-side wall: not seen, but its windows cut the low sun into shapes on the seat and wall
    FY = -2.2
    box("front lower", (0, FY, 0.55), (16, 0.1, 1.1), panel_m)
    box("front upper", (0, FY, 2.55), (16, 0.1, 0.5), wall_m)
    for x in (-5.4, -1.8, 1.8, 5.4):
        box("front pillar", (x, FY, 1.7), (0.7, 0.14, 1.2), wall_m)
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy, sun.color, sun.angle = 7.0, srgb("#ffbf80"), math.radians(0.8)
    so = link(bpy.data.objects.new("sun", sun))
    so.rotation_euler = Euler((math.radians(79), 0, math.radians(-24)))  # low, from behind the camera, slightly left
    # outside the far windows: the city in the dusk, flat and hazy (no glowing dots)
    bld_m = principled("buildings", **{"Base Color": (*srgb("#a7a9bb"), 1), "Roughness": 0.9})[0]
    win_quads = []
    for i in range(36):
        x = -22 + i * 1.3 + rng.uniform(-0.4, 0.4)
        h = rng.uniform(3, 10)
        w = rng.uniform(0.9, 1.7)
        by = rng.uniform(10, 18)
        tone = ["#a7a9bb", "#b8aab0", "#9ea7b5", "#c0b4ad"][i % 4]
        bm_ = principled(f"bld{i}", **{"Base Color": (*srgb(tone), 1), "Roughness": 0.9})[0]
        box("building", (x, by, h / 2 - 1), (w, w, h), bm_)
        for r_ in range(int(h * 1.6)):
            for c_ in range(3):
                if rng.uniform() < 0.85:
                    win_quads.append((x - w * 0.3 + c_ * w * 0.3, by - w / 2 - 0.01, -0.4 + r_ * 0.6, w * 0.09, 0.14))
    verts, faces = [], []
    for (cx, cy, cz, hw, hh) in win_quads:  # all the far windows as one flat mesh: quick to build
        k = len(verts)
        verts += [(cx - hw, cy, cz - hh), (cx + hw, cy, cz - hh), (cx + hw, cy, cz + hh), (cx - hw, cy, cz + hh)]
        faces.append((k, k + 1, k + 2, k + 3))
    wm = bpy.data.meshes.new("far windows")
    wm.from_pydata(verts, [], faces)
    wo = link(bpy.data.objects.new("far windows", wm))
    wo.data.materials.append(principled("far window", **{"Base Color": (*srgb("#7f8496"), 1), "Roughness": 0.3})[0])
    haze = bpy.data.materials.new("haze")
    haze.use_nodes = True
    hn = haze.node_tree
    hn.nodes.clear()
    vol = hn.nodes.new("ShaderNodeVolumePrincipled")
    vol.inputs["Density"].default_value = 0.035
    vol.inputs["Color"].default_value = (*srgb("#f7dccf"), 1)
    hn.links.new(vol.outputs[0], hn.nodes.new("ShaderNodeOutputMaterial").inputs["Volume"])
    hz = box("haze", (0, 14, 4), (60, 10, 12), haze)
    # a canvas tote bag on the seat beside him, built in its own space (open at the top, handles sewn to the rim,
    # green onions standing inside it) and then set down leaning on the backrest as one piece
    import bmesh
    tote_m, tb_ = principled("canvas", **{"Base Color": (*srgb("#d9cbb0"), 1), "Roughness": 0.95, "Sheen Weight": 0.4})
    fibres(tote_m.node_tree, tb_, 700, 0.5)
    BW, BD, BH = 0.3, 0.09, 0.32
    tm = bpy.data.meshes.new("tote")
    bm_ = bmesh.new()
    bmesh.ops.create_cube(bm_, size=1.0)
    bmesh.ops.scale(bm_, vec=(BW, BD, BH), verts=bm_.verts)
    bmesh.ops.delete(bm_, geom=[f for f in bm_.faces if f.normal.z > 0.9], context="FACES_ONLY")  # open mouth
    bmesh.ops.subdivide_edges(bm_, edges=bm_.edges[:], cuts=6, use_grid_fill=True)
    bm_.to_mesh(tm)
    bm_.free()
    tote = link(bpy.data.objects.new("tote", tm))
    tote.modifiers.new("wall", "SOLIDIFY").thickness = 0.004
    sb = tote.modifiers.new("sub", "SUBSURF")
    sb.levels = sb.render_levels = 2
    tx = bpy.data.textures.new("wrinkles", "CLOUDS")
    tx.noise_scale = 0.09
    dp = tote.modifiers.new("wrinkle", "DISPLACE")
    dp.texture, dp.strength, dp.texture_coords = tx, 0.014, "LOCAL"
    for pl in tote.data.polygons:
        pl.use_smooth = True
    tote.data.materials.append(tote_m)
    parts = [tote]
    for side in (-1, 1):  # front and back handle: each end sewn just inside the rim, the loop standing up
        hy = side * (BD / 2 + 0.004)
        cu = bpy.data.curves.new("handle", "CURVE")
        cu.dimensions, cu.bevel_depth, cu.bevel_resolution = "3D", 0.007, 2
        sp = cu.splines.new("NURBS")
        hp = [(-0.075, hy, BH / 2 - 0.035), (-0.08, hy, BH / 2 + 0.04), (-0.06, hy + side * 0.01, BH / 2 + 0.13),
              (0.06, hy + side * 0.01, BH / 2 + 0.13), (0.08, hy, BH / 2 + 0.04), (0.075, hy, BH / 2 - 0.035)]
        sp.points.add(len(hp) - 1)
        for i, q in enumerate(hp):
            sp.points[i].co = (*q, 1)
        sp.use_endpoint_u, sp.order_u = True, 4
        ho = link(bpy.data.objects.new("handle", cu))
        ho.data.materials.append(tote_m)
        parts.append(ho)
    def onion(nt, b):
        tc = nt.nodes.new("ShaderNodeTexCoord"); sp_ = nt.nodes.new("ShaderNodeSeparateXYZ"); nt.links.new(tc.outputs["Generated"], sp_.inputs[0])
        r = nt.nodes.new("ShaderNodeValToRGB")
        r.color_ramp.elements[0].position, r.color_ramp.elements[0].color = 0.42, (*srgb("#f3f0e2"), 1)
        r.color_ramp.elements[1].position, r.color_ramp.elements[1].color = 0.6, (*srgb("#4f8a3c"), 1)
        nt.links.new(sp_.outputs["Z"], r.inputs[0]); nt.links.new(r.outputs[0], b.inputs["Base Color"])
        b.inputs["Roughness"].default_value = 0.45
        b.inputs["Subsurface Weight"].default_value = 0.3
    on_m = bpy.data.materials.new("green onion"); on_m.use_nodes = True
    onion(on_m.node_tree, on_m.node_tree.nodes["Principled BSDF"])
    for k, (ox, oy, tilt) in enumerate(((-0.085, 0.012, 13), (-0.015, -0.012, 1), (0.06, 0.01, -12))):
        ln_ = 0.52 - k * 0.04
        # bottom end deep in the bag (z = -0.1), leaning back a little toward the backrest
        o_ = cyl("green onion", (ox, oy, -0.1 + ln_ / 2), 0.015 - k * 0.0015, ln_, on_m, 16, rot=(math.radians(-6), math.radians(tilt), 0))
        o_.location = Vector((ox, oy, -0.1)) + o_.matrix_world.to_3x3() @ Vector((0, 0, ln_ / 2))
        parts.append(o_)
    tote_rig = link(bpy.data.objects.new("tote rig", None))
    for o_ in parts:
        o_.parent = tote_rig
    tote_rig.location = (1.0, WY - 0.3, 0.54 + BH / 2 + 0.005)
    tote_rig.rotation_euler = Euler((math.radians(-9), math.radians(-7), math.radians(6)))
    # Mallow: 72 cm, sitting against the backrest, head leaning a little toward the window
    rig.scale = (0.36, 0.36, 0.36)
    rig.location = (0.25, WY - 0.33, 0.54)
    rig.rotation_euler = Euler((math.radians(-4), math.radians(5), math.radians(-10)))
    return {"target": Vector((0.25, WY - 0.45, 0.85))}


def place_default():
    raise SystemExit(f"place {PLACE!r} has no second look yet")


info = {"subway": place_subway}.get(PLACE, place_default)()
stage("place")

# ================================================================ camera: a person's eye level, off to the side
cam = bpy.data.cameras.new("cam")
cam_o = link(bpy.data.objects.new("cam", cam))
target = info["target"]
if VIEW == "wide":   # Mallow left of centre; the replies sit on the right
    cam.lens = 40
    cam_o.location = target + Vector((0.75, -2.3, 0.45))
    look = target + Vector((0.42, 0, 0.12))
else:                # phone: Mallow in the upper half
    cam.lens = 35
    # phones are narrower than 9:16 and the picture is cropped at both sides, so keep Mallow near the middle
    cam_o.location = target + Vector((0.4, -2.1, 0.3))
    look = target + Vector((0.1, 0, -0.3))
look_at(cam_o, look)
cam.dof.use_dof = True
cam.dof.aperture_fstop = 4.0
cam.dof.focus_distance = (target - cam_o.location).length
scene.camera = cam_o

# ================================================================ render
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = SPP
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 8
scene.cycles.volume_bounces = 1
scene.cycles.caustics_reflective = scene.cycles.caustics_refractive = False
scene.cycles.volume_step_rate = 4.0
scene.cycles_curves.shape = "RIBBONS"
scene.cycles_curves.subdivisions = 1
scene.render.resolution_x, scene.render.resolution_y = W, H
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.render.filepath = OUT
for vt in ("AgX", "Filmic"):
    try:
        scene.view_settings.view_transform = vt
        break
    except TypeError:
        continue
for look_name in ("AgX - Base Contrast", "AgX - Medium Low Contrast"):
    try:
        scene.view_settings.look = look_name
        break
    except TypeError:
        continue
# ---------------------------------------------------------------- where the face, head and jar land in the picture
from bpy_extras.object_utils import world_to_camera_view
bpy.context.view_layer.update()
RM = rig.matrix_world


def to_px(local):
    c = world_to_camera_view(scene, cam_o, RM @ Vector(local))
    return c.x * W, (1 - c.y) * H


def face_rect():
    """Pixel box around everything an expression can change (eyes, brows, mouth), with a margin."""
    pts = [on_skin(x, z)[0] for x in (-0.4, -0.2, 0, 0.2, 0.4) for z in (1.22, 1.3, 1.5, 1.72)]
    xs, ys = zip(*(to_px(q) for q in pts))
    m = 0.015 * max(W, H)
    return [max(0, min(xs) - m), max(0, min(ys) - m), min(W, max(xs) + m), min(H, max(ys) + m)]


meta = {"w": W, "h": H, "face": [round(v) for v in face_rect()],
        "head": [round(v) for v in to_px(on_skin(0.3, 1.8)[0])],
        "jar": [round(v) for v in to_px(JAR + Vector((0, 0, 0.17)))]}
if MODE == "patch":
    x0, y0, x1, y1 = meta["face"]
    scene.render.use_border = True
    scene.render.use_crop_to_border = True
    scene.render.border_min_x, scene.render.border_max_x = x0 / W, x1 / W
    scene.render.border_min_y, scene.render.border_max_y = 1 - y1 / H, 1 - y0 / H
else:
    import json
    with open(OUT.rsplit(".", 1)[0] + ".json", "w") as f:
        json.dump(meta, f)
print("meta", meta, flush=True)
stage("render start")
bpy.ops.render.render(write_still=True)
stage("render end")
print("done", OUT)
