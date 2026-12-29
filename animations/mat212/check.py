"""Verify the calculations independently of the rendered frames."""
import json
import subprocess
import sys
from fractions import Fraction as F
from pathlib import Path

from scenes import A, D, H, I, J, K, L, M, N, P, S, a, b, check, d, plane, q, rows, u, v, w

check()


def apply(matrix, vector):
    return tuple(sum(F(int(x))*y for x, y in zip(row, vector, strict=True)) for row in matrix)


def solve(matrix, target):
    (a, b), (c, d) = [[F(int(x)) for x in row] for row in matrix]
    x, y = map(int, target)
    determinant = a*d - b*c
    return (d*x - b*y)/determinant, (a*y - c*x)/determinant


assert solve(P, b) == (3, 1)
assert apply(P, (3, 1)) == (4, 2)
assert tuple(x+y for x,y in zip(a,d)) == tuple(w) == (1, 3)
assert apply([(*row, total) for row, total in zip(zip(a,d),w)], (1,1,-1)) == (0,0)
assert F(b[0]) / int(u[0]) != F(b[1]) / int(u[1])
assert tuple(2*u) == (2, 2)
assert F(0)*2 + 1 != F(0)*3
assert apply(plane, (1,0)) == (-1,1,0)
assert apply(plane, (0,1)) == (-1,0,1)
assert apply([[1,1],[1,1]], (F(7,4), F(-7,4))) == (0,0)
for total in range(-2,3):
    x = F(7,3)
    assert apply([[1,1],[1,1]], (x,total-x)) == (total,total)
average = sum(map(int,b))*F(1,2)
assert (average,average) == (3,3)
assert tuple(b-average) == (1,-1) and sum(b-average) == 0
assert apply(H,apply(S,q)) == (6,2)
assert apply(S,apply(H,q)) == (4,2)
assert apply(A,u) == (3,3) and apply(A,v) == (1,-1)
assert apply(A,(1,0)) == (2,1)
for m in (J,K):
    assert tuple(m.diagonal()) == (2,2) and m[1,0] == 0
    assert apply(m,(1,0)) == (2,0)
assert apply(J,(0,1)) == (0,2) and apply(K,(0,1)) == (1,2)
scaled = apply(D,solve(P,b))
assert scaled == (9,1) and apply(P,scaled) == apply(A,b) == (10,8)
assert solve(rows[:,:2],rows[:,2]) == (3,1)
for m, area in ((M,5),(N,0)):
    assert abs(F(int(m[0,0]))*m[1,1] - F(int(m[0,1]))*m[1,0]) == area
assert apply(2*I-S,apply(S,q)) == tuple(q)
assert apply(L,q) == (0,3)
print("All exact checks passed.")

if "--media" in sys.argv:
    root = Path(__file__).resolve().parents[2]
    clips = json.loads((root/"content/figure-data/mat212-clips.json").read_text())
    for theme, name in ((theme, name) for theme in ("light", "dark") for name in clips):
        path = root/f"public/videos/mat212/{theme}/{name}.mp4"
        probe = subprocess.check_output([
            "ffprobe", "-v", "error", "-show_streams", "-of", "json", str(path)
        ])
        stream, = json.loads(probe)["streams"]
        assert stream["codec_name"] == "h264" and stream["pix_fmt"] == "yuv420p"
        assert (stream["width"], stream["height"], stream["r_frame_rate"]) == (960,540,"30/1")
        intro = name=="course-intro"
        assert (35 if intro else 10) <= F(stream["duration"]) <= (50 if intro else 20)
        assert path.stat().st_size < (3000000 if intro else 1200000)
        if not intro:
            end = int(stream["nb_frames"])-1
            hashes = subprocess.check_output(["ffmpeg","-v","error","-threads","2","-i",str(path),"-vf",rf"select=eq(n\,0)+eq(n\,{end})","-f","framemd5","-"]).splitlines()[-2:]
            assert hashes[0].split()[-1]==hashes[1].split()[-1], name
        payload = path.read_bytes()
        assert 0 < payload.find(b"moov") < payload.find(b"mdat")
        print(theme, name, stream["duration"], len(payload), "bytes")
