import os
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

os.environ["OPENBLAS_NUM_THREADS"] = "1"
from scenes import Walk, config, check, extra
from PIL import Image

shots = dict(zip("""ax-b vector-operations consistency-span homogeneous-loop coordinates subspaces free-variables kernel-range projection composition eigenvectors repeated-roots diagonalisation row-reduction determinant-area inverse-undo linear-grid""".split(),[5,5,4,5,4,4,4,4,4,4,4,4,4,3,4,3,3],strict=True))
root = Path(__file__).resolve().parents[2]
media = Path(os.environ.get("CLIP_MEDIA","/tmp/mat212/media"))/os.environ.get("CLIP_THEME","light")
draft = "--draft" in sys.argv
theme = os.environ.setdefault("CLIP_THEME", "light")
fps, width, height = (5,640,360) if draft else (30,960,540)


def render(name):
    config.media_dir = str(media/name)
    config.pixel_width = width
    config.pixel_height = height
    config.frame_rate = fps
    scene = Walk()
    folder = media if draft else root/"public/videos/mat212"/theme
    folder.mkdir(exist_ok=True,parents=True)
    output = folder/f"{name}.mp4"
    command = f"ffmpeg -loglevel error -y -f rawvideo -pix_fmt rgba -s {width}x{height} -r {fps} -i - -an -c:v libx264 -threads 2 -preset veryfast -qp 24 -x264-params scenecut=0 -pix_fmt yuv420p -movflags +faststart"
    count = shots[name]
    intro = name=="course-intro"
    duration = 2.5 if intro else 3.2
    moving = .68 if intro else .6  # the rest of each step is a pause to read the result
    last = (round(fps*duration)+1)*count+3*fps+4
    if name!="course-intro":
        command += f" -force_key_frames expr:eq(n,{last})"
    proc = subprocess.Popen(command.split()+[str(output)],stdin=subprocess.PIPE)
    stills = []
    for k in range(count):
        n = round(fps*duration)
        for i in range(n+1):
            t = i/n
            progress = min(1,t/moving)
            eased = progress**2*(3-2*progress)
            if i<=moving*n+1 or i==n:
                scene.camera.reset()
                objects = scene.draw(name,k,eased) if name in original else extra(scene,name,k,eased)
                if name in original:
                    assert scene.show_result == (eased==1)
                    if eased<1:
                        assert not scene.show_result
                scene.camera.capture_mobjects(objects)
                frame = Image.fromarray(scene.camera.pixel_array).copy()
                if not k and not i:
                    opening = frame
            proc.stdin.write(frame.tobytes())
        stills.append(frame.convert("RGB"))
    for _ in range(fps*(5 if intro else 2)):
        proc.stdin.write(frame.tobytes())
    if not intro:
        for i in range(1,fps+1):
            t = i/fps
            proc.stdin.write(Image.blend(frame,opening,t*t*(3-2*t)).tobytes())
        for _ in range(5):
            proc.stdin.write(opening.tobytes())
    proc.stdin.close()
    assert proc.wait()==0
    if not draft:
        for i,img in enumerate(stills[-5:] if intro else stills,1):
            img.save(folder/f"{name}-{i}.webp",quality=90)
    print(name,output.stat().st_size,flush=True)


original = set(shots)
shots.update(dict.fromkeys("dot-product-sign span-grows row-picture-column-picture same-span-different-vectors same-vector-two-bases transpose-rank noncommuting eigen-search powers-settle".split(),4))
shots.update({"course-intro":16,"same-vector-moved":5,"opposite-and-parallel":5})
if __name__=="__main__":
    check()
    names = [s for s in sys.argv[1:] if s!="--draft"] or list(shots)
    with ProcessPoolExecutor(6) as pool:
        list(pool.map(render,names))
