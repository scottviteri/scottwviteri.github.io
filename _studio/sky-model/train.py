"""Train a small conditional music language model on two aligned string parts.
Example: nice -n 10 python3 train.py /path/to/frames /path/to/run
"""

import argparse, json, math, pathlib, time
import numpy as np
import torch
from torch import nn

# Fixed by composer, so other movements, editions and voices of a reserved
# composer cannot appear in the training batches.
DEV = {'Arriaga', 'Grieg', 'Reger', 'Wolf', 'Bridge', 'Ravel'}
TEST = {'Mendelssohn', 'Brahms', 'Borodin', 'Bartók', 'Viotti', 'Andrée', 'Smyth', 'Debussy'}
SPACES = (32, 32, 16, 20)
WIDTHS = (24, 22, 10, 8)
HIDDEN = 96
TICKS = 64


def group(m):
    name = m['composer'].split(',')[0]
    return 'test' if name in TEST else 'dev' if name in DEV else 'train'


# 0 = silence; 1..15 attack from A2 to G5 in the D E G A C scale;
# 16..30 sustaining that pitch. 31 means absent context.
def encode(a):
    p = a[:, :4]
    # Normalize only the notated key signature. Shift the outside parts
    # by an octave toward the middle register of the two flowers.
    d = np.abs(p) - a[:, 5:6] - np.array([12, 0, 0, -12], dtype=np.int16) - 62
    approx = np.array([0, 0, 1, 1, 2, 2, 2, 3, 3, 4, 4, 5], np.int16)[d % 12] + 5 * (d // 12)
    # Use the nearest pentatonic pitch. Fold outliers by octaves so that
    # an out-of-range phrase keeps some melodic contour.
    for _ in range(6):
        approx = np.where(approx > 7, approx - 5, np.where(approx < -7, approx + 5, approx))
    state = np.where(p == 0, 0, 8 + approx + (p < 0) * 15)
    a = np.column_stack((state, a[:, 4])).astype(np.uint8)
    assert (state >= 0).all() and (state <= 30).all()
    return a


def load(root):
    manifest = json.loads((root / 'manifest.json').read_text())
    return [
        dict(m, split=group(m), x=encode(np.load(root / (m['file'][:-4] + '.npy'))))
        for m in manifest
        if 'error' not in m
    ]


class Batches:
    def __init__(self, items, which, seed):
        xs = [m['x'] for m in items if m['split'] == which]
        self.rng = np.random.default_rng(seed)
        self.x = np.concatenate(xs)
        ends = np.cumsum(list(map(len, xs)))
        self.starts = np.concatenate(
            [np.arange(end - len(x), end - TICKS + 1, dtype=np.int32) for x, end in zip(xs, ends)]
        )

    def sample(self, batch, solo_frac=0.30):
        idx = self.rng.choice(self.starts, batch, replace=True)[:, None] + np.arange(TICKS)
        target = self.rng.integers(0, 4, (batch, 1))
        other = (target + self.rng.integers(1, 4, (batch, 1))) % 4
        solo = self.rng.random((batch, 1)) < solo_frac
        x = self.x
        states = x[idx, target]
        # Reset the previous-note stream on the left edge of each crop.
        prev = np.roll(states, 1, axis=1)
        prev[:, 0] = 31
        obs = np.where(solo, 31, x[idx, other])
        role = target * 5 + np.where(solo, 4, other)
        data = np.empty((4, batch, TICKS), dtype=np.int64)
        data[0] = prev
        data[1] = obs
        data[2] = x[idx, 4]
        data[3] = role
        # Output 0 = silence, 1 = continue, 2..16 = strike a note.
        goal = np.where(states > 15, 1, np.where(states == 0, 0, states + 1)).astype(np.int64)
        return torch.from_numpy(data), torch.from_numpy(goal)


class Partner(nn.Module):
    def __init__(self):
        super().__init__()
        self.embed = nn.ModuleList([nn.Embedding(n, d) for n, d in zip(SPACES, WIDTHS)])
        self.core = nn.LSTM(sum(WIDTHS), HIDDEN, batch_first=True)
        self.read = nn.Linear(HIDDEN, 17)

    def forward(self, x):
        u = torch.cat([e(v) for e, v in zip(self.embed, x.unbind())], dim=-1)
        h, _ = self.core(u)
        return self.read(h)


def nll(pred, y):
    return nn.functional.cross_entropy(pred[:, 1:].reshape(-1, 17), y[:, 1:].reshape(-1))


@torch.no_grad()
def evaluate(net, batches):
    net.eval()
    vals = [nll(net(x), y).item() for x, y in batches]
    net.train()
    return np.mean(vals)


def run(root, out, steps=3600, seed=944, threads=3, batch=96):
    torch.set_num_threads(threads)
    torch.set_num_interop_threads(1)
    torch.manual_seed(seed)
    items = load(root)
    out.mkdir(exist_ok=True, parents=True)
    (out / 'corpus.json').write_text(
        json.dumps(
            [{k: v for k, v in it.items() if k != 'x'} for it in items], ensure_ascii=False, indent=2
        )
        + '\n'
    )
    train = Batches(items, 'train', seed)
    dev = Batches(items, 'dev', seed + 1)
    batches = [dev.sample(64) for i in range(10)]
    net = Partner()
    print(
        {
            k: (sum(m['split'] == k for m in items), sum(m['onsets'] for m in items if m['split'] == k))
            for k in ['train', 'dev', 'test']
        },
        flush=True,
    )
    print(
        'parameters',
        sum(p.numel() for p in net.parameters()),
        'training windows',
        len(train.starts),
        flush=True,
    )
    opt = torch.optim.AdamW(net.parameters(), lr=0.003, weight_decay=0.005)
    best = 1e9
    start = time.perf_counter()
    losses = []
    with open(out / 'train.jsonl', 'w') as log:
        for step in range(1, steps + 1):
            lr = 0.00038 + 0.00282 * min(step / 50, 1) * (0.5 + 0.5 * math.cos(math.pi * step / steps))
            opt.param_groups[0]['lr'] = lr
            x, y = train.sample(batch)
            opt.zero_grad(set_to_none=True)
            loss = nll(net(x), y)
            loss.backward()
            nn.utils.clip_grad_norm_(net.parameters(), 1.5)
            opt.step()
            losses.append(loss.item())
            if step in (1, 50) or step % 200 == 0 or step == steps:
                val = float(evaluate(net, batches))
                record = dict(
                    step=step,
                    training_loss=round(float(np.mean(losses)), 6),
                    dev_loss=round(val, 6),
                    seconds=round(time.perf_counter() - start, 3),
                )
                print(json.dumps(record), flush=True)
                log.write(json.dumps(record) + '\n')
                log.flush()
                if val < best:
                    torch.save(
                        dict(
                            net=net.state_dict(),
                            step=step,
                            loss=val,
                            train_steps=steps,
                            seed=seed,
                            batch=batch,
                        ),
                        out / 'best.pt',
                    )
                    best = val
                losses = []


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('frames', type=pathlib.Path)
    p.add_argument('out', type=pathlib.Path)
    p.add_argument('--steps', type=int, default=3600)
    p.add_argument('--threads', type=int, default=3)
    p.add_argument('--batch', type=int, default=96)
    p.add_argument('--seed', type=int, default=944)
    a = p.parse_args()
    run(a.frames, a.out, a.steps, a.seed, a.threads, a.batch)
