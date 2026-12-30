"""Publish the reviewed catalog and check due evidence without accessing readers or the live database."""
import json
from atlas import digest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import build_opener, Request
from atlas_io import COPENHAGEN, NoRedirect, SITE, iso

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/atlas/case-checks.json'
SOURCES = json.loads((ROOT / 'data/case-links.json').read_text())


# A review reminder from the previously published Pages case-checks.json on 2026-12-30.
# Keep it separate from the archive and never infer an editorial outcome from it.
PRIOR_REMINDERS = {'hera-dimorphos': '2026-11-25'}


def read(url):
    with build_opener(NoRedirect()).open(Request(url, headers={'User-Agent':'SidenSidst/1.0'}), timeout=10) as r:
        raw = r.read(1024001)
        if len(raw) > 1024000:
            raise ValueError('Too large')
        return json.loads(raw)


def check(url):
    try:
        # Only URLs in the versioned allowlist reach this step, never a URL from a feed.
        with build_opener(NoRedirect()).open(Request(url, method='HEAD'), timeout=8) as r:
            return 'reachable' if r.status == 200 else 'review'
    except Exception:
        return 'unverified'


def main():
    now = datetime.now(timezone.utc)
    today = now.astimezone(COPENHAGEN).date().isoformat()
    # Only the version-controlled JSON literal is published, never browser inputs
    # or unreviewed output from the editorial service. Reject nonliteral changes.
    source = (ROOT / 'app/lib/case-catalog.ts').read_text(encoding='utf-8')
    literal = source.split('export const CASE_CATALOG: TrackedCase[] = ', 1)[1]
    cases = json.loads(literal.strip().removesuffix(';'))
    if not cases or len({c['id'] for c in cases}) != len(cases):
        raise ValueError("Invalid reviewed case catalog")
    snapshot = dict(cases=cases, storage='catalog', generatedAt=iso(now), monitoring=dict(
        state='manual', label='Sagerne er fra det redaktionelle arkiv. Se den seneste kildekontrol i hver sag.'))
    OUT.parent.mkdir(exist_ok=True, parents=True)
    (OUT.parent / 'cases.json').write_text(json.dumps(snapshot, ensure_ascii=False) + '\n', encoding='utf-8')
    version = digest([cases, SOURCES, PRIOR_REMINDERS])
    result = dict(day=today, version=version, checkedAt=iso(now), status='unavailable', pending=[])
    try:
        previous = read(SITE + 'atlas/case-checks.json')
        if (previous.get('version') == version and previous.get('day') == today and previous.get('status') == 'checked'
            and all(i.get('id') in SOURCES for i in previous.get('pending', []))):
            fields = ('id', 'due', 'reachable', 'total')
            rows = [{key:r[key] for key in fields} for r in previous['pending']]
            if all(isinstance(r['reachable'], int) and isinstance(r['total'], int)
                   and datetime.strptime(r['due'], '%Y-%m-%d') for r in rows):
                OUT.write_text(json.dumps(dict(day=today, version=version, checkedAt=iso(datetime.fromisoformat(previous['checkedAt'])),
                                               status='checked', pending=rows))+'\n')
                return
    except Exception:
        pass
    try:
        for case in cases:
            latest=case['updates'][-1]['snapshot']
            key=case['id']
            due=latest['nextStep']['expectedAt'] or PRIOR_REMINDERS.get(key)
            if not due or latest['status']=='resolved' or due>=today or key not in SOURCES:
                continue
            datetime.strptime(due, '%Y-%m-%d')
            urls = [url for url in SOURCES[key] if url in case['monitoring']['sourceUrls']]
            with ThreadPoolExecutor(max_workers=2) as pool:
                results=list(pool.map(check,urls))
            result['pending'].append(dict(id=key, due=due, reachable=results.count('reachable'), total=len(urls)))
        result['status']='checked'
    except Exception:
        print('Case checks unavailable. No editorial change inferred.')
    OUT.write_text(json.dumps(result)+'\n')
    print('Pending editorial checks:',len(result['pending']))

if __name__ == '__main__':
    main()
