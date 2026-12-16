#!/usr/bin/env python3
"""
Acoustic physical-modeling mechanical keyboard switch & feedback sound synthesizer
for TypeQwerty (MIT, zero external dependencies).

Models real keycap/switch acoustics using 2nd-order Biquad resonant bandpass filters
driven by micro-transients (plastic finger contact, click-jacket snap, tactile leaf bump,
PBT/ABS housing bottom-out, and keycap upstroke) — NO harsh raw sine-wave beeps.

Generates 3 natural physical variations per switch (-1, -2, -3.wav) into public/sounds/
so rapid typing sounds organic and realistic on both laptop speakers and headphones.
"""
from __future__ import annotations

import math
import os
import random
import struct
import wave

SAMPLE_RATE = 44100
OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "public", "sounds")


def write_wav(path: str, samples: list[float], target_peak: float = 0.92) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    peak = max((abs(s) for s in samples), default=1.0)
    scale = (target_peak / peak) if peak > 1e-6 else 1.0
    # Soft tanh limiter for warm, punchy acoustic transients without harsh digital clipping
    with wave.open(path, "w") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        frames = bytearray()
        for s in samples:
            v = math.tanh(s * scale * 1.15) / math.tanh(1.15)
            v = max(-1.0, min(1.0, v))
            frames.extend(struct.pack("<h", int(v * 32767)))
        wf.writeframes(bytes(frames))


def biquad_bandpass(samples: list[float], freq: float, q: float) -> list[float]:
    """2nd-order Audio EQ Cookbook constant-0dB-peak-gain bandpass filter."""
    w0 = 2.0 * math.pi * max(40.0, min(freq, SAMPLE_RATE * 0.45)) / SAMPLE_RATE
    alpha = math.sin(w0) / (2.0 * max(0.2, q))
    cos_w0 = math.cos(w0)

    b0 = alpha
    b1 = 0.0
    b2 = -alpha
    a0 = 1.0 + alpha
    a1 = -2.0 * cos_w0
    a2 = 1.0 - alpha

    b0 /= a0
    b1 /= a0
    b2 /= a0
    a1 /= a0
    a2 /= a0

    out = [0.0] * len(samples)
    x1 = x2 = y1 = y2 = 0.0
    for i, x0 in enumerate(samples):
        y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        out[i] = y0
        x2, x1 = x1, x0
        y2, y1 = y1, y0
    return out


def biquad_highpass(samples: list[float], freq: float, q: float = 0.707) -> list[float]:
    """Remove inaudible sub-bass DC/rumble so laptop speakers stay crisp & punchy."""
    w0 = 2.0 * math.pi * max(20.0, min(freq, SAMPLE_RATE * 0.45)) / SAMPLE_RATE
    alpha = math.sin(w0) / (2.0 * q)
    cos_w0 = math.cos(w0)

    b0 = (1.0 + cos_w0) / 2.0
    b1 = -(1.0 + cos_w0)
    b2 = (1.0 + cos_w0) / 2.0
    a0 = 1.0 + alpha
    a1 = -2.0 * cos_w0
    a2 = 1.0 - alpha

    b0 /= a0
    b1 /= a0
    b2 /= a0
    a1 /= a0
    a2 /= a0

    out = [0.0] * len(samples)
    x1 = x2 = y1 = y2 = 0.0
    for i, x0 in enumerate(samples):
        y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        out[i] = y0
        x2, x1 = x1, x0
        y2, y1 = y1, y0
    return out


def make_noise_burst(
    n: int,
    start_ms: float,
    attack_ms: float,
    decay_ms: float,
    rng: random.Random,
    impulse_boost: float = 0.0,
) -> list[float]:
    """Generate a shaped micro-transient noise burst starting at `start_ms`."""
    start_idx = int(start_ms * SAMPLE_RATE / 1000.0)
    att_s = max(0.00015, attack_ms / 1000.0)
    dec_s = max(0.0008, decay_ms / 1000.0)
    buf = [0.0] * n
    for i in range(start_idx, n):
        t = (i - start_idx) / SAMPLE_RATE
        if t > dec_s * 7.0:
            break
        env = min(1.0, t / att_s) * math.exp(-t / dec_s)
        noise = rng.uniform(-1.0, 1.0)
        if i == start_idx and impulse_boost > 0:
            noise += impulse_boost
        buf[i] = noise * env
    return buf


