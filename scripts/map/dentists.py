#!/usr/bin/env python3
"""
Стоматологии с открытой карты OpenStreetMap для каталога tish.kg/clinics — слой, который включает владелец платформы.

    pip install osmium shapely
    python3 scripts/map/dentists.py kg.osm.pbf ../dental/src/main/resources/geo/open-dentists.tsv

Берём только то, что внесли на карту: название, точка, адрес (своего нет — адрес дома, в котором стоит точка, если дом не
дальше 15 м). Телефоны не берём: на карте они бывают старыми и личными. Не берём без названия, с общим названием
(«Стоматология»), старше YEARS лет без правок (могли закрыться) и всё из SKIP. Одно место дважды — остаётся свежая запись.

Данные © участники OpenStreetMap, лицензия ODbL: подпись «© OpenStreetMap» рядом с карточкой обязательна.
"""
import datetime

import math
import pathlib
import re
import sys

import osmium
from shapely.geometry import LineString, Point
from shapely.ops import linemerge, polygonize, unary_union

YEARS = 8
# Отношение OpenStreetMap — граница Кыргызстана
BORDER = 178009
# Не клиника или имя частного лица. Кабинет, названный по имени врача («Доктор …», «Стоматология Фамилиева»), — уже сведения о
# человеке: такие не берём (docs/growth/DENTAL-MAP.md бэкенда, «Перепроверка»). «Доктор Дент» — название, а не имя: остаётся
SKIP = re.compile(r'medik\.kg|^dentist$|^медпункт$|клиника$|стамотология|,\s*чп$|^(доктор|dr\.?)\s+(?!\S*(дент|dent|стом|смайл|smile|зуб))|^стоматология\s+\w+(ов|ев|ин)а$', re.I)
COMMON = re.compile(r'стоматологическ\w*|стоматолог\w*|клиник\w*|частн\w*|центр|dental|clinic|стом|№|осоо', re.I)
SPELL = {'стомотологическая': 'стоматологическая', 'Cтоматологическая': 'стоматологическая', 'алиева': 'Алиева'}


def dental(t):
    return t.get('amenity') == 'dentist' or t.get('healthcare') == 'dentist' or 'dentist' in (t.get('healthcare:speciality') or '')


def metres(a, b, c, d):
    return math.hypot((a - c) * 111_300, (b - d) * 111_300 * math.cos(math.radians(a)))


def inside(ring, la, lo):
    hit = False
    for (a1, o1), (a2, o2) in zip(ring, ring[1:]):
        if (a1 > la) != (a2 > la) and lo < (o2 - o1) * (la - a1) / (a2 - a1) + o1:
            hit = not hit
    return hit


class Border(osmium.SimpleHandler):
    ways = set()

    def relation(self, r):
        if r.id == BORDER:
            self.ways = {m.ref for m in r.members if m.type == 'w'}


class Places(osmium.SimpleHandler):
    """Стоматологии с точкой, линии границы и города с сёлами."""

    def __init__(self, border):
        super().__init__()
        self.border, self.lines, self.towns, self.found = border, [], [], []

    def put(self, kind, o, lat, lon):
        t = o.tags
        self.found.append({'id': f'{kind}{o.id}', 'lat': lat, 'lon': lon, 'day': o.timestamp.date(), 'name': t.get('name:ru') or t.get('name'),
                           'street': t.get('addr:street'), 'house': t.get('addr:housenumber')})

    def node(self, n):
        if n.tags.get('place') in ('city', 'town', 'village') and (n.tags.get('name:ru') or n.tags.get('name')):
            self.towns.append((n.tags['place'], n.tags.get('name:ru') or n.tags.get('name'), n.location.lat, n.location.lon))
        if n.tags and dental(n.tags):
            self.put('n', n, n.location.lat, n.location.lon)

    def way(self, w):
        points = [(n.location.lat, n.location.lon) for n in w.nodes if n.location.valid()] if w.id in self.border or dental(w.tags) else []
        if w.id in self.border and len(points) > 1:
            self.lines.append(LineString([(lo, la) for la, lo in points]))
        elif points:
            la, lo = [p[0] for p in points], [p[1] for p in points]
            self.put('w', w, (min(la) + max(la)) / 2, (min(lo) + max(lo)) / 2)


