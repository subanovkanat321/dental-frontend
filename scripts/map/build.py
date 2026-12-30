#!/usr/bin/env python3
"""
Карта для каталога /clinics из данных OpenStreetMap — без ключей и чужих серверов.

    pip install osmium shapely tippecanoe
    osmium extract -s simple -b 69.2,39.1,80.3,43.3 asia-latest.osm.pbf -o kg.osm.pbf   # или готовый kyrgyzstan-latest
    python3 scripts/map/build.py kg.osm.pbf ../dental/src/main/resources/geo/houses.tsv.gz

Получаются два файла:
  src/site/map/kg.pmtiles — векторная карта: страна целиком (дороги, озёра, города), в городах — улицы, дома, парки;
  houses.tsv.gz — точки домов для бэка: «город, названия улицы, дом:широта,долгота» (адрес клиники → точка на карте);
  «Бишкек+» — сёла вокруг города: свой «проспект Чуй» есть и в Лебединовке, и в Новопавловке.

Данные © участники OpenStreetMap, лицензия ODbL: подпись на карте обязательна.
"""
import collections
import gzip
import json
import pathlib
import re
import subprocess
import sys
import tempfile

import osmium
from shapely import wkb
from shapely.geometry import Point, box, mapping

ROOT = pathlib.Path(__file__).resolve().parents[2]
# Города с подробной картой: запад, юг, восток, север
CITIES = {
    'Бишкек': (74.40, 42.74, 74.80, 42.98), 'Ош': (72.70, 40.44, 72.90, 40.62), 'Джалал-Абад': (72.93, 40.89, 73.06, 40.98),
    'Каракол': (78.34, 42.44, 78.45, 42.54), 'Токмок': (75.23, 42.80, 75.35, 42.87), 'Кара-Балта': (73.80, 42.78, 73.92, 42.85),
    'Талас': (72.20, 42.50, 72.28, 42.54), 'Нарын': (75.93, 41.41, 76.05, 41.44), 'Баткен': (70.78, 40.04, 70.86, 40.08),
    'Балыкчы': (76.10, 42.43, 76.25, 42.48), 'Чолпон-Ата': (77.04, 42.63, 77.12, 42.67), 'Кант': (74.80, 42.86, 74.90, 42.92),
    'Узген': (73.27, 40.74, 73.34, 40.79), 'Кызыл-Кия': (72.08, 40.23, 72.16, 40.28), 'Сокулук': (74.24, 42.83, 74.36, 42.89),
}
BOXES = {name: box(*b) for name, b in CITIES.items()}
ROADS = {'motorway': 1, 'trunk': 1, 'primary': 2, 'secondary': 3, 'tertiary': 3, 'unclassified': 4, 'residential': 4, 'living_street': 4,
         'pedestrian': 5, 'service': 5, 'motorway_link': 3, 'trunk_link': 3, 'primary_link': 3, 'secondary_link': 4, 'tertiary_link': 4}
# С какого масштаба видна дорога: главные — на карте страны, остальные — только в городах
ROAD_ZOOM = {1: 5, 2: 7, 3: 11, 4: 13, 5: 14}
GREEN = {('leisure', 'park'), ('leisure', 'garden'), ('leisure', 'stadium'), ('leisure', 'pitch'), ('landuse', 'forest'), ('landuse', 'grass'),
         ('landuse', 'recreation_ground'), ('landuse', 'cemetery'), ('natural', 'wood')}
# Дорога, обрезанная краем вырезки, — без координат части точек; контур, который не замкнулся
BROKEN = (RuntimeError, osmium.InvalidLocationError)
PLACES = {'city': 5, 'town': 8, 'suburb': 12, 'neighbourhood': 13, 'quarter': 13, 'village': 11}


def city_of(lon, lat):
    return next((n for n, (w, s, e, t) in CITIES.items() if w <= lon <= e and s <= lat <= t), None)


def names(tags):
    """n — по-русски (или как на табличке), k — по-кыргызски, если отличается."""
    ru, ky = tags.get('name:ru') or tags.get('name'), tags.get('name:ky')
    out = {'n': ru} if ru else {}
    if ky and ky != ru:
        out['k'] = ky
    return out