def add_resonant_layer(
    mix: list[float],
    start_ms: float,
    attack_ms: float,
    decay_ms: float,
    freq: float,
    q: float,
    gain: float,
    rng: random.Random,
    impulse_boost: float = 0.35,
) -> None:
    raw = make_noise_burst(len(mix), start_ms, attack_ms, decay_ms, rng, impulse_boost=impulse_boost)
    filtered = biquad_bandpass(raw, freq, q)
    for i in range(len(mix)):
        mix[i] += filtered[i] * gain


def synth_cherry_blue(variant: int) -> list[float]:
    """
    Cherry MX Blue (Clicky):
    Iconic crisp click-jacket snap + bright ABS keycap bottom-out + light upstroke click.
    """
    rng = random.Random(1000 + variant * 37)
    pitch = 1.0 + (variant - 1) * 0.045
    n = int(SAMPLE_RATE * 0.095)
    mix = [0.0] * n

    # 1. Initial finger tap on keycap (0ms)
    add_resonant_layer(mix, 0.0, 0.2, 2.2, 2400 * pitch, 2.0, 0.45, rng)
    # 2. Sharp click-jacket snap (3.5ms) - signature crisp "ka-da"
    add_resonant_layer(mix, 3.2, 0.15, 3.2, 3400 * pitch, 4.2, 1.45, rng, impulse_boost=0.8)
    add_resonant_layer(mix, 3.2, 0.15, 2.4, 5600 * pitch, 3.6, 0.95, rng, impulse_boost=0.6)
    # 3. Bottom-out housing impact (10ms)
    add_resonant_layer(mix, 9.8, 0.3, 9.5, 1180 * pitch, 2.6, 1.15, rng, impulse_boost=0.5)
    add_resonant_layer(mix, 9.8, 0.4, 14.0, 480 * pitch, 2.0, 0.85, rng, impulse_boost=0.3)
    # 4. Crisp subtle keycap return / upstroke (48ms)
    add_resonant_layer(mix, 48.0 + variant * 2.5, 0.2, 4.0, 2900 * pitch, 3.0, 0.32, rng)
    add_resonant_layer(mix, 48.0 + variant * 2.5, 0.3, 5.5, 1350 * pitch, 2.2, 0.22, rng)

    return biquad_highpass(mix, 140.0)


def synth_cherry_brown(variant: int) -> list[float]:
    """
    Cherry MX Brown (Tactile):
    Clean, balanced tactile bump followed by a warm woody PBT bottom-out and gentle upstroke.
    """
    rng = random.Random(2000 + variant * 41)
    pitch = 1.0 + (variant - 1) * 0.04
    n = int(SAMPLE_RATE * 0.095)
    mix = [0.0] * n

    # 1. Soft tactile bump (0.5ms)
    add_resonant_layer(mix, 0.5, 0.25, 3.5, 2150 * pitch, 2.4, 0.72, rng, impulse_boost=0.45)
    # 2. Balanced PBT bottom-out (7.5ms) - woody mid-band presence
    add_resonant_layer(mix, 7.2, 0.35, 11.5, 920 * pitch, 2.8, 1.35, rng, impulse_boost=0.5)
    add_resonant_layer(mix, 7.2, 0.3, 7.0, 1780 * pitch, 2.5, 0.88, rng, impulse_boost=0.4)
    add_resonant_layer(mix, 7.5, 0.5, 15.0, 430 * pitch, 1.9, 0.95, rng, impulse_boost=0.3)
    add_resonant_layer(mix, 7.2, 0.2, 3.2, 3600 * pitch, 2.0, 0.38, rng)
    # 3. Gentle keycap top-out (50ms)
    add_resonant_layer(mix, 50.0 + variant * 2.0, 0.3, 5.0, 1650 * pitch, 2.4, 0.26, rng)

    return biquad_highpass(mix, 130.0)


