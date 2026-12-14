#!/usr/bin/env python3
"""
Synthesize crisp offline mechanical keyboard switch & feedback audio assets (.wav)
into public/sounds/ for low-latency playback with Howler.js.
"""
from __future__ import annotations

import math
import os
import random
import struct
import wave

SAMPLE_RATE = 44100
OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "public", "sounds")


def write_wav(path: str, samples: list[float]) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    peak = max((abs(s) for s in samples), default=1.0)
    scale = 0.9 / peak if peak > 0.9 else 1.0
    with wave.open(path, "w") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        frames = bytearray()
        for s in samples:
            val = max(-1.0, min(1.0, s * scale))
            frames.extend(struct.pack("<h", int(val * 32767)))
        wf.writeframes(bytes(frames))


def bandpass_noise(n: int, seed: int, alpha_hp: float, alpha_lp: float) -> list[float]:
    rng = random.Random(seed)
    raw = [rng.uniform(-1.0, 1.0) for _ in range(n)]
    # Simple 1-pole high-pass then low-pass
    hp = [0.0] * n
    prev_x = 0.0
    prev_y = 0.0
    for i, x in enumerate(raw):
        y = alpha_hp * (prev_y + x - prev_x)
        hp[i] = y
        prev_x, prev_y = x, y
    lp = [0.0] * n
    prev = 0.0
    for i, x in enumerate(hp):
        prev = prev + alpha_lp * (x - prev)
        lp[i] = prev
    return lp


def synth_cherry_blue() -> list[float]:
    """Crisp tactile click + snappy bottom-out."""
    dur = 0.065
    n = int(SAMPLE_RATE * dur)
    click_noise = bandpass_noise(n, 101, 0.82, 0.48)
    body_noise = bandpass_noise(n, 102, 0.45, 0.14)
    out = []
    for i in range(n):
        t = i / SAMPLE_RATE
        # Initial sharp click jacket impulse
        click_env = math.exp(-t * 240.0)
        click_tone = math.sin(2 * math.pi * (3400.0 + 900.0 * math.exp(-t * 300)) * t) * click_env * 0.42
        # Slight delayed housing bottom-out thock (at 8ms)
        t2 = max(0.0, t - 0.008)
        thock_env = math.exp(-t2 * 95.0) if t >= 0.008 else 0.0
        thock = math.sin(2 * math.pi * (240.0 + 180.0 * math.exp(-t2 * 140)) * t2) * thock_env * 0.55
        s = click_tone + click_noise[i] * click_env * 0.85 + thock + body_noise[i] * thock_env * 0.4
        out.append(s)
    return out


def synth_cherry_red() -> list[float]:
    """Smooth linear muted thock."""
    dur = 0.06
    n = int(SAMPLE_RATE * dur)
    noise = bandpass_noise(n, 202, 0.42, 0.16)
    out = []
    for i in range(n):
        t = i / SAMPLE_RATE
        attack = min(1.0, t / 0.0018)
        env = attack * math.exp(-t * 105.0)
        low = math.sin(2 * math.pi * (210.0 + 130.0 * math.exp(-t * 160)) * t) * env * 0.65
        mid = math.sin(2 * math.pi * 680.0 * t) * math.exp(-t * 210.0) * 0.18
        out.append(low + mid + noise[i] * env * 0.45)
    return out


def synth_cherry_brown() -> list[float]:
    """Subtle tactile bump + balanced thock."""
    dur = 0.062
    n = int(SAMPLE_RATE * dur)
    hi = bandpass_noise(n, 303, 0.72, 0.30)
    lo = bandpass_noise(n, 304, 0.40, 0.14)
    out = []
    for i in range(n):
        t = i / SAMPLE_RATE
        bump = math.exp(-t * 210.0)
        t2 = max(0.0, t - 0.006)
        thock_env = math.exp(-t2 * 98.0) if t >= 0.006 else 0.0
        bump_tone = math.sin(2 * math.pi * 1950.0 * t) * bump * 0.24
        thock_tone = math.sin(2 * math.pi * (250.0 + 160.0 * math.exp(-t2 * 130)) * t2) * thock_env * 0.62
        out.append(bump_tone + hi[i] * bump * 0.55 + thock_tone + lo[i] * thock_env * 0.42)
    return out


