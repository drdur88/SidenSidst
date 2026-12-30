"""Download public Danish administrative areas for manual review before import."""
import argparse
import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

LAYER = ('https://kort.vd.dk/server/rest/services/Grunddata/'
         'Danmarks_Administrative_Geografiske_Inddelinger/MapServer/7/query?')


def query(**params):
    with urllib.request.urlopen(LAYER + urllib.parse.urlencode(params), timeout=120) as response:
        body = json.load(response)
    if 'features' not in body or body.get('exceededTransferLimit'):
        raise ValueError('Invalid or truncated DAGI result')
    return body['features']


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('destination', type=Path)
    args = parser.parse_args()
    now = int(time.time() * 1000)
    items = query(where='1=1', outFields='*', returnGeometry='false', f='json')
    selected = [item['attributes'] for item in items if item['attributes']['KommuneKode'] != 411
                and (item['attributes']['Virkningfra'] or 0) <= now
                and (item['attributes']['Virkningtil'] or float('inf')) > now]
    ids = [str(row['ObjectID']) for row in selected]
    codes = {row['KommuneKode'] for row in selected}
    if len(codes) != 98 or len(ids) != 98:
        raise ValueError('Expected exactly one current geometry per municipality')
    features = []
    for start in range(0, len(ids), 16):
        features.extend(query(objectIds=','.join(ids[start:start + 16]),
                              outFields='KommuneKode,Navn,Virkningfra,Virkningtil',
                              returnGeometry='true', outSR='4326', geometryPrecision=7, f='geojson'))
    if len(features) != 98 or {item['properties']['KommuneKode'] for item in features} != codes:
        raise ValueError('Incomplete second response')
    args.destination.write_text(json.dumps({'type': 'FeatureCollection', 'features': features},
                                           separators=(',', ':'), ensure_ascii=False), encoding='utf-8')


if __name__ == '__main__':
    main()