class Reader(osmium.SimpleHandler):
    def __init__(self, out):
        super().__init__()
        self.out, self.wkb = out, osmium.geom.WKBFactory()
        self.houses = collections.defaultdict(dict)
        self.aliases = collections.defaultdict(set)
        self.limits = {}

    def put(self, layer, geom, props, low, high=14):
        self.out.write(json.dumps({'type': 'Feature', 'properties': props, 'geometry': mapping(geom),
                                   'tippecanoe': {'layer': layer, 'minzoom': low, 'maxzoom': high}}, ensure_ascii=False) + '\n')

    def house(self, tags, lon, lat):
        number, street = tags.get('addr:housenumber'), tags.get('addr:street') or tags.get('addr:place')
        city = number and street and city_of(lon, lat)
        if city:
            for one in re.split(r'[;,]', number):
                if one.strip():
                    self.houses[city, street.strip()].setdefault(one.strip(), []).append((round(lat, 5), round(lon, 5)))

    def node(self, n):
        t = n.tags
        if 'addr:housenumber' in t:
            self.house(t, n.location.lon, n.location.lat)
        low = PLACES.get(t.get('place'))
        if low and names(t):
            lon, lat = n.location.lon, n.location.lat
            if low < 11 or city_of(lon, lat):
                people = re.sub(r'\D', '', t.get('population', '')) or '0'
                self.out.write(json.dumps({'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': [lon, lat]},
                                           'properties': {**names(t), 'z': low, 'p': int(people)},
                                           'tippecanoe': {'layer': 'place', 'minzoom': low, 'maxzoom': 14}}, ensure_ascii=False) + '\n')

    def way(self, w):
        t = w.tags
        kind = ROADS.get(t.get('highway'))
        river = t.get('waterway') in ('river', 'canal')
        rail = t.get('railway') == 'rail' and 'service' not in t
        if not (kind or river or rail) or (kind == 5 and t.get('service') in ('parking_aisle', 'driveway')):
            return
        try:
            line = wkb.loads(self.wkb.create_linestring(w), hex=True)
        except BROKEN:
            return
        layer = 'road' if kind else 'river' if river else 'rail'
        props = {'t': kind} if kind else {}
        low = ROAD_ZOOM[kind] if kind else 9
        if low < 11:  # на карте страны — линия без названия
            self.put(layer, line.simplify(0.002), props, low, 10)
        inside = [(c, line.intersection(b)) for c, b in BOXES.items() if line.intersects(b)]
        for city, part in inside:
            if not part.is_empty:
                self.put(layer, part, {**props, **(names(t) if kind and kind < 5 else {})}, max(low, 11))
                if kind:
                    known = {v.strip() for k in ('name', 'name:ru', 'name:ky', 'old_name', 'old_name:ru', 'alt_name', 'alt_name:ru', 'official_name') for v in t.get(k, '').split(';') if v.strip()}
                    if len(known) > 1:
                        self.aliases[city].add(frozenset(known))

    def limit(self, a):
        """Граница города: по ней отличаем его улицы от улиц соседних сёл с теми же названиями."""
        name = re.sub(r'^(город|г\.) ', '', a.tags.get('name:ru') or a.tags.get('name') or '')
        if name in BOXES:
            try:
                shape = wkb.loads(self.wkb.create_multipolygon(a), hex=True)
            except BROKEN:
                return
            if shape.intersects(BOXES[name]) and (name not in self.limits or shape.area < self.limits[name].area):
                self.limits[name] = shape

    def area(self, a):
        t = a.tags
        if t.get('boundary') == 'administrative' or t.get('place') in ('city', 'town'):
            return self.limit(a)
        building = 'building' in t
        if building or 'addr:housenumber' in t:
            try:
                shape = wkb.loads(self.wkb.create_multipolygon(a), hex=True)
            except BROKEN:
                return
            middle = shape.representative_point()
            self.house(t, middle.x, middle.y)
            # Мелкие сараи на карте не нужны: 40 м² ≈ 4.5e-9 кв. градуса
            if building and shape.area > 6e-9 and city_of(middle.x, middle.y):
                self.put('building', shape.simplify(0.00002), {}, 14)
            return
        water = t.get('natural') == 'water' or t.get('landuse') == 'reservoir'
        green = any(t.get(k) == v for k, v in GREEN)
        if not (water or green):
            return
        try:
            shape = wkb.loads(self.wkb.create_multipolygon(a), hex=True)
        except BROKEN:
            return
        layer = 'water' if water else 'green'
        if water and shape.area > 2e-3:  # Иссык-Куль, Сон-Куль, Чатыр-Куль, Токтогул
            self.put(layer, shape.simplify(0.002), names(t), 5, 10)
        for b in BOXES.values():
            if shape.intersects(b):
                self.put(layer, shape.intersection(b).simplify(0.00003), names(t) if shape.area > 4e-6 else {}, 11 if shape.area > 1e-6 else 13)


def write_houses(reader, path):
    """Строка — улица: город, названия через |, дома «номер:широта,долгота» через пробел (5 знаков ≈ 1 м)."""
    lines, streets = [], collections.defaultdict(dict)
    for (city, street), homes in reader.houses.items():
        limit = reader.limits.get(city)
        for n, spots in homes.items():
            for lat, lon in spots:
                inside = limit is None or limit.contains(Point(lon, lat))
                streets[city if inside else city + '+', street].setdefault(n, (lat, lon))
    for (city, street), homes in sorted(streets.items()):
        known = {street}
        for group in reader.aliases[city.rstrip('+')]:
            if street in group:
                known |= group
        base = min(homes.values())
        spots = ' '.join(f"{n.replace(' ', '')}:{round((lat - base[0]) * 1e5)},{round((lon - base[1]) * 1e5)}" for n, (lat, lon) in sorted(homes.items()))
        lines.append('\t'.join([city, '|'.join([street, *sorted(known - {street})]), f'{base[0]:.5f},{base[1]:.5f}', spots]))
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, 'wb') as raw, gzip.GzipFile(filename='', mode='wb', fileobj=raw, mtime=0, compresslevel=9) as f:
        f.write(('\n'.join(lines) + '\n').encode())
    print('границы:', ', '.join(sorted(reader.limits)))
    print('дома:', sum(map(len, streets.values())), 'улицы:', len(lines), 'КБ:', path.stat().st_size // 1024)


def main():
    source, houses = sys.argv[1], pathlib.Path(sys.argv[2])
    tiles = ROOT / 'src/site/map/kg.pmtiles'
    tiles.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        shapes = pathlib.Path(tmp) / 'shapes.geojsonl'
        with open(shapes, 'w', encoding='utf8') as out:
            reader = Reader(out)
            reader.apply_file(source, locations=True, idx='flex_mem')
        write_houses(reader, houses)
        subprocess.run(['tippecanoe', '-q', '--force', '-o', str(tiles), '-Z5', '-z14', '-P', '--read-parallel', '--no-tile-size-limit', '--no-feature-limit',
                        '--simplification=4', '--detect-shared-borders', '--coalesce', '--reorder', '--drop-smallest-as-needed', '-r1',
                        '--attribution=© OpenStreetMap', '--name=Tish', str(shapes)], check=True)
    print('карта, КБ:', tiles.stat().st_size // 1024)


if __name__ == '__main__':
    main()
