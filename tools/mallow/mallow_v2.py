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
- The camera sits a little to the side at a person's eye level, with only mild depth of field. On wide screens Mallow
  sits in the middle, a little above centre, so the talk box fits under him.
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


def ground_hair(plane, count, length, mat_index, seed=3, child=8, clear=()):
    """Grass or moss as particle hair on a ground patch (hair is sized in object space, so the scale is applied first)."""
    for o_ in bpy.context.selected_objects:
        o_.select_set(False)
    bpy.context.view_layer.objects.active = plane
    plane.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    plane.select_set(False)
    if clear:
        vg = plane.vertex_groups.new(name="grow")
        for v in plane.data.vertices:
            w = plane.matrix_world @ v.co
            inside = any(((w.x - cx) / rx) ** 2 + ((w.y - cy) / ry) ** 2 < 1 for cx, cy, rx, ry in clear)
            vg.add([v.index], 0.0 if inside else 1.0, "REPLACE")
    plane.modifiers.new("hair", "PARTICLE_SYSTEM")
    ps = plane.particle_systems[-1]
    ps.seed = seed
    st = ps.settings
    st.type, st.count, st.hair_length = "HAIR", count, length
    st.use_advanced_hair = True
    st.factor_random = 0.0  # random velocity makes some strands metres long; the roughness below varies them instead
    st.normal_factor = 1.0
    st.length_random = 0.5
    st.child_type = "INTERPOLATED"
    st.child_percent = st.rendered_child_count = child
    st.child_length = 0.85
    st.child_length_threshold = 0.5
    st.roughness_1 = 0.01
    st.roughness_2 = 0.25
    st.roughness_2_size = 0.6
    st.roughness_endpoint = 0.02
    st.root_radius, st.tip_radius, st.radius_scale = 1.0, 0.0, 0.004
    st.material = mat_index
    st.hair_step, st.render_step, st.display_step = 3, 3, 3
    if clear:
        plane.particle_systems[-1].vertex_group_density = "grow"
    st.hair_length = length  # set last: switching on the advanced options resets it


