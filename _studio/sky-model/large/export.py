"""Make garden weights from the unmodified MusicAr-L BF16 checkpoint.

Usage: python3 export.py model.safetensors path/to/sky/large
Requires numpy, torch and safetensors. No code from the model repo is executed.
"""

import hashlib
import json
import math
import sys
from pathlib import Path

import numpy as np
import torch
from safetensors import safe_open

SOURCE = "b2a367454dfef966c70a018c8d1eb6e0c70da2cec15beddea36d4f9d201d948d"
REVISION = "5bf3c1f8e855cb403a6ec189d5db7bb02ebf698b"
PART = 32 * 1024 * 1024


def pack(a):
    # Each group is 36 bytes. Optimize the scale per group, trying both
    # full range and mild clipping to keep a few outliers from dominating.
    w = a.reshape(-1, 64)
    lo = w.min(axis=1, keepdims=True)
    hi = w.max(axis=1, keepdims=True)
    scale = np.where(hi > -lo, -hi, -lo) / 8
    scale[scale == 0] = 1
    best = np.full_like(scale, np.inf)
    winner = np.zeros_like(scale)
    for start in (0.81, 0.96, 1.08):
        s = start * scale
        for _ in range(2):
            q = np.clip(np.rint(w / s), -8, 7)
            s = (q * w).sum(axis=1, keepdims=True) / np.maximum((q * q).sum(axis=1, keepdims=True), 1)
            s[s == 0] = 1
        error = np.square(w - s * np.clip(np.rint(w / s), -8, 7)).sum(axis=1, keepdims=True)
        winner = np.where(error < best, s, winner)
        best = np.minimum(best, error)
    n = np.clip(np.rint(w / winner), -8, 7).astype("<i2").view("<u2").reshape(-1, 2, 4, 8) & 15
    bits = n[:, :, 0] | (n[:, :, 1] << 4) | (n[:, :, 2] << 8) | (n[:, :, 3] << 12)
    return np.concatenate(
        [winner.astype("<f4").view("u1"), bits.reshape(-1, 16).view("u1")], axis=1
    ).tobytes()


def main(src, out):
    with src.open("rb") as raw:
        if hashlib.file_digest(raw, "sha256").hexdigest() != SOURCE:
            raise SystemExit("Expected the pinned MusicAr-L model.safetensors file.")
    torch.set_num_threads(2)
    out.mkdir(parents=True, exist_ok=True)
    chunks, tensors, buffer = [], {}, bytearray()
    size, count = 0, 0

    def flush():
        part = buffer[:PART]
        del buffer[:PART]
        digest = hashlib.sha256(part).hexdigest()
        name = f"notes-{len(chunks):02}-{digest[:12]}.bin"
        (out / name).write_bytes(part)
        chunks.append(dict(file=name, sha256=digest, bytes=len(part)))
        print(name, len(part), flush=True)

    with safe_open(src, framework="pt", device="cpu") as model:
        for name in sorted(model.keys()):
            values = model.get_tensor(name).float().numpy()
            shape = list(values.shape)
            count += math.prod(shape)
            matrix = len(shape) == 2 and name.endswith(
                (
                    ".c_fc.weight",
                    ".c_gate.weight",
                    ".c_attn.weight",
                    ".c_proj.weight",
                    ".out.weight",
                    ".proj.weight",
                )
            )
            if matrix:
                assert shape[1] % 64 == 0 and shape[1] <= 4096
            data = pack(values) if matrix else values.astype("<f4").tobytes()
            tensors[name.removesuffix(".weight")] = dict(
                offset=size, shape=shape, format="q4" if matrix else "f32"
            )
            buffer.extend(data)
            size += len(data)
            while len(buffer) >= PART:
                flush()
    if buffer:
        flush()
    manifest = dict(
        format="sky-musicar-q4-1",
        source="Dimitri-206265/musicar-L",
        revision=REVISION,
        license="CC-BY-NC-SA-4.0",
        parameters=count,
        bytes=size,
        parts=chunks,
        tensors=tensors,
    )
    (out / "manifest.json").write_text(json.dumps(manifest, separators=(",", ":")) + "\n")
    print(count, "parameters in", size, "bytes")


if __name__ == "__main__":
    main(*map(Path, sys.argv[1:]))
