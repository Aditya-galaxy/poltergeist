"""Makes the sample hauntings in public/samples/ so the kit can be tried without a humming fridge nearby.

Each is synthetic (no recordings of real people or homes) but shaped like the real thing: a quiet room's pink-ish
noise, plus one fault. Run: uv run --with numpy python scripts/make-samples.py
"""
import pathlib, struct, subprocess, wave
import numpy as np

SR = 48000
DUR = 15
OUT = pathlib.Path(__file__).resolve().parent.parent / "public" / "samples"
OUT.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(7)
t = np.arange(SR * DUR) / SR


def room(level=0.004):
    """Pink-ish background noise, like a quiet room at night."""
    white = rng.standard_normal(len(t))
    spec = np.fft.rfft(white)
    f = np.fft.rfftfreq(len(t), 1 / SR)
    spec /= np.sqrt(np.maximum(f, 20))
    pink = np.fft.irfft(spec, len(t))
    return level * pink / np.std(pink)


def save(name, x):
    x = np.clip(x, -1, 1)
    with wave.open(str(OUT / f"{name}.wav"), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((x * 32767).astype("<i2").tobytes())


# Mains hum from a failing transformer: the 50 Hz fundamental is weak (phone mics roll off), the harmonics are strong.
hum = room() + 0.004 * np.sin(2 * np.pi * 50 * t) + 0.03 * np.sin(2 * np.pi * 100 * t + 0.3) \
    + 0.018 * np.sin(2 * np.pi * 150 * t + 1.1) + 0.008 * np.sin(2 * np.pi * 200 * t)
save("hum", hum)

# Coil whine from a cheap charger: a faint, steady tone near 13 kHz with a slight wobble.
wobble = 13200 + 15 * np.sin(2 * np.pi * 0.3 * t)
whine = room() + 0.01 * np.sin(2 * np.pi * np.cumsum(wobble) / SR)
save("whine", whine)

# A dripping tap: a short "plink" (decaying 1.4 kHz + 2.9 kHz) about every 1.1 s, slightly irregular.
drip = room()
pos = 0.4
while pos < DUR - 0.2:
    n = int(pos * SR)
    k = np.arange(int(0.08 * SR)) / SR
    plink = np.exp(-k * 60) * (0.5 * np.sin(2 * np.pi * 1400 * k) + 0.25 * np.sin(2 * np.pi * 2900 * k))
    drip[n:n + len(k)] += plink[: len(drip) - n]
    pos += 1.1 * (1 + rng.uniform(-0.04, 0.04))
save("drip", drip)

# A quiet room: nothing to find.
save("quiet", room())


def lamp_video(name, flicker_hz, depth):
    """10 s at 30 fps of a warm glowing bulb whose brightness wavers at flicker_hz by +/- depth."""
    w, h, fps = 320, 240, 30
    yy, xx = np.mgrid[0:h, 0:w]
    glow = np.exp(-(((xx - w / 2) / 70) ** 2 + ((yy - h / 2) / 60) ** 2))
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}",
                          "-r", str(fps), "-i", "-", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20",
                          "-movflags", "+faststart", str(OUT / f"{name}.mp4")], stdin=subprocess.PIPE)
    for i in range(10 * fps):
        tt = i / fps
        # A failing tube flickers unevenly: a main wobble plus an occasional dip.
        level = 0.75 + depth * np.sin(2 * np.pi * flicker_hz * tt) + (depth * 0.6 if (i % 47) < 2 else 0) * -1
        img = np.clip(np.stack([255 * level * (0.25 + 0.75 * glow), 220 * level * (0.2 + 0.8 * glow),
                                150 * level * (0.15 + 0.85 * glow)], -1), 0, 255).astype(np.uint8)
        p.stdin.write(img.tobytes())
    p.stdin.close()
    p.wait()


lamp_video("flicker", 6.0, 0.18)
lamp_video("steady", 6.0, 0.0)
print("wrote", sorted(x.name for x in OUT.iterdir()))