def strand_mat(name, lo, hi):
    """Hair colour varying strand to strand, darker at the root."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    hi_ = nt.nodes.new("ShaderNodeHairInfo")
    r = nt.nodes.new("ShaderNodeValToRGB")
    r.color_ramp.elements[0].color, r.color_ramp.elements[1].color = (*srgb(lo), 1), (*srgb(hi), 1)
    nt.links.new(hi_.outputs["Random"], r.inputs[0])
    dark = nt.nodes.new("ShaderNodeMix"); dark.data_type = "RGBA"; dark.blend_type = "MULTIPLY"
    inv = nt.nodes.new("ShaderNodeMath"); inv.operation = "SUBTRACT"; inv.inputs[0].default_value = 1.0
    nt.links.new(hi_.outputs["Intercept"], inv.inputs[1])
    pw = nt.nodes.new("ShaderNodeMath"); pw.operation = "MULTIPLY"; pw.inputs[1].default_value = 0.55
    nt.links.new(inv.outputs[0], pw.inputs[0])
    nt.links.new(pw.outputs[0], dark.inputs[0])
    nt.links.new(r.outputs[0], dark.inputs[6])
    dark.inputs[7].default_value = (0.35, 0.35, 0.3, 1)
    nt.links.new(dark.outputs[2], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.6
    b.inputs["Subsurface Weight"].default_value = 0.2
    return m


def noisy_mat(name, a, b_, scale=8.0, rough=0.9, bump=0.3, bscale=60.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    n = nt.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = scale; n.inputs["Detail"].default_value = 6
    r = nt.nodes.new("ShaderNodeValToRGB")
    r.color_ramp.elements[0].color, r.color_ramp.elements[1].color = (*srgb(a), 1), (*srgb(b_), 1)
    nt.links.new(n.outputs["Fac"], r.inputs[0]); nt.links.new(r.outputs[0], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = rough
    fibres(nt, b, bscale, bump)
    return m


def haze_box(name, loc, size, density, color):
    hz_m = bpy.data.materials.new(name)
    hz_m.use_nodes = True
    hn = hz_m.node_tree
    hn.nodes.clear()
    vol = hn.nodes.new("ShaderNodeVolumePrincipled")
    vol.inputs["Density"].default_value = density
    vol.inputs["Color"].default_value = (*srgb(color), 1)
    hn.links.new(vol.outputs[0], hn.nodes.new("ShaderNodeOutputMaterial").inputs["Volume"])
    return box(name, loc, size, hz_m)


def blob(name, loc, scale, mat, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    for pl in o.data.polygons:
        pl.use_smooth = True
    o.data.materials.append(mat)
    return o


def cloth_sheet(name, loc, size, mat, rot_z=0.0, wrinkle=0.012):
    """A flat cloth laid on the ground: a subdivided plane with soft wrinkles."""
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=(0, 0, rot_z))
    o = bpy.context.active_object
    o.name = name
    o.scale = (size[0], size[1], 1)
    sd = o.modifiers.new("sub", "SUBSURF"); sd.subdivision_type = "SIMPLE"; sd.levels = sd.render_levels = 5
    tx = bpy.data.textures.new(name + " wrinkles", "CLOUDS"); tx.noise_scale = 0.18
    dp = o.modifiers.new("wrinkle", "DISPLACE"); dp.texture, dp.strength = tx, wrinkle
    o.modifiers.new("thick", "SOLIDIFY").thickness = 0.006
    for pl in o.data.polygons:
        pl.use_smooth = True
    o.data.materials.append(mat)
    return o


def pattern_mat(name, kind, c1, c2, scale, rough=0.9):
    """Cloth with a woven pattern: gingham (checks) or stripes, in object space."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ"); nt.links.new(tc.outputs["Object"], sep.inputs[0])
    def band(axis):
        mul = nt.nodes.new("ShaderNodeMath"); mul.operation = "MULTIPLY"; mul.inputs[1].default_value = scale
        nt.links.new(sep.outputs[axis], mul.inputs[0])
        fr = nt.nodes.new("ShaderNodeMath"); fr.operation = "FRACT"; nt.links.new(mul.outputs[0], fr.inputs[0])
        gt = nt.nodes.new("ShaderNodeMath"); gt.operation = "GREATER_THAN"; gt.inputs[1].default_value = 0.5
        nt.links.new(fr.outputs[0], gt.inputs[0])
        return gt
    bx = band("X")
    if kind == "gingham":
        by = band("Y")
        add = nt.nodes.new("ShaderNodeMath"); add.operation = "ADD"
        nt.links.new(bx.outputs[0], add.inputs[0]); nt.links.new(by.outputs[0], add.inputs[1])
        k = nt.nodes.new("ShaderNodeMath"); k.operation = "MULTIPLY"; k.inputs[1].default_value = 0.5
        nt.links.new(add.outputs[0], k.inputs[0])
        fac = k
    else:
        fac = bx
    r = nt.nodes.new("ShaderNodeValToRGB")
    r.color_ramp.elements[0].color, r.color_ramp.elements[1].color = (*srgb(c1), 1), (*srgb(c2), 1)
    nt.links.new(fac.outputs[0], r.inputs[0]); nt.links.new(r.outputs[0], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = rough
    b.inputs["Sheen Weight"].default_value = 0.5
    fibres(nt, b, 600, 0.3)
    return m


def sun_light(energy, color, elev, azim, angle=1.5):
    sl = bpy.data.lights.new("sun", "SUN")
    sl.energy, sl.color, sl.angle = energy, srgb(color), math.radians(angle)
    o = link(bpy.data.objects.new("sun", sl))
    o.rotation_euler = Euler((math.radians(90 - elev), 0, math.radians(azim)))
    return o


def seat_mallow(x, y, z, tilt=(-4, 5, -10)):
    rig.scale = (0.36, 0.36, 0.36)
    rig.location = (x, y, z)
    rig.rotation_euler = Euler(tuple(math.radians(a) for a in tilt))
    return {"target": Vector((x, y - 0.12, z + 0.31))}


def place_meadow():
    """A picnic in the late afternoon: Mallow sits on a gingham blanket in the grass, a thermos and a paperback
    beside him, low hills and a line of trees far off in the haze."""
    sky_world(1.0, "#cfdcea")
    sun_light(4.2, "#ffd9a8", 24, -35)
    soil = noisy_mat("soil", "#5d6a35", "#7b7f45", 3, 0.95, 0.2)
    grass = strand_mat("grass", "#6f9a3e", "#a9b85a")
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 4, 0))
    g = bpy.context.active_object
    g.scale = (40, 40, 1)
    g.data.materials.append(soil)
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=140, y_subdivisions=120, size=1, location=(0.6, 0.8, 0.0))
    gp = bpy.context.active_object
    gp.scale = (7, 6, 1)
    gp.data.materials.append(soil)
    gp.data.materials.append(grass)
    ground_hair(gp, 30000, 0.14, 2, child=10, clear=((0.35, 0.15, 0.82, 0.68),))
    # the blanket pushes the grass flat where it lies: no hair under it (a raised sheet covers it)
    blanket = cloth_sheet("blanket", (0.35, 0.15, 0.05), (1.5, 1.2), pattern_mat("gingham", "gingham", "#f6efe3", "#e7a9b3", 9), math.radians(8), 0.01)
    # a thermos and a paperback on the blanket
    tin = principled("thermos", **{"Base Color": (*srgb("#9dbfae"), 1), "Roughness": 0.55, "Coat Weight": 0.2})[0]
    cyl("thermos", (0.85, 0.05, 0.16), 0.045, 0.22, tin, 32)
    cyl("cap", (0.85, 0.05, 0.285), 0.047, 0.035, principled("cap", **{"Base Color": (*srgb("#f2efe6"), 1), "Roughness": 0.5})[0], 32)
    book_m = principled("book", **{"Base Color": (*srgb("#d6735f"), 1), "Roughness": 0.8})[0]
    box("book", (-0.42, -0.22, 0.075), (0.15, 0.22, 0.025), book_m, 0.004, 2, rot=(0, 0, math.radians(-22)))
    box("pages", (-0.42, -0.22, 0.075), (0.145, 0.212, 0.022), principled("pages", **{"Base Color": (*srgb("#f3ecdc"), 1), "Roughness": 0.9})[0], 0.002, 1, rot=(0, 0, math.radians(-22)))
    # daisies dotted in the grass
    petal = principled("petal", **{"Base Color": (*srgb("#fbf8f0"), 1), "Roughness": 0.6, "Subsurface Weight": 0.3})[0]
    eye = principled("daisy eye", **{"Base Color": (*srgb("#e8b83c"), 1), "Roughness": 0.7})[0]
    for i in range(28):
        x, y = rng.uniform(-2.5, 3.5), rng.uniform(-0.9, 3.5)
        if -0.5 < x < 1.3 and -0.5 < y < 0.8:
            continue
        h = rng.uniform(0.1, 0.17)
        cyl("daisy", (x, y, h / 2), 0.012, 0.004 + 0.0, petal, 12)
        d = cyl("daisy head", (x, y, h), 0.028, 0.006, petal, 16, rot=(rng.uniform(-0.4, 0.4), rng.uniform(-0.4, 0.4), 0))
        cyl("daisy eye", (x, y, h + 0.005), 0.01, 0.008, eye, 12, rot=tuple(d.rotation_euler))
    # far off: soft hills and a tree line, in the haze
    hill = noisy_mat("hill", "#6f9150", "#8aa65e", 2, 0.95, 0.1)
    for (x, y, sx, sz) in ((-18, 46, 22, 5.0), (10, 52, 26, 6.5), (32, 44, 16, 4.0)):
        blob("hill", (x, y, -2.0), (sx, 10, sz), hill)
    haze_box("haze", (0, 24, 4), (100, 36, 14), 0.02, "#f2e6d8")
    return seat_mallow(0.25, 0.25, 0.06)


