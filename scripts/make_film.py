"""Turn a product film into the frames the scroll-scrubbed film section plays.

    python scripts/make_film.py path/to/film.mp4

Writes public/media/film/{l,s}/000.webp… plus manifest.json and poster.jpg.
l = desktop frames (1920 px wide), s = phone frames (1080 px wide).
Uses the ffmpeg bundled with the imageio-ffmpeg Python package (pip install imageio-ffmpeg).
"""

import argparse
import json
import shutil
import subprocess
from pathlib import Path

import imageio_ffmpeg

ROOT = Path(__file__).resolve().parent.parent
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()


def probe(src: Path):
    out = subprocess.run([FFMPEG, '-hide_banner', '-i', str(src)], capture_output=True, text=True).stderr
    for line in out.splitlines():
        if 'Video:' in line:
            for part in line.split(','):
                dims = part.strip().split(' ')[0]
                if 'x' in dims and dims.replace('x', '').isdigit():
                    w, h = dims.split('x')
                    return int(w), int(h)
    raise SystemExit(f'No video stream found in {src}')


def frames(src: Path, dest: Path, width: int, quality: int, sharpen: bool, fps: float | None):
    if dest.exists():
        shutil.rmtree(dest)
    dest.mkdir(parents=True)
    vf = [f'scale={width}:-2:flags=lanczos']
    if fps:
        vf.insert(0, f'fps={fps}')
    if sharpen:
        vf.append('unsharp=5:5:0.55:5:5:0')
    subprocess.run(
        [FFMPEG, '-hide_banner', '-loglevel', 'error', '-y', '-i', str(src), '-vf', ','.join(vf),
         '-c:v', 'libwebp', '-quality', str(quality), '-compression_level', '6', '-start_number', '0',
         str(dest / '%03d.webp')],
        check=True,
    )
    return sorted(dest.glob('*.webp'))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src', type=Path)
    ap.add_argument('--out', type=Path, default=ROOT / 'public' / 'media' / 'film')
    ap.add_argument('--large', type=int, default=1920)
    ap.add_argument('--small', type=int, default=1080)
    ap.add_argument('--quality', type=int, default=82)
    ap.add_argument('--fps', type=float, default=None, help='resample the film (default: keep every frame)')
    ap.add_argument('--no-sharpen', action='store_true')
    a = ap.parse_args()

    w, h = probe(a.src)
    if w < a.large:
        print(f'Note: the source is {w}x{h}; desktop frames are enlarged to {a.large}px and will be softer than a native high-resolution film.')
    sets = []
    for name, width in (('l', a.large), ('s', a.small)):
        files = frames(a.src, a.out / name, width, a.quality, not a.no_sharpen and w < width, a.fps)
        size = sum(f.stat().st_size for f in files) / 1e6
        print(f'{name}: {len(files)} frames at {width}px, {size:.1f} MB')
        sets.append({'name': name, 'w': width, 'count': len(files)})
    count = min(s['count'] for s in sets)
    subprocess.run(
        [FFMPEG, '-hide_banner', '-loglevel', 'error', '-y', '-i', str(a.src), '-vf', f'scale={a.large}:-2:flags=lanczos',
         '-frames:v', '1', '-q:v', '3', str(a.out / 'poster.jpg')],
        check=True,
    )
    manifest = {'count': count, 'w': a.large, 'h': round(a.large * h / w / 2) * 2, 'sets': [{'name': s['name'], 'w': s['w']} for s in sets]}
    (a.out / 'manifest.json').write_text(json.dumps(manifest))
    print('manifest', manifest)


if __name__ == '__main__':
    main()
