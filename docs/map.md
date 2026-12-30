# Kort, søgning og kreditering

Kortet viser Danmarks 98 kommuner med firecifrede kommunekoder. **Grænserne er et øjebliksbillede af DAGI den 29. december 2026.** De er tilpasset til et oversigtskort. Navne og koder er kontrolleret mod Danmarks Statistik. Christiansø har statistiknummer 411, men hører [ikke under en kommune](https://www.dst.dk/da/Statistik/dokumentation/nomenklaturer/nuts).

## Data og licens

| Indhold | Kilde og bearbejdning |
| --- | --- |
| Omrids og øer | [Danmarks Meteorologiske Institut, Kort og Grunddata](https://datafordeler.dk/vejledning/brugervilkaar/dmikg-geografiske-data/), [DAGI Kommuneinddeling via Vejdirektoratet, lag 7](https://kort.vd.dk/server/rest/services/Grunddata/Danmarks_Administrative_Geografiske_Inddelinger/MapServer/7). Siden sidst har forenklet fælles grænser og kystlinjer, udvalgt øer og flyttet Bornholm til et separat felt. |
| Kommuner | Danmarks Statistik, [Statistikbanken FOLK1A](https://www.statistikbanken.dk/FOLK1A), områdekoder og danske navne, tabel opdateret 10. november 2026. [Vilkår for anvendelse](https://www.dst.dk/da/Statistik/hjaelp-til-statistikbanken/api). |
| Søgning | [GeoNames](https://www.geonames.org/), danske postnumre og udvalgte stednavne. Udtrækkene er filtreret og suppleret med stavemåder, øer og bydele. |

Kildedata er bearbejdet af Siden sidst under [Creative Commons Navngivelse 4.0 International](https://creativecommons.org/licenses/by/4.0/deed.da). Kilderne har ikke godkendt placeringen af historier eller kortets udformning.

Postnumre kan gå på tværs af kommunegrænser. Søgningen foreslår kommuner, og læseren vælger selv. Et match i søgeregistret kan ikke alene afgøre, hvor en hændelse fandt sted. Eksempelvis findes Kastrup flere steder, mens 2770 Kastrup peger på Tårnby. Søgning på Amager kan give København, Tårnby og Dragør. Et punkt på kortet markerer kommunens område, ikke den præcise adresse.

## Byg og kontrollér kortet lokalt

Den fastlåste fil `data/dk-2026.geojson` er kilde til `public/dk.json` og `web/geography.json`. Node 24 kan danne visningen uden netværksadgang, nøgler, eksterne kortfliser eller nye npm-pakker. En nyhedsopdatering kræver ingen ny import af grænser.

```sh
node scripts/build-map.mjs
node scripts/build-map.mjs --check
```

Kontrollen kræver 98 unikke koder og navne, gyldige koordinater, lukkede ringe og et ankerpunkt inden for hver kommune. Den tester bl.a. Kastrup, Hvidovre, Aarhus og økommuner. Et ekstra tjek slår alle 98 ankerpunkter op i de færdige kortflader og prøver bl.a. Frederiksberg, Rønne, Christiansø og åbent hav.

Nabokommuner har en fælles grænselinje på land. Et enkelt berøringspunkt, en bro eller en færgeforbindelse tæller ikke. Der er 186 par i udtrækket. Positionsopslag bruger samme projektion og flader som den synlige tegning. Koordinaterne behandles i browseren. Tæt på en forenklet grænse eller kyst kan resultatet afvige. Søg på by eller postnummer ved tvivl.

SVG bruger `viewBox="0 0 640 660"` og `fill-rule="evenodd"`. Projektionen er Lamberts arealtro azimutalprojektion. Bornholm er vist i samme målestok med eget centrum. Den separate ramme ligger ved x 536, y 542 med bredde 94 og højde 108. Hvert anker er beregnet som centrum for en stor indskrevet cirkel i kommunen.

## Opdatér kildedata ved behov

Den almindelige kontrol kræver kun Node. Importen er prøvet på Python 3.13 med `shapely==2.2.0` og `pyproj==3.8.0`. Den vælger én gyldig flade pr. kommune ud fra Virkningfra og Virkningtil. Fremtidige grænser, der allerede er offentliggjort, kommer først med ved en ny import efter ikrafttræden. Kildetjenesten kan ændre sig.

Den historiske fil `data/dk-2014.geojson` er bevaret for at kunne genbruge de gennemgåede navne og søgeord fra december 2026. Dens geometri fra [DAGI via Neogeografen](https://github.com/Neogeografen/dagi/tree/aa7d2c48233ba5ec5edb7ab69c6847733ec1da42) ved Geodatastyrelsen og [@geodanmark](https://www.geodanmark.dk/home/vejledninger/vilkaar-for-data-anvendelse/) indgår ikke i det nye kort. De sidste tre filer herunder bruges kun ved opdatering af navnene og søgeordene.

| Fil | Hentet 29. december 2026 | SHA-256 for det oprindelige udtræk |
| --- | --- | --- |
| kommuner.geojson | [Vejdirektoratets DAGI-tjeneste](https://kort.vd.dk/server/rest/services/Grunddata/Danmarks_Administrative_Geografiske_Inddelinger/MapServer), samlet med `fetch-dagi.py` | `9e07ccf9ae70d45b4c8486e36bf08234a7156bb3e1fea6a96163e24a4eaa6d36` |
| folk1a.json | [Statistikbanken](https://api.statbank.dk/v1/tableinfo/FOLK1A?lang=da) | `d09952719c14bf9502e7c1ebe2933664003726e63b203e42ae8d029bb3b40684` |
| postal.zip | [GeoNames, danske postnumre](https://download.geonames.org/export/zip/DK.zip) | `7cef67bb226cc88b7d4c025d639185848070bdd8aa4b4629986e3ca5da22ebf1` |
| towns.zip | [GeoNames, dansk stedregister](https://download.geonames.org/export/dump/DK.zip) | `f6719fd8a39aabe5c4f94a69f532973cabc77437dadc54ddfc7b600e3ddc36e0` |

```sh
python scripts/fetch-dagi.py ../kommuner.geojson
python scripts/import-map.py --dagi ../kommuner.geojson
node scripts/build-map.mjs
node scripts/build-map.mjs --check
python scripts/catalog-check.py
```

De 1.617.118 koordinater blev projiceret til ETRS89 / UTM 32N, afrundet til 0,1 m og forenklet samlet med en tolerance på 175 m. Efter forenkling er meget små flader og huller under ca. 2.500 m² udeladt. Resultatet kontrolleres for ugyldige og overlappende flader. Kortet er uegnet til matrikelopslag og navigation.

Tilføj `--statbank folk1a.json --postal postal.zip --towns towns.zip` til importen for at opdatere søgeord. Stedregistret bidrager med bebyggelser på mindst 500 indbyggere, når både kommunekode og punkt passer. Postregisteret giver yderligere navne og postnumre. Særlige postnumre og to modstridende poster i København V er udeladt. Ved ændringer gennemgås søgning, øer, markører, gyldighed og kreditering inden udgivelse.