def place_forest():
    """A late-afternoon walk: Mallow rests on a cut stump in a clearing, fallen leaves about, a few mushrooms by the roots,
    light coming down between tall trunks through a thin mist."""
    sky_world(0.7, "#d6e2c8")
    sun_light(5.5, "#ffe2b0", 34, -40, 2.0)
    litter = noisy_mat("litter", "#5b4a33", "#7a6340", 14, 0.95, 0.5, 90)
    moss = strand_mat("moss", "#3f5a28", "#6c8540")
    # the forest floor is green all the way back: a mossy ground colour, and a sparser, coarser grass further off
    floor = noisy_mat("forest floor", "#34461f", "#55652e", 6, 0.95, 0.4, 60)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 6, 0))
    g = bpy.context.active_object
    g.scale = (50, 50, 1)
    g.data.materials.append(floor)
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=60, y_subdivisions=60, size=1, location=(0.5, 11.5, -0.002))
    fp = bpy.context.active_object
    fp.scale = (24, 16, 1)
    fp.data.materials.append(floor)
    fp.data.materials.append(moss)
    ground_hair(fp, 40000, 0.08, 2, seed=7, child=6)
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=100, y_subdivisions=90, size=1, location=(0.3, 1.2, 0.0))
    mp = bpy.context.active_object
    mp.scale = (6, 5, 1)
    mp.data.materials.append(litter)
    mp.data.materials.append(moss)
    ground_hair(mp, 6000, 0.045, 2, child=6, clear=((0.25, 0.3, 0.5, 0.5),))
    # the stump: bark round the side, rings on the cut top
    bark = noisy_mat("bark", "#2f261d", "#55463a", 30, 0.95, 0.9, 40)
    st = cyl("stump", (0.25, 0.3, 0.2), 0.46, 0.4, bark, 48)
    top_m = bpy.data.materials.new("rings"); top_m.use_nodes = True
    tn = top_m.node_tree; tb_ = tn.nodes["Principled BSDF"]
    wv = tn.nodes.new("ShaderNodeTexWave"); wv.wave_type = "RINGS"; wv.inputs["Scale"].default_value = 9; wv.inputs["Distortion"].default_value = 1.5
    tco = tn.nodes.new("ShaderNodeTexCoord"); tn.links.new(tco.outputs["Object"], wv.inputs["Vector"])
    rr_ = tn.nodes.new("ShaderNodeValToRGB")
    rr_.color_ramp.elements[0].color, rr_.color_ramp.elements[1].color = (*srgb("#a7825a"), 1), (*srgb("#bf9d72"), 1)
    tn.links.new(wv.outputs["Fac"], rr_.inputs[0]); tn.links.new(rr_.outputs[0], tb_.inputs["Base Color"])
    tb_.inputs["Roughness"].default_value = 0.85
    top = cyl("stump top", (0.25, 0.3, 0.405), 0.43, 0.012, top_m, 48)
    # tall trunks behind and to the sides
    for i in range(60):
        x, y = rng.uniform(-10, 12), rng.uniform(2.2, 22)
        if abs(x - 0.3) < 1.0 and y < 4:
            continue
        r_ = rng.uniform(0.18, 0.45)
        cyl("trunk", (x, y, 7), r_, 14, bark, 24)
    # a canopy out of frame that lets the light through in patches
    canopy = principled("canopy", **{"Base Color": (*srgb("#3f5a2c"), 1), "Roughness": 0.9})[0]
    for i in range(60):
        x, y = rng.uniform(-12, 12), rng.uniform(-6, 16)
        r_ = rng.uniform(1.2, 2.4)
        blob("leaves", (x, y, rng.uniform(8, 11)), (r_, r_, r_ * 0.6), canopy)
    # fallen leaves
    LEAF = ["#c8763b", "#d99a45", "#a8552f", "#b98a4a", "#8f6a3a"]
    for i in range(140):
        x, y = rng.uniform(-1.8, 2.8), rng.uniform(-0.8, 3.0)
        if (x - 0.25) ** 2 + (y - 0.3) ** 2 < 0.25:
            continue
        lm = principled(f"leaf{i % 5}", **{"Base Color": (*srgb(LEAF[i % 5]), 1), "Roughness": 0.8, "Subsurface Weight": 0.2})[0]
        box("leaf", (x, y, 0.004), (0.06, 0.035, 0.002), lm, 0, 1, rot=(rng.uniform(-0.2, 0.2), rng.uniform(-0.2, 0.2), rng.uniform(0, math.pi)))
    # mushrooms by the stump
    cap_m = principled("mushroom cap", **{"Base Color": (*srgb("#b5673f"), 1), "Roughness": 0.6, "Subsurface Weight": 0.2})[0]
    stem_m = principled("mushroom stem", **{"Base Color": (*srgb("#efe6d2"), 1), "Roughness": 0.7})[0]
    for (x, y, h) in ((0.78, 0.05, 0.07), (0.86, 0.14, 0.05), (-0.3, 0.55, 0.06)):
        cyl("stem", (x, y, h / 2), 0.011, h, stem_m, 16)
        blob("cap", (x, y, h), (0.035, 0.035, 0.02), cap_m)
    haze_box("mist", (0, 12, 5), (44, 20, 12), 0.03, "#f1ead6")
    return seat_mallow(0.25, 0.3, 0.412, (-3, 4, -8))


