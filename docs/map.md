# Kort, søgning og kreditering

Kortet viser Danmarks 98 kommuner med firecifrede kommunekoder. **Kommunegrænserne er fra 13. februar 2014** og er forenklet til et oversigtskort. Navne og koder er kontrolleret mod Danmarks Statistik i december 2026. Mindre efterfølgende ændringer i kystlinjer og grænser kan mangle. Christiansø har statistiknummer 411, men hører [ikke under en kommune](https://www.dst.dk/da/Statistik/dokumentation/nomenklaturer/nuts).

## Data og licens

| Indhold | Kilde og bearbejdning |
| --- | --- |
| Omrids og øer | [DAGI, historisk FOT-udtræk ved Geodatastyrelsen og Danske Kommuner](https://github.com/Neogeografen/dagi/tree/aa7d2c48233ba5ec5edb7ab69c6847733ec1da42), målestok 1 til 500.000. Fælles grænser er forenklet, fladerne samlet pr. kommune og Bornholm flyttet til et separat felt. Kredit til [@geodanmark](https://www.geodanmark.dk/home/vejledninger/vilkaar-for-data-anvendelse/) og [Danmarks Meteorologiske Institut, Kort og Grunddata](https://datafordeler.dk/vejledning/brugervilkaar/dmikg-geografiske-data/). |
| Kommuner | Danmarks Statistik, [Statistikbanken FOLK1A](https://www.statistikbanken.dk/FOLK1A), områdekoder og danske navne, tabel opdateret 10. november 2026. [Vilkår for anvendelse](https://www.dst.dk/da/Statistik/hjaelp-til-statistikbanken/api). |
| Søgning | [GeoNames](https://www.geonames.org/), danske postnumre og udvalgte stednavne. Udtrækkene er filtreret og suppleret med stavemåder, øer og bydele. |

Kildedata er bearbejdet af Siden sidst under [Creative Commons Navngivelse 4.0 International](https://creativecommons.org/licenses/by/4.0/deed.da). Kilderne har ikke godkendt placeringen af historier eller kortets udformning.

Postnumre kan gå på tværs af kommunegrænser. Søgningen foreslår kommuner, og læseren vælger selv. Et match i søgeregistret kan ikke alene afgøre, hvor en hændelse fandt sted. Eksempelvis findes Kastrup flere steder, mens 2770 Kastrup peger på Tårnby. Søgning på Amager kan give København, Tårnby og Dragør. Et punkt på kortet markerer kommunens område, ikke den præcise adresse.

## Byg og kontrollér kortet lokalt

Den fastlåste fil `data/dk-2014.geojson` er kilde til `public/dk.json`. Node 24 kan danne visningen uden netværksadgang, nøgler, eksterne kortfliser eller nye npm-pakker. En nyhedsopdatering kræver ingen ny import af grænser.

```sh
node scripts/build-map.mjs
node scripts/build-map.mjs --check
```

Kontrollen kræver 98 unikke koder og navne, gyldige koordinater, lukkede ringe og et ankerpunkt inden for hver kommune. Den tester konkrete opslag, herunder Kastrup, Hvidovre, Aarhus og økommuner, og sammenligner resultatet med den udgivne fil.

SVG bruger `viewBox="0 0 640 660"` og `fill-rule="evenodd"`. Projektionen er Lamberts arealtro azimutalprojektion. Bornholm er vist i samme målestok med eget centrum. Den separate ramme ligger ved x 536, y 542 med bredde 94 og højde 108. Hvert anker er beregnet som centrum for en stor indskrevet cirkel i kommunen.

## Opdatér kildedata ved behov

Den almindelige kontrol kræver kun Node. Ved en ny import bruges Python 3.12 med `shapely==2.2.0` og `pyproj==3.8.0`. Importen bruger fire lokale filer. Gem dem separat, da de to danske GeoNames-arkiver begge hedder DK.zip.

| Fil | Hentet 29. december 2026 | SHA-256 for det oprindelige udtræk |
| --- | --- | --- |
| kommuner.geojson | [DAGI via Neogeografen, låst udgave](https://raw.githubusercontent.com/Neogeografen/dagi/aa7d2c48233ba5ec5edb7ab69c6847733ec1da42/geojson/kommuner.geojson) | `78003a638315d0c359807371f09f0a680c8077f26e30797315b9ae5436560b7c` |
| folk1a.json | [Statistikbanken](https://api.statbank.dk/v1/tableinfo/FOLK1A?lang=da) | `d09952719c14bf9502e7c1ebe2933664003726e63b203e42ae8d029bb3b40684` |
| postal.zip | [GeoNames, danske postnumre](https://download.geonames.org/export/zip/DK.zip) | `7cef67bb226cc88b7d4c025d639185848070bdd8aa4b4629986e3ca5da22ebf1` |
| towns.zip | [GeoNames, dansk stedregister](https://download.geonames.org/export/dump/DK.zip) | `f6719fd8a39aabe5c4f94a69f532973cabc77437dadc54ddfc7b600e3ddc36e0` |

```sh
python scripts/import-map.py --dagi kommuner.geojson --statbank folk1a.json --postal postal.zip --towns towns.zip
node scripts/build-map.mjs
node scripts/build-map.mjs --check
```

Importen kontrollerer kommunekoder før simplificering og validerer fælles grænser, de 308 polygoner og øernes bevarelse. Stedregistret bidrager med bebyggelser på mindst 500 indbyggere, når både kommunekode og punkt passer. Postregisteret giver yderligere navne og postnumre. Særlige postnumre og to modstridende poster i København V er udeladt.

Ved ændringer i kildefilerne skal forskellene gennemgås inden udgivelse. Brug nyere [DAGI Kommuneinddeling fra Datafordeleren](https://datafordeler.dk/dataoversigt/danmarks-administrative-geografiske-inddeling-dagi/dagi-fildownload/) ved adgang til officiel import. Nye filformater kræver tilpasning af importen. Behold samme firecifrede nøgler, opdatér årstal og kildeangivelser i både kort og dokumentation, og kontrollér søgning, øer og markører igen. En eventuel importnøgle hører aldrig hjemme i browseren eller i repoet.
