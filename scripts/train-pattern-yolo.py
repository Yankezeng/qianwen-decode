"""Train a single-class YOLO11 segmentation checkpoint and export static ONNX."""

import argparse
from pathlib import Path

import cv2
import numpy as np
import torch
from ultralytics import YOLO


def make_samples(motifs, dataset, size):
    rng = np.random.default_rng(271)
    originals = [cv2.imread(str(path), cv2.IMREAD_UNCHANGED)[:, :, 3] for path in sorted(motifs.glob('*.png'))]
    if len(originals) < 4:
        raise ValueError('Provide at least four transparent PNG motif templates')
    solids = []
    for alpha in originals:
        points = cv2.findNonZero((alpha > 110).astype('uint8'))
        x, y, w, h = cv2.boundingRect(points)
        solids.append(alpha[y:y + h, x:x + w])
    for split, count, templates in [('train', 120, solids[:-3]), ('val', 30, solids[-3:])]:
        images, labels = dataset / 'images' / split, dataset / 'labels' / split
        images.mkdir(parents=True, exist_ok=True)
        labels.mkdir(parents=True, exist_ok=True)
        for i in range(count):
            base = rng.uniform(15, 225, 3)
            grain = rng.normal(0, rng.uniform(1, 15), (size, size, 1))
            shade = cv2.resize(rng.normal(0, rng.uniform(8, 32), (5, 5)), (size, size))[:, :, None]
            image = np.clip(base + shade + grain, 0, 255)
            annotation = []
            if i % 12:
                alpha = templates[int(rng.integers(len(templates)))]
                span = rng.uniform(0.47, 0.91) * size
                ratio = span / max(alpha.shape)
                alpha = cv2.resize(alpha, (max(1, round(alpha.shape[1] * ratio)), max(1, round(alpha.shape[0] * ratio))))
                h, w = alpha.shape
                dx, dy = int(rng.integers(0, size - w)), int(rng.integers(0, size - h))
                mask = np.zeros((size, size), dtype='uint8')
                mask[dy:dy + h, dx:dx + w] = alpha
                transform = cv2.getRotationMatrix2D((size / 2, size / 2), rng.uniform(-28, 28), 1)
                mask = cv2.warpAffine(mask, transform, (size, size))
                ink = rng.uniform(190, 250, 3) if base.mean() < 128 else rng.uniform(8, 65, 3)
                mix = mask[:, :, None] / 255
                image = image * (1 - mix) + np.clip(ink + shade * 0.45 + grain, 0, 255) * mix
                # YOLO's polygon labels can't represent holes. Label the motif region;
                # the app uses the original pixels within that region for fine detail.
                points = cv2.findNonZero((mask > 110).astype('uint8'))
                if points is not None:
                    hull = cv2.convexHull(points)
                    polygon = cv2.approxPolyDP(hull, 1.5, True).reshape(-1, 2)
                    if len(polygon) >= 3:
                        annotation.append('0 ' + ' '.join(f'{value / size:.6f}' for value in polygon.flat))
            cv2.imwrite(str(images / f'{i:03d}.jpg'), image.astype('uint8'))
            (labels / f'{i:03d}.txt').write_text('\n'.join(annotation), encoding='utf-8')
    config = dataset / 'pattern.yaml'
    config.write_text(f'path: "{dataset.resolve().as_posix()}"\ntrain: images/train\nval: images/val\nnames:\n  0: pattern\n', encoding='utf-8')
    return config


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--weights', type=Path, required=True)
    parser.add_argument('--workdir', type=Path, required=True)
    data = parser.add_mutually_exclusive_group(required=True)
    data.add_argument('--motifs', type=Path, help='Transparent catalog PNGs for a prototype')
    data.add_argument('--data', type=Path, help='Labeled real-photo YOLO segmentation dataset YAML')
    parser.add_argument('--epochs', type=int, default=8)
    args = parser.parse_args()
    torch.set_num_threads(6)
    size = 320
    config = args.data or make_samples(args.motifs, args.workdir / 'patterns', size)
    model = YOLO(str(args.weights), task='segment')
    model.train(data=str(config), imgsz=size, batch=8, epochs=args.epochs, workers=0,
                project=str(args.workdir / 'runs'), name='pattern', exist_ok=True, plots=False,
                pretrained=True, freeze=10, mosaic=0, close_mosaic=0, degrees=0,
                scale=0.15, translate=0.08, overlap_mask=False, device='cpu', amp=False)
    best = Path(model.trainer.best)
    model = YOLO(str(best), task='segment')
    print(model.export(format='onnx', imgsz=size, opset=12, simplify=False, dynamic=False, nms=False))


if __name__ == '__main__':
    main()