def place_rain():
    """Waiting out the rain: Mallow sits on the bench of a glass bus shelter in the early evening, a yellow umbrella
    leaning beside him, the pavement wet and the street behind him soft in the drizzle."""
    sky_world(0.35, "#6f7f94")
    steel = principled("steel", **{"Base Color": (*srgb("#b9c0c7"), 1), "Roughness": 0.3, "Metallic": 1.0})[0]
    glass = principled("shelter glass", **{"Base Color": (1, 1, 1, 1), "Roughness": 0.05, "Transmission Weight": 1.0, "IOR": 1.45})[0]
    # wet pavement: dark, with puddles where it is smooth as a mirror
    pav = bpy.data.materials.new("wet pavement"); pav.use_nodes = True
    pn = pav.node_tree; pb = pn.nodes["Principled BSDF"]
    nz = pn.nodes.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 1.2; nz.inputs["Detail"].default_value = 4
    rr_ = pn.nodes.new("ShaderNodeValToRGB")
    rr_.color_ramp.elements[0].position, rr_.color_ramp.elements[1].position = 0.48, 0.56
    rr_.color_ramp.elements[0].color, rr_.color_ramp.elements[1].color = (0.03, 0.03, 0.03, 1), (0.42, 0.42, 0.42, 1)
    pn.links.new(nz.outputs["Fac"], rr_.inputs[0]); pn.links.new(rr_.outputs[0], pb.inputs["Roughness"])
    pb.inputs["Base Color"].default_value = (*srgb("#3e4147"), 1)
    fibres(pn, pb, 200, 0.15)
    box("pavement", (0, 4, -0.05), (30, 30, 0.1), pav)
    box("kerb", (0, -1.3, 0.04), (30, 0.2, 0.08), principled("kerb", **{"Base Color": (*srgb("#8d8f92"), 1), "Roughness": 0.5})[0])
    # the shelter
    SY = 0.85
    box("back glass", (0.3, SY, 1.15), (3.4, 0.02, 1.9), glass)
    box("roof", (0.3, SY - 0.45, 2.3), (3.6, 1.2, 0.06), principled("roof", **{"Base Color": (*srgb("#4a5058"), 1), "Roughness": 0.6})[0], 0.01)
    for x in (-1.4, 2.0):
        box("post", (x, SY, 1.15), (0.06, 0.06, 2.3), steel, 0.005)
        box("side glass", (x, SY - 0.45, 1.2), (0.02, 0.9, 1.6), glass)
    wood = noisy_mat("bench wood", "#8a6342", "#a67b52", 20, 0.6, 0.2, 80)
    for k in range(3):
        box("slat", (0.3, SY - 0.15 - k * 0.1, 0.5), (2.4, 0.085, 0.035), wood, 0.008)
    for x in (-0.8, 1.4):
        box("bench leg", (x, SY - 0.25, 0.25), (0.05, 0.3, 0.5), steel, 0.005)
    # the poster on the side panel
    ad = bpy.data.materials.new("advert"); ad.use_nodes = True
    an = ad.node_tree; ab = an.nodes["Principled BSDF"]
    img = an.nodes.new("ShaderNodeTexImage")
    img.image = bpy.data.images.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), "places", "advert.png"))
    an.links.new(img.outputs["Color"], ab.inputs["Base Color"])
    ab.inputs["Roughness"].default_value = 0.4
    bpy.ops.mesh.primitive_plane_add(size=1, location=(-1.37, SY - 0.45, 1.25), rotation=(math.radians(90), 0, math.radians(90)))
    po = bpy.context.active_object
    po.scale = (0.75, 1.1, 1)
    po.data.materials.append(ad)
    # the shelter's own light under the roof, and a warm shop window across the street
    lamp = emissive("shelter light", "#eef2f6", 4.0)
    box("light strip", (0.3, SY - 0.45, 2.26), (2.8, 0.08, 0.015), lamp)
    area_light("shelter fill", (0.3, SY - 0.4, 2.2), 140, "#e9eef5", 2.5, (0.3, SY - 0.3, 0.5))
    area_light("street", (-2.5, -3.5, 3.0), 220, "#ffcf9a", 4.0, (0.3, SY, 0.8))
    # the street behind: buildings and a few lit windows, blurred by the distance and the drizzle
    for i in range(18):
        x = -14 + i * 1.7 + rng.uniform(-0.3, 0.3)
        h = rng.uniform(4, 9)
        tone = ["#59606b", "#646872", "#535a66"][i % 3]
        box("building", (x, rng.uniform(7, 9), h / 2), (1.5, 1.5, h), principled(f"bld{i}", **{"Base Color": (*srgb(tone), 1), "Roughness": 0.8})[0])
        for r_ in range(int(h / 1.2)):
            if rng.uniform() < 0.35:
                box("window", (x + rng.uniform(-0.4, 0.4), 6.2, 0.8 + r_ * 1.2), (0.3, 0.02, 0.36), emissive(f"win{i}{r_}", "#ffd9a0", rng.uniform(0.25, 0.6)))
    # rain: thin falling streaks, most of them in the open in front of and beyond the shelter
    drop = principled("rain", **{"Base Color": (*srgb("#dfe6ee"), 1), "Roughness": 0.2, "Transmission Weight": 0.5, "IOR": 1.33})[0]
    verts, faces = [], []
    for i in range(3000):
        x, y, z = rng.uniform(-3.5, 4.5), rng.uniform(-2.2, 6.0), rng.uniform(0, 3.2)
        if y < SY - 1.05 or (-1.4 < x < 2.0 and y < SY + 0.1 and z < 2.35):
            continue  # none under the roof, and none between the camera and the shelter
        L, w = rng.uniform(0.12, 0.22), 0.0022
        k = len(verts)
        verts += [(x - w, y, z), (x + w, y, z), (x + w + 0.01, y, z + L), (x - w + 0.01, y, z + L)]
        faces.append((k, k + 1, k + 2, k + 3))
    rm = bpy.data.meshes.new("rain")
    rm.from_pydata(verts, [], faces)
    link(bpy.data.objects.new("rain", rm)).data.materials.append(drop)
    # a closed yellow umbrella leaning on the bench beside him
    um = principled("umbrella", **{"Base Color": (*srgb("#f0c23b"), 1), "Roughness": 0.45, "Coat Weight": 0.4})[0]
    hd = principled("handle", **{"Base Color": (*srgb("#5a3d2a"), 1), "Roughness": 0.5})[0]
    ur = link(bpy.data.objects.new("umbrella rig", None))
    bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=0.012, radius2=0.05, depth=0.6, location=(0, 0, 0.36))
    c_ = bpy.context.active_object; c_.data.materials.append(um); c_.parent = ur
    sh = cyl("shaft", (0, 0, 0.45), 0.006, 0.9, steel, 12); sh.parent = ur
    cyl("tip", (0, 0, 0.03), 0.004, 0.06, steel, 8).parent = ur
    cyl("strap", (0, 0, 0.5), 0.047, 0.03, um, 16).parent = ur
    bpy.ops.mesh.primitive_torus_add(major_radius=0.04, minor_radius=0.011, location=(0.04, 0, 0.9), rotation=(math.radians(90), 0, 0))
    hk = bpy.context.active_object; hk.data.materials.append(hd); hk.parent = ur
    ur.location = (0.66, SY - 0.2, 0.56)
    ur.rotation_euler = Euler((0, math.radians(90), math.radians(-14)))  # lying on the bench beside him
    haze_box("drizzle", (0, 6, 3), (30, 6, 8), 0.05, "#aeb8c6")
    return seat_mallow(0.15, SY - 0.33, 0.535)