def synth_cherry_red(variant: int) -> list[float]:
    """
    Cherry MX Red / Creamy Linear ("麻将音 / 奶油线性轴"):
    Smooth, clean, marbly PBT bottom-out with focused creamy mid-formants & zero scratchiness.
    """
    rng = random.Random(3000 + variant * 43)
    pitch = 1.0 + (variant - 1) * 0.038
    n = int(SAMPLE_RATE * 0.092)
    mix = [0.0] * n

    # 1. Silky finger-keycap contact (0ms)
    add_resonant_layer(mix, 0.0, 0.35, 3.0, 1950 * pitch, 2.0, 0.42, rng)
    # 2. Creamy marbly PBT bottom-out (4.5ms) — resonant "marbly" formants clearly audible on MacBook
    add_resonant_layer(mix, 4.2, 0.4, 12.5, 760 * pitch, 3.6, 1.45, rng, impulse_boost=0.55)
    add_resonant_layer(mix, 4.2, 0.3, 8.0, 1480 * pitch, 3.2, 1.05, rng, impulse_boost=0.45)
    add_resonant_layer(mix, 4.5, 0.55, 16.0, 390 * pitch, 2.2, 1.00, rng, impulse_boost=0.35)
    add_resonant_layer(mix, 4.2, 0.25, 4.0, 2750 * pitch, 2.2, 0.44, rng)
    # 3. Soft linear return (46ms)
    add_resonant_layer(mix, 46.0 + variant * 2.0, 0.35, 5.5, 1320 * pitch, 2.6, 0.28, rng)

    return biquad_highpass(mix, 125.0)


def synth_topre(variant: int) -> list[float]:
    """
    Topre 静电容 ("雨滴声 / 醇厚麻将音"):
    Hollow, rounded, creamy raindrop thock with resonant woody cavity & crisp PBT top-out.
    """
    rng = random.Random(4000 + variant * 47)
    pitch = 1.0 + (variant - 1) * 0.035
    n = int(SAMPLE_RATE * 0.105)
    mix = [0.0] * n

    # 1. Soft dome collapse pre-tap (0ms)
    add_resonant_layer(mix, 0.0, 0.4, 4.0, 1550 * pitch, 2.4, 0.38, rng)
    # 2. Hollow creamy "raindrop" thock (5ms) — focused acoustic cavity formants
    add_resonant_layer(mix, 5.0, 0.5, 16.0, 540 * pitch, 4.2, 1.55, rng, impulse_boost=0.55)
    add_resonant_layer(mix, 5.0, 0.4, 11.5, 1080 * pitch, 3.8, 1.18, rng, impulse_boost=0.5)
    add_resonant_layer(mix, 5.2, 0.35, 6.5, 2100 * pitch, 2.6, 0.58, rng)
    add_resonant_layer(mix, 5.5, 0.65, 20.0, 320 * pitch, 2.1, 0.92, rng, impulse_boost=0.3)
    # 3. Classic Topre damped top-out click (54ms)
    add_resonant_layer(mix, 54.0 + variant * 2.5, 0.3, 6.5, 1620 * pitch, 3.0, 0.40, rng)
    add_resonant_layer(mix, 54.0 + variant * 2.5, 0.4, 8.5, 780 * pitch, 2.5, 0.32, rng)

    return biquad_highpass(mix, 115.0)


def synth_typewriter(variant: int) -> list[float]:
    """
    Vintage Mechanical Typewriter (复古打字机):
    Crisp metallic striker hit on rubber platen + light mechanical linkage clatter.
    """
    rng = random.Random(5000 + variant * 53)
    pitch = 1.0 + (variant - 1) * 0.05
    n = int(SAMPLE_RATE * 0.11)
    mix = [0.0] * n

    # 1. Linkage release click (0ms)
    add_resonant_layer(mix, 0.0, 0.15, 2.5, 3900 * pitch, 3.5, 0.62, rng, impulse_boost=0.6)
    # 2. Metal typebar striking paper/platen (5ms)
    add_resonant_layer(mix, 5.0, 0.15, 5.5, 2550 * pitch, 4.8, 1.35, rng, impulse_boost=0.85)
    add_resonant_layer(mix, 5.0, 0.15, 4.2, 4650 * pitch, 4.2, 1.05, rng, impulse_boost=0.7)
    add_resonant_layer(mix, 5.2, 0.35, 13.0, 740 * pitch, 2.8, 1.15, rng, impulse_boost=0.55)
    # 3. Subtle metallic frame ring tail (7ms)
    add_resonant_layer(mix, 6.5, 0.2, 18.0, 3250 * pitch, 11.0, 0.32, rng, impulse_boost=0.25)
    # 4. Carriage escapement click (42ms)
    add_resonant_layer(mix, 42.0 + variant * 2.0, 0.2, 4.5, 3100 * pitch, 3.8, 0.35, rng)

    return biquad_highpass(mix, 150.0)


