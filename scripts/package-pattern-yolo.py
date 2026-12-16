"""Package a trained YOLO11 ONNX model in WeChat subpackages below 2 MB each."""

import argparse
import base64
import hashlib
import json
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('model', type=Path)
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1] / 'qianwen-decode'
    data = args.model.read_bytes()
    digest = hashlib.sha256(data).hexdigest()
    part_size = 1_450_000  # Base64 and the JS wrapper must fit in one subpackage.
    parts = []
    for index, start in enumerate(range(0, len(data), part_size), 1):
        package = f'packages/pattern-model-{index:02d}'
        target = root / package
        target.mkdir(parents=True, exist_ok=True)
        encoded = base64.b64encode(data[start:start + part_size]).decode('ascii')
        (target / 'model.js').write_text(f"module.exports = {{ base64: '{encoded}' }};\n", encoding='ascii')
        parts.append(package)
    loaders = ',\n    '.join(f"() => require.async('../{part}/model.js')" for part in parts)
    manifest = f"module.exports = {{\n  size: {len(data)},\n  checksum: '{digest}',\n  parts: [\n    {loaders},\n  ],\n}};\n"
    (root / 'utils' / 'pattern-model-manifest.js').write_text(manifest, encoding='ascii')
    config = root / 'app.json'
    app = json.loads(config.read_text(encoding='utf-8'))
    packages = [item for item in app.get('subPackages', []) if not item['root'].startswith('packages/pattern-model-')]
    app['subPackages'] = packages + [{'root': part, 'pages': []} for part in parts]
    config.write_text(json.dumps(app, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'Packaged {len(data)} bytes in {len(parts)} subpackages, SHA-256 {digest}')


if __name__ == '__main__':
    main()