def place_beach():
    """The end of a beach day: Mallow sits on a striped towel in the sand, a small bucket and spade beside him,
    the sea calm behind him under a low, warm sun."""
    sky_world(1.0, "#95bfe6")
    sun_light(4.5, "#ffd7a6", 22, -40)
    sand = bpy.data.materials.new("sand"); sand.use_nodes = True
    sn = sand.node_tree; sb_ = sn.nodes["Principled BSDF"]
    nz = sn.nodes.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 6; nz.inputs["Detail"].default_value = 6
    rr_ = sn.nodes.new("ShaderNodeValToRGB")
    rr_.color_ramp.elements[0].color, rr_.color_ramp.elements[1].color = (*srgb("#d9c39b"), 1), (*srgb("#e8d7b4"), 1)
    sn.links.new(nz.outputs["Fac"], rr_.inputs[0]); sn.links.new(rr_.outputs[0], sb_.inputs["Base Color"])
    sb_.inputs["Roughness"].default_value = 0.95
    wv = sn.nodes.new("ShaderNodeTexWave"); wv.inputs["Scale"].default_value = 2.5; wv.inputs["Distortion"].default_value = 6
    grain = sn.nodes.new("ShaderNodeTexNoise"); grain.inputs["Scale"].default_value = 700
    bm1 = sn.nodes.new("ShaderNodeBump"); bm1.inputs["Strength"].default_value = 0.15
    bm2 = sn.nodes.new("ShaderNodeBump"); bm2.inputs["Strength"].default_value = 0.3
    sn.links.new(wv.outputs["Fac"], bm1.inputs["Height"]); sn.links.new(grain.outputs["Fac"], bm2.inputs["Height"])
    sn.links.new(bm1.outputs[0], bm2.inputs["Normal"]); sn.links.new(bm2.outputs[0], sb_.inputs["Normal"])
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 2, 0))
    sp = bpy.context.active_object
    sp.scale = (40, 14, 1)
    sp.data.materials.append(sand)
    # wet sand near the water line, then the sea
    wet = principled("wet sand", **{"Base Color": (*srgb("#a99371"), 1), "Roughness": 0.25})[0]
    box("wet sand", (0, 9.4, -0.01), (60, 1.2, 0.02), wet)
    sea = bpy.data.materials.new("sea"); sea.use_nodes = True
    en = sea.node_tree; eb = en.nodes["Principled BSDF"]
    eb.inputs["Base Color"].default_value = (*srgb("#1f7f9e"), 1)
    eb.inputs["Roughness"].default_value = 0.18
    eb.inputs["Specular IOR Level"].default_value = 0.12
    ew = en.nodes.new("ShaderNodeTexWave"); ew.inputs["Scale"].default_value = 0.6; ew.inputs["Distortion"].default_value = 4; ew.inputs["Detail"].default_value = 4
    tco = en.nodes.new("ShaderNodeTexCoord"); en.links.new(tco.outputs["Object"], ew.inputs["Vector"])
    ebm = en.nodes.new("ShaderNodeBump"); ebm.inputs["Strength"].default_value = 0.08
    en.links.new(ew.outputs["Fac"], ebm.inputs["Height"]); en.links.new(ebm.outputs[0], eb.inputs["Normal"])
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 60, -0.02))
    so_ = bpy.context.active_object
    so_.scale = (200, 100, 1)
    so_.data.materials.append(sea)
    # a thin line of foam where the water meets the sand
    foam = principled("foam", **{"Base Color": (*srgb("#f4f2ea"), 1), "Roughness": 0.6})[0]
    verts, faces = [], []
    xs = np.linspace(-30, 30, 240)
    for i, x in enumerate(xs):
        y = 10.0 + 0.15 * math.sin(x * 0.7) + 0.08 * math.sin(x * 2.3 + 1)
        wdt = 0.05 + 0.04 * (0.5 + 0.5 * math.sin(x * 1.7))
        verts += [(x, y - wdt, 0.0), (x, y + wdt, 0.0)]
        if i:
            k = 2 * i
            faces.append((k - 2, k, k + 1, k - 1))
    fm = bpy.data.meshes.new("foam")
    fm.from_pydata(verts, [], faces)
    link(bpy.data.objects.new("foam", fm)).data.materials.append(foam)
    # the towel, the bucket and spade, two shells
    towel = cloth_sheet("towel", (0.3, 0.2, 0.03), (1.4, 0.9), pattern_mat("stripes", "stripes", "#f6efe3", "#ee9fb2", 5), math.radians(-6), 0.008)
    bucket_m = principled("bucket", **{"Base Color": (*srgb("#7fb6d6"), 1), "Roughness": 0.35, "Coat Weight": 0.3})[0]
    bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=0.075, radius2=0.095, depth=0.15, location=(0.95, -0.05, 0.075))
    bk = bpy.context.active_object
    bk.data.materials.append(bucket_m)
    bk.modifiers.new("wall", "SOLIDIFY").thickness = 0.005
    box("sand in bucket", (0.95, -0.05, 0.13), (0.15, 0.15, 0.01), sand, 0.0)
    spade_m = principled("spade", **{"Base Color": (*srgb("#f2a65a"), 1), "Roughness": 0.4})[0]
    box("spade", (1.12, 0.12, 0.012), (0.07, 0.11, 0.008), spade_m, 0.003, rot=(0, 0, math.radians(30)))
    box("spade handle", (1.05, 0.25, 0.015), (0.02, 0.18, 0.014), spade_m, 0.004, rot=(0, 0, math.radians(30)))
    shell = principled("shell", **{"Base Color": (*srgb("#f1d9c9"), 1), "Roughness": 0.5, "Subsurface Weight": 0.3})[0]
    for (x, y) in ((-0.55, -0.35), (1.35, -0.4)):
        blob("shell", (x, y, 0.008), (0.028, 0.022, 0.012), shell, (0, 0, rng.uniform(0, 3)))
    haze_box("sea haze", (0, 60, 3), (200, 40, 10), 0.004, "#f0e3d4")
    return seat_mallow(0.3, 0.25, 0.04)


def place_default():
    raise SystemExit(f"place {PLACE!r} has no second look yet")


info = {"subway": place_subway, "meadow": place_meadow, "forest": place_forest, "rain": place_rain, "beach": place_beach}.get(PLACE, place_default)()
stage("place")

# ================================================================ camera: a person's eye level, off to the side
cam = bpy.data.cameras.new("cam")
cam_o = link(bpy.data.objects.new("cam", cam))
target = info["target"]
if VIEW == "wide":   # Mallow in the middle, a little above centre, so the talk box fits under him
    cam.lens = float(os.environ.get("LENS", 40))
    cam_o.location = target + Vector((float(os.environ.get("CX", 0.6)), -float(os.environ.get("CD", 2.9)), 0.45))
    look = target + Vector((float(os.environ.get("LX", 0.0)), 0, float(os.environ.get("LZ", -0.1))))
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
