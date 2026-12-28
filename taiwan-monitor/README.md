# Strait Monitor

**[Åbn det interaktive dashboard](https://taiwan-monitor-dd.doriansorian.chatgpt.site)** · [Metode og kilder](https://taiwan-monitor-dd.doriansorian.chatgpt.site/#metode) · [Døgnrapporter](https://taiwan-monitor-dd.doriansorian.chatgpt.site/#rapporter)

Afviger Kinas militære aktivitet omkring Taiwan fra det historiske niveau efter nyheden om USA’s angreb på Cuba?

[![Taiwanstrædet og den historiske kurve for militærflyvninger](public/preview.png)](https://taiwan-monitor-dd.doriansorian.chatgpt.site)

## Hvad kan du se?

Vælg en af de tre indikatorer. Grafen viser det daglige antal kinesiske militærflyvninger, antallet af kinesiske flådefartøjer eller den delmængde af flyvningerne, som Taiwan rapporterer over strædets midterlinje eller i udvalgte dele af sin luftforsvarsidentifikationszone (ADIZ). En flyvning i en ADIZ er ikke i sig selv en krænkelse af territorialt luftrum.

Flyvninger tælles som *sorties*. Samme fly kan indgå flere gange. Det samme skib kan indgå i flere døgnrapporter. Flådetallene udelader andre statslige fartøjer. Dashboardet viser aggregerede tal uden positionsdata.

## Før og efter

Skillelinjen er [Reuters’ melding om angrebet](https://www.reuters.com/world/americas/trump-says-us-military-launched-precision-strike-against-cuba-2026-12-28/) 28. december 2026 kl. 08.17 dansk tid, svarende til kl. 15.17 i Taiwan. Tidspunktet for selve angrebet kan ligge tidligere.

| Rapportdato i Taiwan | Betydning |
| --- | --- |
| 28. december 2026 | Sidste rapport før nyheden. Hvert måledøgn slutter kl. 06 i Taiwan. |
| 29. december 2026 | Dækker timer både før og efter. Vises i rådata og udelades af sammenligningen. |
| 30. december 2026 | Første komplette måledøgn efter nyheden. |
| 5. januar 2027 | Første mulige syvdagesgennemsnit efter nyheden, hvis alle syv døgn er registreret. |

### En enkel, forklarlig sammenligning

1. Vælg 30, 90 eller 365 døgn frem til og med 28. december som fast reference. Standardvalget er 90 døgn. Grafens viste tidsrum kan vælges uafhængigt.
2. Beregn medianen og det centrale interval fra 5. til 95. percentil. For en sorteret serie med `n` observationer interpoleres der lineært omkring det nulbaserede indeks `p × (n − 1)`.
3. Markér observationer strengt uden for intervallet med orange. Manglende tal og ikke-godkendte observationer efterlader huller. I ugevisning sammenlignes gennemsnit af syv sammenhængende døgn med tilsvarende vinduer inden for referenceperioden.

De overlappende syvdagesvinduer er afhængige. Ekstreme dage kan også forekomme uden en ny begivenhed. Metoden er beskrivende. Den kan hverken fastslå en årsagssammenhæng med Cuba eller forudsige en konflikt.

## Opdatering og datakvalitet

Den faste historik i [baseline.json](data/baseline.json) indeholder 1.093 rapportdatoer fra 1. januar 2024 til og med 28. december 2026. Hver række har dato, flyvninger, flådefartøjer, delmængden over midterlinjen eller i ADIZ samt rapport-id. Tre manglende flådetal bevares som `null`. Data kan eksporteres med **Hent CSV**.

Siden tjekker for nye døgnrapporter ved åbning, når fanen igen er synlig, og hvert tiende minut i en aktiv fane. Det kan tage tid, før kilderne har registreret en offentliggjort rapport. **Taiwan Strait Watch** har prioritet, og **The Reporter** supplerer manglende rapporter. Begge bearbejder de samme officielle rapporter. Nye rækker gemmes lokalt i browseren. Den historiske reference forbliver uændret.

Nyhedsfeeden tjekkes hvert femte minut og viser et søgeordsfiltreret udvalg af links fra [Focus Taiwan](https://focustaiwan.tw/cross-strait) og [USNI News](https://news.usni.org/tag/taiwan-strait). Overskrifterne indgår ikke i beregningerne.

## Kør lokalt

Brug Node.js 22.13 eller nyere. Det selvstændige Next.js-projekt ligger i mappen `taiwan-monitor` på grenen af samme navn.

```sh
git clone --branch taiwan-monitor --single-branch https://github.com/drdur88/SidenSidst.git
cd SidenSidst/taiwan-monitor
npm ci
npm test
npm run dev
```

Åbn [localhost:3000](http://localhost:3000). Ingen nøgler er nødvendige. Brug `npm run build` efterfulgt af `npm start` til produktion. De to serverruter kræver en server med adgang til kilderne. Den offentlige version bruger samme brugerflade og beregninger på Vinext.

- [Beregninger og inputkontrol](core/analysis.mjs)
- [Nyhedsfilter](core/feed.mjs)
- [Automatiske tests](tests/check.test.mjs) med syntetiske fremtidige værdier, som udelukkende bruges i testene.

## Kilder og rettigheder

- [Taiwans forsvarsministerium, ROC Ministry of National Defense](https://www.mnd.gov.tw/en/news/PlaactList), originale døgnrapporter.
- [Taiwan Strait Watch](https://taiwanstraitwatch.org/data/) og ROC Ministry of National Defense, [daglig CSV](https://taiwanstraitwatch.org/data/daily.csv). Den komplette kildefil omfatter også tidlige data fra Gerald C. Brown og Ben Lewis, Taiwan ADIZ Violations Database. Denne visning starter i 2024.
- [The Reporter, Taiwan, PLA Incursions Tracker](https://pla-tracker.twreporter.org/en), [dagligt JSON-udtræk](https://pla-tracker.twreporter.org/api/v1/taiwan/daily-summary.json).
- Daglige data er udvalgt, omformateret og bearbejdet til dansk visning og statistik under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Rettigheder til artikler tilhører udgiverne.
- Kortgrundlag fra [Natural Earth](https://www.naturalearthdata.com/). DM Sans og DM Mono er medtaget under SIL Open Font License i [public](public/).

Drinor Durmishi

