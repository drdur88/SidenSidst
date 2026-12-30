# Drift af Siden sidst

[Åbn siden](https://drdur88.github.io/SidenSidst/) · [Kørsler](https://github.com/drdur88/SidenSidst/actions/workflows/pages.yml) · [Udgivelse](https://drdur88.github.io/SidenSidst/release.json) · [Kildestatus](https://drdur88.github.io/SidenSidst/atlas/health.json) · [Sagskontrol](https://drdur88.github.io/SidenSidst/atlas/case-checks.json)

## Ansvar og rytme

[Ansvarsfordeling](../AGENTS.md) beskriver 19 genbrugelige Codex-roller. De arbejder kun i en aktiv session. Produktansvarlig tager udgivelsesbeslutningen efter en uafhængig kontrol. Hver af de seks fagansvarlige skal returnere fejl til specialisterne med testdata og et målbart acceptkrav.

| Tidspunkt | Automatisk opgave | Opfølgning |
| --- | --- | --- |
| Minut 07, 22, 37 og 52 UTC | Tjek register og test regler uden netværk. Koordinatoren i `scripts/atlas.py` læser den validerede forrige udgave, vælger forfaldne feeds og danner ét resultat pr. kilde. | Data følger svartid, alder, antal, genforsøg og tilbagevendende fejl i [manifestet](https://drdur88.github.io/SidenSidst/atlas/manifest.json). |
| Når der er ændringer, ny kontrol eller efter ca. 30 min. | Byg og kontrollér en samlet version. Hent kun statiske filer fra Pages. Fanen tjekker manifestet hvert tredje minut, når det er synligt, og ved tilbagevenden. | Geografi sammenholder kort og liste. Design kontrollerer tilgængelighed. |
| Hver dansk dag | Saml kildefejl pr. årsag. Tjek forfaldne sager mod en godkendt liste over primærkilder med HEAD. | Redaktion kontrollerer indhold og dokumentation. Et svar på et link beviser alene, at det kan nås. Ukendte sager kræver manuel udvidelse af `data/case-links.json`. |
| Hver dansk kalenderuge | Kontrollér kendte formuleringer på syv tilladte vilkårssider. Valider kataloget lokalt ved hver kørsel. | Medier gennemgår ændringer, mangler, hjemmesider og uafklarede vilkår. Ingen automatisk tilføjelse af domæner eller tilladelser. |
| Ved push til main eller manuel start på main | Fuld testpakke og udgivelse. | Drift sammenholder kode, version, aktuelle data og brugerforløb. |

De fleste trin består af almindelige programmer. Den lokale afvigelsesmodel bliver først brugt for et feed efter otte tidligere observationer. Den kører på CPU og kan kun markere et udsving. [Metode, grænseværdier og prøver](pipeline.md). Ingen eksterne modelkald eller vedvarende Codex-processer.

## Reproduktion

Brug Python 3.11+ med tidszoner, Node 24, et rent checkout og den låste pakkeversion.

```sh
npm ci
npm run check:pages
npm run test:api
npm run test:feed
npm run test:news
npm run test:cases
python3 scripts/catalog-check.py
python3 scripts/atlas_test.py
python3 scripts/atlas.py
python3 scripts/check-cases.py
node scripts/build-map.mjs --check
node scripts/test-edition.mjs --snapshot
GITHUB_REPOSITORY=drdur88/SidenSidst npm run build:pages
python3 scripts/check-pages.py
```

Til browserprøven bruges Playwright for Python og Chromium. Sæt evt. `QA_CHROMIUM` til et lokalt program og `QA_AXE` til en lokal axe-core-fil samt `QA_STRICT_AXE=1`. Sagsarkivet hentes fra samme Pages-udgave. Browserprøven stopper eksterne forespørgsler og afviser indsendelser. Kør `python3 scripts/qa-browser.py`. Med `QA_URL=https://drdur88.github.io/SidenSidst/` testes en offentlig udgave. Der må kun læses under testen. Sammenlign 320, 390, 768 og 1440 px, tastatur og berøring, Kastrup/Tårnby, Hvidovre, Aarhus og Bornholm. Tjek også tomme steder, filtrering, gamle sagslinks, rettelser og eksport/import. Undlad at oprette tilmeldinger eller sende feedback.

## Privatliv og sager

Under **Fra medierne** kan læseren vælge **Hent overskrifter** for én udgiver eller **Vis overskrifter automatisk** for hele oversigten. Begge funktioner bruger godkendte adresser. Ved direkte kontakt ser mediet bl.a. IP-adressen og sidens oprindelsesdomæne. Kaldet sender hverken cookies, henvisningsadresse, søgning eller læsevalg. Uden tilvalg er der ingen automatiske kald til medierne.

Kun tilvalget gemmes under `ss-auto-headlines-v1` i browserens lokale lager. Det er adskilt fra profilimport, eksport og delte links. Ved blokeret lager gælder valget i den åbne side. Slå funktionen fra for at afbryde hentning og rydde de automatiske overskrifter fra hukommelsen. Læseren kan også vælge en fil, som kun behandles lokalt.

Kontroller mediets vilkår, HTTPS-adresse, CORS og faktiske URL-match før optagelse i `data/private-reader.json`. Ved tilføjelse af nye udgivere skal nøglen i `web/useHeadlines.ts` versionsskiftes, så læseren aktivt kan vælge den nye liste. Ved indsigelser fjernes posten og der genudgives. Browserprøven bruger simulerede svar uden at kontakte medierne. Se efter, at hele listen indlæses efter ét tilvalg, at en enkelt fejl isoleres, og at genindlæsning husker både tilvalg og fravalg.

Den almindelige Pages-visning henter kun filer fra Pages, også når en læser allerede følger sager. Ved bygning læser `scripts/check-cases.py` det redaktionelle katalog fra repoet og skriver `atlas/cases.json`. Udgivelsestidspunktet ændrer ingen kildedatoer. De daglige linkkontroller anvender et versionsmærke for katalog, påmindelser og kildeliste. Datoen 25. november for Hera stammer fra den tidligere offentlige driftsrapport. Den opretholder alene en påmindelse om kildetjek.

På siden Mine sager kan læseren aktivt vælge en enkelt opdatering fra Siden sidst Beta. Den anmodning sker uden cookies og uden personlige læsevalg. Den lokale udgave kan være ældre end beta-arkivet. Venteliste, afmelding og feedback kræver, at læseren selv indsender formularen. Den oprindelige Site og dens database opdateres ikke af denne udgivelse.

## Ved ny kørsel af et build

Brug **Run workflow** fra den aktuelle main. GitHub bevarer tidligere pakker, hvis man gentager et build i samme kørsel. Hvert build giver derfor sin Pages-pakke et navn med både kørselsnummer og forsøgsnummer. Deploy læser navnet fra buildets output, også hvis kun deploy genstartes. En kørsel fra før ændringen kan have to pakker med samme navn. Start i så fald en ny kørsel på den nyeste main.

## Fejl og gendannelse

1. Sammenlign `release.json` med commit i Actions og `version` i manifestet. Sammenlign `checkedAt` med sidste vellykkede kontrol pr. feed. En grøn kørsel kan have sprunget selve udgivelsen over. Ved forsinkelse tjek Actions-kø, seneste fejl, aktivering af tidsplan på standardgrenen, repoets synlighed og Pages-indstilling. Genaktivér om nødvendigt i Actions, kør **Run workflow** fra main, og kontrollér derefter en særskilt kørsel med hændelsen schedule. GitHub kan deaktivere tidsplanen efter 60 dage uden repoaktivitet. Der laves ingen kunstige commits.
2. Ved kildefejl tjek helbredsrapport og frist for næste forsøg. En kilde isoleres, gamle data udløber, og en godkendt kilde tages automatisk med igen efter succes. Ved ændrede tilladelser skal medieansvarlig straks stoppe det konkrete feed og udgive igen. Tag den berørte udgave ned, hvis indhold med tilbagekaldt tilladelse stadig kan hentes. Gennemgå også artefakter og caches.
3. Ved totalt udfald uden gyldige data stopper build før deploy. Gendan adgangen, genkør main og sammenhold antal unikke id'er og tider i landsindeks og `atlas/0185.json`. Kontrollér tidsstempler i et nyt browserprofilvindue. Ved fejl i koden oprettes en normal revert af den fejlende ændring efter kontrol af nyere bidrag og kildevilkår. Kør alle tests igen. Tidligere data må ikke genudgives efter udløb.
4. Afprøv gendannelse uden produktionsændringer med `scripts/atlas_test.py` og `scripts/qa-browser.py`. Første prøve isolerer bl.a. fejl i ét og alle feeds, manglende læsbar tilstand og ændrede rettigheder. Browserprøven simulerer udfald efter en gyldig udgave, ændret tidspunkt og tilbagevenden. Ingen af disse prøver er en tilbagerulning af produktion.

## Drift inden for gratis rammer

Kun et offentligt repo på GitHubs almindelige Linux-runner. Privat repo springer jobbet over. Bygget har læseadgang, højst 12 minutter og højst 5 minutter til indsamling. Kun det separate deployjob får skriveadgang til Pages og et kortvarigt identitetstoken. Højst 96 planlagte starter pr. døgn, 2.976 på 31 dage, plus manuelle kørsler og push. Planen giver ingen garanti for starttid. Kilder har individuelle intervaller og stigende ventetid. Ingen automatisk opgradering eller tilkøb.

Det kontrollerede websted fylder ca. 2,5 MB. Over 3 MB inklusive estimeret pakkeoverhead standses bygget. Med ét døgns opbevaring er det højst ca. 288 MB nye Pages-artefakter for 96 kørsler før oprydningsforsinkelse. Undgå ekstraordinære gentagne manuelle kørsler. Ved 10.000 kolde besøg med hele 2,5 MB pr. besøg er overslaget 25 GB om måneden før komprimering og genbrug. Åbne faner henter også små statusfiler. Hold øje med forbruget ved vækst. Pages har en blød trafikgrænse på 100 GB om måneden og tilbyder ingen lokal styring af indgående besøg. Ved kapacitetspres reduceres udgivelsesfrekvens og filstørrelser, eller udgivelsen pauses. Der oprettes ingen betalt reserve. Den eksisterende Worker og kontoens øvrige forbrug er ikke del af denne beregning.

Kontrollér ved ændringer [Actions-priser](https://docs.github.com/en/billing/concepts/product-billing/github-actions), [Pages-grænser](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) og [tidsplaner](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).
