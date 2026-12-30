"""Restrict release size, ensure the site is complete, and stamp this build."""
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote

root = Path(__file__).resolve().parents[1] / 'dist-pages'
edition = json.loads((root / 'atlas/manifest.json').read_text())
assert len(edition['regions']) == 98 and edition['count'] > 0
assert all((root / 'atlas' / (key + '.json')).exists() for key in edition['regions'])
assert (root / 'index.html').is_file() and (root / 'dk.json').is_file()
assert (root / 'atlas/case-checks.json').is_file()
cases = json.loads((root / 'atlas/cases.json').read_text())
assert cases['storage'] == 'catalog' and len(cases['cases']) > 0
assert (root / 'atlas/health.json').is_file()
# Only inject the validated version key and ISO time, never publisher text.
assert re.fullmatch('[a-f0-9]{24}', edition['version'])
assert re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z', edition['checkedAt'])
suffix = '?v=' + edition['version'] + '&checked=' + quote(edition['checkedAt'])
html = (root / 'index.html').read_text()
assert html.count('__EDITION_SUFFIX__') == 1 or ("'" + suffix + "'") in html
(root / 'index.html').write_text(html.replace('__EDITION_SUFFIX__', suffix))
sha = os.environ.get('GITHUB_SHA', 'local')
assert sha == 'local' or re.fullmatch('[a-f0-9]{40}', sha)
(root / 'release.json').write_text(json.dumps(dict(commit=sha, version=edition['version'],
    builtAt=datetime.now(timezone.utc).isoformat(timespec='seconds'))) + '\n')
for filename in ('media', 'index', 'state'):
    assert (root / 'atlas' / (filename + '.json')).is_file()
assert not any(f.is_symlink() for f in root.rglob('*'))
files = [p for p in root.rglob('*') if p.is_file()]
for p in files:
    assert not p.is_symlink() and p.suffix in ('.html', '.css', '.js', '.webp', '.svg', '.woff', '.woff2', '.txt', '.json', '.png', '.md'), p
    if p.suffix == '.json':
        assert not re.search(rb'"(?:email|token|password|feedback|subscriber|receipt|apiKey|secret)"\s*:',p.read_bytes(),re.I),p
        json.loads(p.read_bytes())
# Reject oversize artifacts before upload, leaving margin for archive overhead.
size=sum(p.stat().st_size for p in files)
assert size+len(files)*1536<3_000_000, 'Site exceeds the project storage budget'
print(f'Validated {len(files)} files · {size:,} bytes · {sha}')
