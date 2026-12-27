"""Export and score the portable model. Use dev for decisions, then test once."""

import argparse, base64, copy, itertools, json, pathlib
import numpy as np, torch
from train import Partner, load, TICKS


def shrink(net):
    # Store matrices as signed bytes with per-row symmetric scales. Biases
    # are small and stored unrounded. Rehydrate for evaluation before export.
    tensors = {}
    result = copy.deepcopy(net)
    for name, t in result.state_dict().items():
        a = t.numpy()
        if a.ndim == 2:
            scale = np.maximum(1e-12, np.max(abs(a), axis=1, keepdims=True) / 127)
            codes = np.round(a / scale).astype(np.int8)
            data = scale.astype('<f4').tobytes() + codes.tobytes()
            a[:] = codes * scale
        else:
            data = a.astype('<f4').tobytes()
        tensors[name] = {'shape': list(a.shape), 'data': base64.b64encode(data).decode('ascii')}
    return result, tensors


def batches(m, limit=None):
    x = m['x']
    n = len(x) // TICKS
    # Block substitution preserves score identity, staff, and often the bar
    # position. All four conditions use the exact same target history.
    x = x[: n * TICKS].reshape(n, TICKS, 5)
    if limit:
        x = x[:limit]
    for t, s in itertools.permutations(range(4), 2):
        z = x[:, :, t]
        y = np.where(z > 15, 1, np.where(z == 0, 0, z + 1))
        f = np.empty((4, len(x), TICKS), dtype=np.int64)
        f[0] = np.roll(z, 1, axis=1)
        f[0, :, 0] = 31
        f[1] = x[:, :, s]
        f[2] = x[:, :, 4]
        f[3] = 5 * t + s
        yield torch.from_numpy(f), torch.from_numpy(y.astype(np.int64))


def change(f, condition):
    if condition == 'paired':
        return f
    a = f.clone()
    if condition == 'other_passage':
        a[1] = a[1].roll(max(len(a[1]) // 2, 1), dims=0)
    elif condition == 'rhythm_only_control':
        # Reverse the pitches of the observed part around D4 without
        # altering a single onset, sustain, or rest.
        a[1] = torch.where(a[1] == 0, 0, torch.where(a[1] > 15, 46 - a[1], 16 - a[1]))
    elif condition == 'solo':
        a[1] = 31
        a[3] = 5 * (a[3] // 5) + 4
    else:
        raise KeyError(condition)
    return a


def stats(out, y):
    out = out[:, 8:].reshape(-1, 17)
    y = y[:, 8:].flatten()
    onset = y >= 2
    lp = out.log_softmax(1)
    pitch = out[onset, 2:]
    good = pitch.argmax(1) == y[onset] - 2
    attack_prob = lp[:, 2:].exp().sum(1)
    return np.array(
        [
            y.numel(),
            onset.sum().item(),
            -lp.gather(1, y[:, None]).sum().item(),
            good.sum().item(),
            -pitch.log_softmax(1).gather(1, (y[onset] - 2)[:, None]).sum().item(),
            ((attack_prob - onset.float()) ** 2).sum().item(),
        ],
        dtype=np.float64,
    )


def report(v):
    n, k, s, a, l, b = v
    return dict(
        steps=int(n),
        onsets=int(k),
        bits_per_step=round(s / n / np.log(2), 6),
        pitch_accuracy=round(a / k, 6),
        bits_per_attack_pitch=round(l / k / np.log(2), 6),
        onset_brier=round(b / n, 6),
    )


@torch.no_grad()
def main():
    p = argparse.ArgumentParser()
    p.add_argument('frames', type=pathlib.Path)
    p.add_argument('run', type=pathlib.Path)
    p.add_argument('--split', choices=['dev', 'test'], default='dev')
    p.add_argument('--export', action='store_true')
    args = p.parse_args()
    torch.set_num_threads(3)
    torch.set_num_interop_threads(1)
    checkpoint = torch.load(args.run / 'best.pt', map_location='cpu', weights_only=True)
    raw = Partner().eval()
    raw.load_state_dict(checkpoint['net'])
    small, packed = shrink(raw)
    if args.export:
        (args.run / 'weights.json').write_text(json.dumps(packed, separators=(',', ':')))
        seq = torch.from_numpy(np.random.default_rng(167).integers(0, 16, (4, 1, 64)))
        seq[0, 0, 0] = 31
        seq[1, 0, :16] = 31
        (args.run / 'reference.json').write_text(
            json.dumps(dict(input=seq[:, 0].T.tolist(), logits=small(seq)[0].tolist()))
        )
    conditions = ['paired', 'other_passage', 'rhythm_only_control', 'solo', 'original_f32']
    totals = {c: np.zeros(6) for c in conditions}
    records = []
    for m in load(args.frames):
        if m['split'] != args.split:
            continue
        part = {c: np.zeros(6) for c in conditions}
        for x, y in batches(m):
            for c in conditions:
                a = raw(x) if c == 'original_f32' else small(change(x, c))
                part[c] += stats(a, y)
        for c in conditions:
            totals[c] += part[c]
        records.append(
            dict(
                score=m['file'], composer=m['composer'], metrics={c: report(v) for c, v in part.items()}
            )
        )
    metrics = {c: report(v) for c, v in totals.items()}
    win = {
        c: int(
            sum(
                m['metrics']['paired']['bits_per_step'] < m['metrics'][c]['bits_per_step']
                for m in records
            )
        )
        for c in conditions[1:-1]
    }
    r = dict(
        split=args.split,
        model_step=checkpoint['step'],
        parameters=sum(p.numel() for p in small.parameters()),
        cross_entropy_wins=win,
        summary=metrics,
        scores=records,
    )
    (args.run / (args.split + '.json')).write_text(json.dumps(r, ensure_ascii=False, indent=2) + '\n')
    print(metrics, win, len(records))


if __name__ == '__main__':
    main()