def synth_correct() -> list[float]:
    """Warm, soft acoustic marimba/bell two-note positive chime."""
    dur = 0.22
    n = int(SAMPLE_RATE * dur)
    out = [0.0] * n
    notes = [(0.0, 880.0, 0.42), (0.065, 1174.66, 0.48)]  # A5 -> D6 warm fifth/fourth
    for start, freq, amp in notes:
        for i in range(n):
            t = i / SAMPLE_RATE
            if t < start:
                continue
            dt = t - start
            env = min(1.0, dt / 0.005) * math.exp(-dt * 19.0)
            overtone = math.sin(2 * math.pi * freq * 2.0 * dt) * math.exp(-dt * 42.0) * 0.16
            out[i] += (math.sin(2 * math.pi * freq * dt) + overtone) * env * amp
    return out


def synth_error() -> list[float]:
    """Crisp, gentle muted wood-block low double-tap error cue (not harsh)."""
    rng = random.Random(9001)
    n = int(SAMPLE_RATE * 0.16)
    mix = [0.0] * n
    add_resonant_layer(mix, 0.0, 0.4, 18.0, 260.0, 4.5, 1.2, rng, impulse_boost=0.6)
    add_resonant_layer(mix, 0.0, 0.3, 10.0, 520.0, 3.5, 0.7, rng, impulse_boost=0.4)
    add_resonant_layer(mix, 48.0, 0.4, 22.0, 210.0, 4.5, 1.15, rng, impulse_boost=0.6)
    add_resonant_layer(mix, 48.0, 0.3, 12.0, 420.0, 3.2, 0.65, rng, impulse_boost=0.4)
    return biquad_highpass(mix, 90.0)


def synth_complete() -> list[float]:
    """Warm celebratory 4-note acoustic chime for chapter completion."""
    dur = 0.55
    n = int(SAMPLE_RATE * dur)
    notes = [(0.0, 523.25), (0.09, 659.25), (0.18, 783.99), (0.28, 1046.5)]
    out = [0.0] * n
    for start, freq in notes:
        for i in range(n):
            t = i / SAMPLE_RATE
            if t < start:
                continue
            dt = t - start
            env = min(1.0, dt / 0.006) * math.exp(-dt * 8.5)
            out[i] += (
                math.sin(2 * math.pi * freq * dt) * 0.38
                + math.sin(2 * math.pi * freq * 2.0 * dt) * math.exp(-dt * 22.0) * 0.10
            ) * env
    return out


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    # Remove legacy single-file switch wavs if present
    for old in (
        "key-cherry-blue.wav",
        "key-cherry-red.wav",
        "key-cherry-brown.wav",
        "key-topre.wav",
        "key-typewriter.wav",
    ):
        old_path = os.path.join(OUT_DIR, old)
        if os.path.exists(old_path):
            os.remove(old_path)

    switch_synths = {
        "cherry-blue": synth_cherry_blue,
        "cherry-brown": synth_cherry_brown,
        "cherry-red": synth_cherry_red,
        "topre": synth_topre,
        "typewriter": synth_typewriter,
    }

    for name, fn in switch_synths.items():
        for variant in (1, 2, 3):
            filename = f"key-{name}-{variant}.wav"
            path = os.path.join(OUT_DIR, filename)
            write_wav(path, fn(variant), target_peak=0.92)
            print(f"Generated {filename:28s} ({os.path.getsize(path):,} bytes)")

    for name, samples, peak in (
        ("correct.wav", synth_correct(), 0.78),
        ("error.wav", synth_error(), 0.85),
        ("complete.wav", synth_complete(), 0.82),
    ):
        path = os.path.join(OUT_DIR, name)
        write_wav(path, samples, target_peak=peak)
        print(f"Generated {name:28s} ({os.path.getsize(path):,} bytes)")


if __name__ == "__main__":
    main()
