"""Nine-module device. Run: python build.py <out.glb>   (needs `pip install bpy segno`)
Every module m1..m9 has a tray, its own internals (inner) and, for most, a glass cap (cap), so the page can pull the layers apart."""
import bpy, math, random, sys, os
from mathutils import Vector
import segno

OUT = os.path.abspath(sys.argv[1]); random.seed(4)
bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection; R = math.radians; TAU = 2 * math.pi

NAMES = 'titan bright black ceramic glass lens coat accent mirror ink pale'.split()   # looks are set in the page
M = {n: bpy.data.materials.new(n) for n in NAMES}

def group(name, parent=None, loc=(0, 0, 0)):
    e = bpy.data.objects.new(name, None); col.objects.link(e); e.parent = parent; e.location = loc; return e
def add(name, verts, faces, material, parent, loc=(0, 0, 0), rot=(0, 0, 0), angle=32):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces); me.update()
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.set_sharp_from_angle(angle=R(angle)); me.materials.append(M[material])
    o = bpy.data.objects.new(name, me); col.objects.link(o); o.parent = parent; o.location = loc; o.rotation_euler = rot; return o
def loft(rings, close=True):
    """solid from stacked rings of equal point count"""
    n = len(rings[0]); v = [p for r in rings for p in r]
    f = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(len(rings) - 1) for i in range(n)]
    if close: f += [tuple(reversed(range(n))), tuple((len(rings) - 1) * n + i for i in range(n))]
    return v, f
def rrect(w, h, r, z, seg=9):
    r = min(r, w / 2 - 1e-4, h / 2 - 1e-4)
    return [(sx * (w / 2 - r) + r * math.cos(a), sy * (h / 2 - r) + r * math.sin(a), z)
            for q, (sx, sy) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)]) for a in [(q + k / seg) * math.pi / 2 for k in range(seg + 1)]]
def circle(r, z, n=96): return [(r * math.cos(TAU * i / n), r * math.sin(TAU * i / n), z) for i in range(n)]
def edge(size, z0, z1, b, ring, k=4):
    """profile of a slab with rounded top and bottom edges"""
    out = []
    for i in range(k + 1): a = i / k * math.pi / 2; out.append(ring(b * (1 - math.sin(a)), z0 + b * (1 - math.cos(a))))
    for i in range(k + 1): a = i / k * math.pi / 2; out.append(ring(b * (1 - math.cos(a)), z1 - b * (1 - math.sin(a))))
    return out
def slab(name, w, h, r, z0, z1, b, material, parent, loc=(0, 0, 0), rot=(0, 0, 0), seg=9, k=4):
    return add(name, *loft(edge(w, z0, z1, b, lambda i, z: rrect(w - 2 * i, h - 2 * i, max(r - i, .002), z, seg), k)), material, parent, loc, rot)
def disc(name, r, z0, z1, b, material, parent, loc=(0, 0, 0), rot=(0, 0, 0), n=96, k=4):
    return add(name, *loft(edge(r, z0, z1, b, lambda i, z: circle(r - i, z, n), k)), material, parent, loc, rot)
def turned(name, prof, material, parent, loc=(0, 0, 0), n=128, close=False, angle=32): return add(name, *loft([circle(r, z, n) for r, z in prof], close), material, parent, loc, angle=angle)
def join(name, objs):
    with bpy.context.temp_override(active_object=objs[0], selected_editable_objects=objs, selected_objects=objs): bpy.ops.object.join()
    objs[0].name = name; return objs[0]
