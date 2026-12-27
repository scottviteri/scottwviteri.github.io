"""Compare the garden WebAssembly implementation to a separate PyTorch
forward pass on the source checkpoint and the decoded garden matrices.

Usage: python3 verify.py model.safetensors path/to/sky/large
"""

import json
import subprocess
import sys
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F
from safetensors import safe_open

torch.set_num_threads(4)
fields = ["pitch", "velocity", "duration", "delta_time", "program"]
order = ["delta_time", "program", "pitch", "duration", "velocity"]


def fixture():
    # Two players, a repeated bass and some simultaneous attacks.
    melody = [62, 64, 67, 69, 67, 62, 57, 60, 62, 65, 69, 72, 74, 72, 67, 69]
    notes = [[128, 0, 0, 0, 0]]
    for i in range(80):
        if i and i % 9 == 0:
            notes.append([50 + i % 2 * 5, 14, 24, 16, 0])
        notes.append(
            [
                melody[i % 16] + (i // 16) % 2 * 5,
                [18, 21, 17, 19][i % 4],
                [9, 11, 17, 12, 16, 14][i % 6],
                0 if i % 9 == 0 else (36 if i % 4 == 0 else [14, 15, 16, 8][i % 4]),
                8 if (i // 4) % 2 else 0,
            ]
        )
    return notes


def garden(dir):
    meta = json.loads((dir / "manifest.json").read_text())
    raw = b"".join((dir / p["file"]).read_bytes() for p in meta["parts"])

    def get(key):
        row = meta["tensors"][key]
        shape, start = row["shape"], row["offset"]
        if row["format"] == "f32":
            values = np.frombuffer(raw, "<f4", np.prod(shape), start).copy()
        else:
            groups = np.frombuffer(
                raw, np.dtype([("s", "<f4"), ("w", "<u2", (2, 8))]), np.prod(shape) // 64, start
            )
            q = np.stack([((groups["w"] >> b) & 15).astype(np.int16) for b in [0, 4, 8, 12]], axis=2)
            q[q > 7] -= 16
            values = q.reshape(-1, 64) * groups["s"][:, None]
        return torch.from_numpy(values.reshape(shape))

    return get


def reference(w, seq):
    # Full triangular attention in float32, no KV reuse or Wasm code.
    x = torch.tensor(seq[:-1])
    t = len(x)
    inp = torch.cat(
        [w("transformer.music_embeddings." + key)[x[:, i]] for i, key in enumerate(fields[:4])], dim=1
    )
    h = F.linear(
        inp, w("transformer.music_embeddings.proj"), w("transformer.music_embeddings.proj.bias")
    )
    h += w("transformer.program")[x[:, 4]]
    h += w("transformer.cond_density")[6] + w("transformer.cond_inst")[:, [0, 8]].sum(dim=1)
    angle = torch.outer(torch.arange(t), 10000.0 ** (-torch.arange(32) / 32))

    def rot(a, weight):
        u, v = F.rms_norm(a, (64,), weight, eps=1e-6).chunk(2, dim=2)
        return torch.cat([u * angle.cos() - v * angle.sin(), v * angle.cos() + u * angle.sin()], dim=2)

    for i in range(28):
        p = "transformer.h." + str(i) + "."
        y = F.rms_norm(h, (1152,), w(p + "ln_1"), eps=1e-6)
        q, k, v = F.linear(y, w(p + "attn.c_attn")).view(t, 3, 18, 64).permute(1, 2, 0, 3)
        a = F.scaled_dot_product_attention(
            rot(q, w(p + "attn.q_norm")), rot(k, w(p + "attn.k_norm")), v, is_causal=True
        )
        h += F.linear(a.transpose(0, 1).reshape(t, 1152), w(p + "attn.c_proj"))
        y = F.rms_norm(h, (1152,), w(p + "ln_2"), eps=1e-6)
        m = F.silu(F.linear(y, w(p + "mlp.c_gate"))) * F.linear(y, w(p + "mlp.c_fc"))
        h += F.linear(m, w(p + "mlp.c_proj"))
    h = F.rms_norm(h, (1152,), w("transformer.ln_f"), eps=1e-6)
    out = {}
    for key in order:
        p = "cascade.heads." + key + "."
        y = F.layer_norm(h, (1152,), w(p + "ln"), eps=1e-6)
        z = h + F.linear(F.gelu(F.linear(y, w(p + "c_fc"))), w(p + "c_proj"))
        out[key] = F.linear(F.layer_norm(z, (1152,), w(p + "ln_out"), eps=1e-6), w(p + "out"))
        if key != "velocity":
            h += w("cascade.cond_emb." + key)[torch.tensor(seq[1:])[:, fields.index(key)]]
    return out


def compare(got, expected):
    result = {}
    for key, x in expected.items():
        y = torch.tensor([row[key] for row in got])
        # Total variation distance between predicted distributions.
        tv = (x.softmax(1) - y.softmax(1)).abs().sum(1).mean().item() / 2
        agreement = (x.argmax(1) == y.argmax(1)).float().mean().item()
        result[key] = {"mean_tv": round(tv, 5), "top1": round(agreement, 5)}
    return result


if __name__ == "__main__":
    src, directory = map(Path, sys.argv[1:])
    seq = fixture()
    got = json.loads(
        subprocess.check_output(
            ["node", str(Path(__file__).with_name("predict.cjs")), str(directory)],
            input=json.dumps(seq),
            text=True,
        )
    )
    with safe_open(src, framework="pt", device="cpu") as model:

        def checkpoint(k):
            return model.get_tensor(k if k.endswith(".bias") else k + ".weight").float()

        original = compare(got, reference(checkpoint, seq))
    packed = compare(got, reference(garden(directory), seq))
    print(json.dumps({"positions": len(got), "vs_source": original, "vs_decoded_q4": packed}, indent=2))
    assert max(v["mean_tv"] for v in packed.values()) < 0.04
    assert max(v["mean_tv"] for v in original.values()) < 0.35