def synth_topre() -> list[float]:
    """Deep, creamy electrostatic capacitive thock."""
    dur = 0.072
    n = int(SAMPLE_RATE * dur)
    noise = bandpass_noise(n, 404, 0.32, 0.10)
    out = []
    for i in range(n):
        t = i / SAMPLE_RATE
        attack = min(1.0, t / 0.0025)
        env = attack * math.exp(-t * 82.0)
        sub = math.sin(2 * math.pi * (155.0 + 140.0 * math.exp(-t * 110)) * t) * env * 0.78
        warm = math.sin(2 * math.pi * 420.0 * t) * math.exp(-t * 165.0) * 0.22
        out.append(sub + warm + noise[i] * env * 0.36)
    return out


def synth_typewriter() -> list[float]:
    """Crisp metallic vintage typewriter strike."""
    dur = 0.075
    n = int(SAMPLE_RATE * dur)
    noise = bandpass_noise(n, 505, 0.88, 0.55)
    out = []
    for i in range(n):
        t = i / SAMPLE_RATE
        env = math.exp(-t * 145.0)
        metal = (
            math.sin(2 * math.pi * 2650.0 * t) * 0.35
            + math.sin(2 * math.pi * 4120.0 * t) * 0.22
            + math.sin(2 * math.pi * 520.0 * t) * 0.38
        ) * env
        out.append(metal + noise[i] * math.exp(-t * 190.0) * 0.72)
    return out


def synth_correct() -> list[float]:
    """Gentle, crisp two-tone positive chime."""
    dur = 0.16
    n = int(SAMPLE_RATE * dur)
    out = []
    for i in range(n):
        t = i / SAMPLE_RATE
        s = 0.0
        # C6 -> E6 soft sine chime
        env1 = min(1.0, t / 0.004) * math.exp(-t * 24.0)
        s += math.sin(2 * math.pi * 1046.5 * t) * env1 * 0.42
        if t >= 0.045:
            t2 = t - 0.045
            env2 = min(1.0, t2 / 0.004) * math.exp(-t2 * 22.0)
            s += math.sin(2 * math.pi * 1318.5 * t2) * env2 * 0.48
        out.append(s)
    return out


def synth_error() -> list[float]:
    """Short, non-jarring low muted error buzz."""
    dur = 0.14
    n = int(SAMPLE_RATE * dur)
    out = []
    for i in range(n):
        t = i / SAMPLE_RATE
        attack = min(1.0, t / 0.003)
        env = attack * math.exp(-t * 28.0)
        # Slightly dissonant low interval
        s = (
            math.sin(2 * math.pi * 165.0 * t) * 0.52
            + math.sin(2 * math.pi * 155.0 * t) * 0.36
            + math.sin(2 * math.pi * 330.0 * t) * 0.14
        ) * env
        out.append(s)
    return out


def synth_complete() -> list[float]:
    """Warm celebratory 3-note major arpeggio for chapter completion."""
    dur = 0.48
    n = int(SAMPLE_RATE * dur)
    notes = [(0.0, 523.25), (0.09, 659.25), (0.18, 783.99), (0.27, 1046.5)]
    out = [0.0] * n
    for start, freq in notes:
        for i in range(n):
            t = i / SAMPLE_RATE
            if t < start:
                continue
            dt = t - start
            env = min(1.0, dt / 0.006) * math.exp(-dt * 9.5)
            out[i] += (
                math.sin(2 * math.pi * freq * dt) * 0.35
                + math.sin(2 * math.pi * freq * 2 * dt) * 0.08
            ) * env
    return out


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    assets = {
        "key-cherry-blue.wav": synth_cherry_blue(),
        "key-cherry-red.wav": synth_cherry_red(),
        "key-cherry-brown.wav": synth_cherry_brown(),
        "key-topre.wav": synth_topre(),
        "key-typewriter.wav": synth_typewriter(),
        "correct.wav": synth_correct(),
        "error.wav": synth_error(),
        "complete.wav": synth_complete(),
    }
    for name, samples in assets.items():
        path = os.path.join(OUT_DIR, name)
        write_wav(path, samples)
        print(f"Generated {name} ({os.path.getsize(path):,} bytes)")


if __name__ == "__main__":
    main()
