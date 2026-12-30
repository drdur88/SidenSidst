"""Rebuild the pinned GeoJSON from reviewed local extracts. See docs/map.md."""
import argparse
import json
import zipfile
from pathlib import Path

import pyproj
import shapely
from shapely.geometry import MultiPolygon, Point, Polygon, shape

ROOT = Path(__file__).resolve().parents[1]
# Other searchable variants and neighbourhoods, not evidence of an event location.
ALIASES = {
    '0101': ['København', 'København K', 'København Ø', 'Vesterbro', 'Nørrebro', 'Østerbro',
             'Amager', 'Amagerbro', 'Ørestad', 'Sydhavn', 'København NV', 'Bispebjerg'],
    '0153': ['Brøndbyøster'],
    '0155': ['Amager', 'Store Magleby'],
    '0159': ['Buddinge'],
    '0167': ['Avedøre Holme'],
    '0169': ['Høje Taastrup'],
    '0173': ['Lyngby', 'Kgs. Lyngby', 'Taarbæk'],
    '0185': ['Kastrup', 'Københavns Lufthavn', 'Vestamager', 'Amager'],
    '0217': ['Elsinore'],
    '0306': ['Nykøbing'],
    '0376': ['Nykøbing', 'Falster'],
    '0390': ['Møn'],
    '0400': ['Allinge-Sandvig', 'Rønne'],
    '0480': ['Nordfyn'],
    '0540': ['Als'],
    '0563': ['Sønderho'],
    '0580': ['Åbenrå'],
    '0707': ['Grenå'],
    '0730': ['Randers'],
    '0751': ['Århus', 'Aarhus Ø', 'Viby Jylland', 'Frederiksbjerg', 'Trøjborg'],
    '0773': ['Nykøbing', 'Mors'],
    '0787': ['Thy'],
    '0820': ['Vesthimmerland'],
    '0851': ['Ålborg', 'Vesterbro'],
}


def geonames(archive):
    with zipfile.ZipFile(archive) as source:
        for line in source.read('DK.txt').decode('utf-8').splitlines():
            yield line.split('\t')


def read_towns(args, municipalities):
    result = {key: set(ALIASES.get(key, [])) for key in municipalities}
    for row in geonames(args.postal):
        code, name, key = row[1], row[2], row[6].zfill(4)
        # Exclude non-geographical/special codes and incorrect Tårnby entries
        # for København V in the GeoNames extract.
        if code < '1000' or code in {'1513', '1532', '1533'}:
            continue
        if key in municipalities and code.isdigit() and len(code) == 4:
            result[key].update((code, name))
    for row in geonames(args.towns):
        key = row[11].zfill(4)
        if row[6] != 'P' or int(row[14]) < 500 or key not in municipalities:
            continue
        if municipalities[key].contains(Point(float(row[5]), float(row[4]))):
            result[key].add(row[1])
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dagi', type=Path, required=True)
    for name in ['statbank', 'postal', 'towns']:
        parser.add_argument('--' + name, type=Path)
    args = parser.parse_args()
    # Keep the existing reviewed search terms when only refreshing geometry.
    # No geometry from the historical file is used in the map.
    original = json.loads((ROOT / 'data/dk-2014.geojson').read_bytes())['features']
    names = {f['properties']['id']: f['properties']['name'] for f in original}
    towns = {f['properties']['id']: set(f['properties']['towns']) for f in original}
    if args.statbank:
        areas = json.loads(args.statbank.read_text(encoding='utf-8'))['variables'][0]['values']
        names = {area['id'].zfill(4): area['text'] for area in areas
                 if int(area['id']) >= 100 and area['id'] != '411'}
    if bool(args.postal) != bool(args.towns):
        parser.error('Refresh --postal and --towns together')
    polygons = {}
    for feature in json.loads(args.dagi.read_text(encoding='utf-8'))['features']:
        key = str(feature['properties']['KommuneKode']).zfill(4)
        if key in polygons or feature['properties']['Navn'].replace(' ', '-') != names[key]:
            raise ValueError(f'Check name and validity for {key}')
        polygons[key] = shape(feature['geometry'])
    if set(polygons) != set(names) or len(names) != 98:
        raise ValueError('Check official municipality codes')
    ids = sorted(names)
    municipalities = {key: polygons[key] for key in ids}
    if args.postal:
        towns = read_towns(args, municipalities)
    projection = pyproj.Transformer.from_crs(4326, 25832, always_xy=True)
    projected = shapely.transform(list(municipalities.values()), projection.transform,
                                  interleaved=False)
    projected = shapely.set_precision(projected, 0.1)
    # Generalise shared edges together, then omit only sub-pixel patches
    # smaller than a 50 m square at the resulting national overview scale.
    generalized = shapely.coverage_simplify(projected, 175)
    simplified = [
        MultiPolygon([Polygon(part.exterior, [h for h in part.interiors if Polygon(h).area > 2500])
                      for part in shapely.get_parts(area) if part.area >= 2500])
        for area in generalized
    ]
    inverse = pyproj.Transformer.from_crs(25832, 4326, always_xy=True)
    geographic = shapely.transform(simplified, inverse.transform, interleaved=False)
    geographic = shapely.set_precision(geographic, grid_size=0.00001)
    if not shapely.coverage_is_valid(geographic) or not shapely.is_valid(geographic).all():
        raise ValueError('Invalid simplified geometry')
    features = []
    for key, polygon, geom in zip(ids, simplified, geographic, strict=True):
        if geom.is_empty or shapely.get_num_geometries(geom) < shapely.get_num_geometries(polygon):
            raise ValueError(f'Missing geography in {key}')
        centre = shapely.maximum_inscribed_circle(polygon, tolerance=20).coords[0]
        anchor = [round(v, 5) for v in inverse.transform(*centre)]
        if not geom.contains(Point(*anchor)):
            raise ValueError(f'Invalid label in {key}')
        props = {'id': key, 'name': names[key], 'anchor': anchor,
                 'towns': sorted(towns[key] - {names[key]})}
        features.append({'type': 'Feature', 'properties': props,
                         'geometry': json.loads(shapely.to_geojson(shapely.orient_polygons(geom)))})
    out = {'type': 'FeatureCollection', 'features': features}
    target = ROOT / 'data' / 'dk-2026.geojson'
    target.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')) + '\n',
                      encoding='utf-8')
    print(f'{len(ids)} municipalities, {shapely.get_num_geometries(geographic).sum()} polygons')


if __name__ == '__main__':
    main()