def text(s, size, loc, material, parent):
    c = bpy.data.curves.new('t', 'FONT'); c.body = s; c.size = size; c.align_x = c.align_y = 'CENTER'; c.extrude = .0015; c.resolution_u = 4
    t = bpy.data.objects.new('t', c); col.objects.link(t); me = bpy.data.meshes.new_from_object(t.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(t)
    me.materials.clear(); me.materials.append(M[material]); o = bpy.data.objects.new('txt', me); col.objects.link(o); o.parent = parent; o.location = loc; return o

FLOOR = .12; TOP = .4; W = 1.0; RAD = .17
def module(i, cap=True):
    g = group(f'm{i}'); tray = group(f'm{i}_tray', g); inner = group(f'm{i}_inner', g)
    prof = [(W - .05, 0), (W - .02, .008), (W, .03), (W, TOP - .022), (W - .006, TOP - .008), (W - .02, TOP), (W - .055, TOP), (W - .066, TOP - .006), (W - .07, TOP - .018), (W - .07, FLOOR)]
    add('shell', *loft([rrect(w, w, RAD - (W - w) / 2, z, 14) for w, z in prof], False), 'titan', tray)
    add('floor', *loft([rrect(W - .07, W - .07, RAD - .035, FLOOR, 14)] * 1 + [rrect(.02, .02, .009, FLOOR, 14)]), 'black', tray); slab('under', W - .05, W - .05, RAD - .025, -.012, .004, .004, 'black', tray)
    if cap: c = group(f'm{i}_cap', g); slab('glass', W - .078, W - .078, RAD - .039, TOP - .075, TOP + .012, .02, 'glass', c, seg=14, k=5)
    return inner

# m1 factory stock: 36 bins that rise and fall
g = module(1)
for i in range(36): slab(f'bin_{i}', .118, .118, .022, 0, .17, .012, 'accent' if i in (9, 22) else 'bright' if (i * 7) % 5 else 'ceramic', g, (-.345 + i % 6 * .138, .345 - i // 6 * .138, FLOOR - .02), seg=4, k=3)
# m2 traceability: a real QR code cut as pins
g = module(2); qr = [list(r) for r in segno.make('https://github.com/ngquoctoan2001', error='l', boost_error=False).matrix]; n = len(qr); s = .78 / n
slab('plate', .9, .9, .12, FLOOR, FLOOR + .03, .006, 'pale', g); v = []; f = []
for y, row in enumerate(qr):
    for x, d in enumerate(row):
        if d:
            cx = (x - (n - 1) / 2) * s; cy = ((n - 1) / 2 - y) * s; k = len(v); h = s / 2 * .97; z = FLOOR + .055
            v += [(cx + a * h, cy + b * h, zz) for zz in (FLOOR + .02, z) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; f += [(k + 4, k + 5, k + 6, k + 7)] + [(k + i, k + (i + 1) % 4, k + 4 + (i + 1) % 4, k + 4 + i) for i in range(4)]
add('pins', v, f, 'ink', g)
# m3 sales: a tray of order cards
g = module(3)
for i in range(11): slab('card', .7, .19, .02, 0, .012, .004, 'accent' if i == 4 else 'bright', g, (0, -.36 + i * .066, FLOOR + .02), (R(52), 0, 0), seg=4, k=2)
# m4 AI adviser: a polished dome in a collar
g = module(4, False)
turned('collar', [(.44, FLOOR), (.44, .3), (.43, .31), (.36, .31), (.345, .3), (.33, .24), (.33, FLOOR)], 'titan', g); turned('orb', [(.315 * math.cos(a), .235 + .315 * math.sin(a)) for a in [i / 40 * math.pi / 2 - .3 * (1 - i / 40) for i in range(41)]][:-1] + [(.0005, .55)], 'mirror', g, angle=180)
for q in range(4): a = R(45 + 90 * q); disc('screw', .032, FLOOR, FLOOR + .03, .005, 'bright', g, (.52 * math.cos(a) * .78, .52 * math.sin(a) * .78, 0), n=28)
# m5 page gateway: broadcast rings
g = module(5)
for i in range(6): r = .07 + i * .064; turned('ring', [(r, FLOOR), (r, .3 - i * .016), (r + .006, .306 - i * .016), (r + .024, .306 - i * .016), (r + .03, .3 - i * .016), (r + .03, FLOOR)], 'accent' if i == 0 else 'bright', g)
disc('dot', .045, FLOOR, .315, .008, 'bright', g, n=48)
# m6 ads: measuring columns
g = module(6)
for i in range(7):
    for j in range(7): h = .03 + .16 * max(0, min(1, (i / 6) * .75 + .25 * math.sin(j * 1.1 + i * .7) ** 2)); disc('col', .045, FLOOR, FLOOR + h, .008, 'accent' if (i, j) == (6, 2) else 'bright', g, (-.36 + i * .12, -.36 + j * .12, 0), n=28, k=3)
# m7 video: a lens
g = module(7, False)
turned('mount', [(.455, FLOOR), (.455, .36), (.447, .372), (.43, .376), (.42, .37), (.418, .33)], 'titan', g)
v = []; N = 240 # knurled focus ring
rings = [[((.418 - (.007 if (i // 2) % 2 else 0) - ins) * math.cos(TAU * i / N), (.418 - (.007 if (i // 2) % 2 else 0) - ins) * math.sin(TAU * i / N), z) for i in range(N)] for ins, z in ((.01, .33), (0, .338), (0, .47), (.01, .478))]
fr = group('focus', g); add('knurl', *loft(rings, False), 'black', fr, angle=20); turned('knurl_top', [(.404, .478), (.392, .484), (.386, .48)], 'black', fr); slab('mark', .016, .05, .004, .479, .487, .002, 'accent', fr, (0, .398, 0), seg=3, k=2)
turned('barrel', [(.39, .47), (.39, .56), (.384, .572), (.37, .576), (.352, .572), (.345, .56), (.335, .5), (.31, .47), (.30, .4)], 'titan', g)
for r, z in ((.3, .40), (.27, .33), (.235, .27)): turned('baffle', [(r, z), (r - .006, z + .004), (r - .03, z - .02), (r - .034, z - .06)], 'black', g)
def dome(name, r, z, h, mat): return turned(name, [(r * math.cos(t), z + h * math.sin(t)) for t in [i / 24 * math.pi / 2 for i in range(24)]] + [(.0005, z + h)], mat, g, angle=180)
dome('el_back', .2, .17, .05, 'coat'); dome('el_mid', .25, .27, .035, 'lens'); dome('el_front', .325, .47, .07, 'lens'); turned('iris', [(.22, .235), (.1, .225), (.098, .222), (.098, .2)], 'black', g)
# m8 calls: keypad
g = module(8, False); slab('deck', .925, .925, .13, FLOOR, .3, .01, 'ceramic', g, seg=14)
for i, k in enumerate('123456789*0#'):
    name = {'*': 'star', '#': 'hash'}.get(k, k); o = group('key_' + name, g, (-.27 + i % 3 * .27, .315 - i // 3 * .21, .3)); hot = k in '1'
    slab('kcap', .235, .172, .05, -.03, .075, .018, 'accent' if hot else 'bright', o, seg=7, k=5); text(k, .098, (0, 0, .0765), 'ink', o)
# m9 finance: a milled dial
g = module(9, False); N = 288; dial = group('dial', g)
turned('well', [(.45, FLOOR), (.45, .3), (.44, .306), (.425, .3), (.42, .2)], 'titan', g)
rings = [[((.4 - ins - (.01 if (i // 2) % 2 else 0)) * math.cos(TAU * i / N), (.4 - ins - (.01 if (i // 2) % 2 else 0)) * math.sin(TAU * i / N), z) for i in range(N)] for ins, z in ((.0, .2), (0, .43), (.012, .445))]
add('teeth', *loft(rings, False), 'bright', dial, angle=20); pr = [(.39, .445)]
for i in range(14): r = .375 - i * .0235; pr += [(r, .45), (r - .012, .45), (r - .0145, .446), (r - .021, .446)]
turned('face', pr + [(.03, .45), (.0005, .45)], 'bright', dial, angle=20); slab('pointer', .016, .13, .007, .448, .458, .003, 'accent', dial, (0, .3, 0), seg=4, k=2)

for i in range(1, 10): bpy.data.objects[f'm{i}'].location = ((i - 1) % 3 * 1.05 - 1.05, 1.05 - (i - 1) // 3 * 1.05, 0)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=False, export_apply=True, export_texcoords=False, export_animations=False)   # z stays the module's front
print('tris', sum(len(p.vertices) - 2 for o in col.all_objects if o.type == 'MESH' for p in o.data.polygons), 'bytes', os.path.getsize(OUT))