class Houses(osmium.SimpleHandler):
    """Дом, в котором стоит точка, или ближайший."""

    def __init__(self, places):
        super().__init__()
        self.cells, self.best = {}, {}
        for x in places:
            a, b = self.cell(x['lat'], x['lon'])
            for da in (-1, 0, 1):
                for db in (-1, 0, 1):
                    self.cells.setdefault((a + da, b + db), []).append(x)

    @staticmethod
    def cell(la, lo):
        return int(la * 500), int(lo * 400)

    def house(self, t, points):
        if not t.get('addr:street'):
            return
        for x in self.cells.get(self.cell(*points[0]), ()):
            far = 0 if len(points) > 3 and inside(points, x['lat'], x['lon']) else min(metres(la, lo, x['lat'], x['lon']) for la, lo in points)
            if far <= 45 and far < self.best.get(x['id'], (1e9,))[0]:
                self.best[x['id']] = far, t['addr:street'], t['addr:housenumber']

    def node(self, n):
        if 'addr:housenumber' in n.tags:
            self.house(n.tags, [(n.location.lat, n.location.lon)])

    def way(self, w):
        if 'addr:housenumber' in w.tags:
            points = [(n.location.lat, n.location.lon) for n in w.nodes if n.location.valid()]
            if points:
                self.house(w.tags, points)


def street(text):
    """«Ленина улица», «Лермонтов көчөсү» → «улица Ленина», «улица Лермонтов»: в каталоге адреса написаны одинаково."""
    s = re.sub(r'\s+', ' ', text).strip()
    m = re.match(r'^(.+?) (улица|проспект|переулок|бульвар|микрорайон)$', s)
    if m:
        s = f'{m[2]} {m[1]}'
    s = re.sub(r'^(.+?) көчөсү$|^ул\.? (.+?)(?: көч)?$', lambda m: 'улица ' + (m[1] or m[2]), s)
    return s if re.match(r'^(улица|проспект|переулок|бульвар|микрорайон)', s, re.I) else 'улица ' + s


def name(text):
    s = re.sub(r'["«»]', '', text or '').strip()
    s = re.sub(r',?\s*ОсОО$', '', s)
    for a, b in SPELL.items():
        s = s.replace(a, b)
    bare = re.sub(r'^(частная )?(стоматологическая клиника|стоматология) (?=[A-Z])|\s*стоматологическая клиника$', '', s, flags=re.I).strip()
    return bare[:1].upper() + bare[1:]


def key(text):
    return re.sub(r'[\W_]+', '', COMMON.sub(' ', text.lower().replace('ё', 'е')))


def main():
    source, target = sys.argv[1], pathlib.Path(sys.argv[2])
    border = Border()
    border.apply_file(source)
    places = Places(border.ways)
    places.apply_file(source, locations=True, idx='flex_mem')
    land = unary_union(list(polygonize(linemerge(unary_union(places.lines)))))
    since = datetime.date.today() - datetime.timedelta(days=365 * YEARS)
    rows = [x for x in places.found if x['name'] and x['day'] >= since and land.contains(Point(x['lon'], x['lat'])) and not SKIP.search(x['name'])]
    houses = Houses([x for x in rows if not (x['street'] and x['house'])])
    houses.apply_file(source, locations=True, idx='flex_mem')
    weight = {'city': .35, 'town': .6, 'village': 1}
    out = {}
    for x in sorted(rows, key=lambda x: x['day'], reverse=True):
        town = min(places.towns, key=lambda t: metres(x['lat'], x['lon'], t[2], t[3]) * weight[t[0]])[1]
        title = name(x['name'])
        number = re.search(r'№\s*(\d+)', title)
        bare = key(title) or (number and number[1])
        if not bare:
            continue
        far, s, h = houses.best.get(x['id'], (0, x['street'], x['house']))
        address = f"{street(s)}, {h}" if s and h and far <= 15 else street(s) if s else ''
        same = (town, bare)
        # Одно название дважды: рядом — та же клиника, далеко — другая точка
        if any(k[:2] == same and metres(x['lat'], x['lon'], *at) < 400 for k, (_, *at) in out.items()):
            continue
        out[(*same, x['id'])] = '\t'.join([x['id'], town, title, address, f"{x['lat']:.6f}", f"{x['lon']:.6f}"]), x['lat'], x['lon']
    lines = sorted((v[0] for v in out.values()), key=lambda r: r.split('\t')[1:3])
    target.write_text('# © участники OpenStreetMap, ODbL. Собирает scripts/map/dentists.py фронта\n' + '\n'.join(lines) + '\n', encoding='utf-8')
    print(len(places.found), 'в выгрузке,', len(rows), 'подходят,', len(lines), 'записали')


if __name__ == '__main__':
    main()
