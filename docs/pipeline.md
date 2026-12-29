# Datadrift på GitHub Pages

Kortet og oversigten over nyheder bruger offentlige, statiske filer fra samme udgivelse. Hverken en besøgendes browser eller en ekstern sprogmodel kontakter medierne. En læsers valg og læsepositioner indgår ikke i datajobbet. Det redaktionelle sagsarkiv på den eksisterende Worker er fortsat et særskilt produkt. Ingen indsamling her kan skrive til arkivet.

## Kør og kontrollér

Fra repoets rod på Linux med Python 3.11 eller nyere og systemets tidszoner. Der er ingen ekstra Python-pakker eller API-nøgler.

```sh
python3 scripts/atlas_test.py
python3 scripts/atlas.py
GITHUB_REPOSITORY=drdur88/SidenSidst npm run build:pages
```

Brug den eksisterende Node-installation og `npm ci` før første build. Testpakken kræver ingen eksterne kald. Testsvar med timeout, tomt feed og forkerte links er tilsigtede. Kun den anden kommando henter data. Brug et rent arbejdstræ til en prøve uden lokal cache. Efter udgivelse hentes seneste offentlige tilstand automatisk fra Pages.

## Fire afgrænsede trin

1. **Rettigheder.** Kilderegisteret i `data/media.json` er redigeret i repoet. En identificeret titel med et forsidelink tæller ikke som et aktivt feed. En udgiver kan have flere feeds. Kun manuel, dokumenteret tildeling af visnings- og linkrettigheder, en tidsgrænse, en beslutning om maskinbehandling og en godkendt vært kan starte en integration. Ændringer i feedkonfiguration kasserer tidligere metadata for det feed. Udelad et medie fra indsamling ved at fjerne dets feeds. Ved tab af visningsret ændres `rights.display` til `false` og siden genudgives. Kontrollér både den nye status og fravær af mediets historier i datafilerne.
2. **Indsamling.** `scripts/atlas.py` planlægger næste handling pr. feed ud fra tidligere succeser, fejl og den aktuelle konfiguration. `atlas_io.py` læser med højst fire værter samtidigt, én forespørgsel ad gangen pr. vært. Det accepterer kun HTTPS til godkendte værter, ingen omdirigeringer, højst 2 MiB pr. kilde, 12 sekunders netværkstimeout og 20 sekunders budget for indlæsning. XML er UTF-8 uden DTD og entitetsdeklarationer. Kildetekster er data. Links i et svar hentes aldrig af indsamleren. Returnerede rubrikker og kildeangivelser bruges som tekst. Originalartikler, billeder og PDF-indhold kopieres ikke.
3. **Vurdering.** Åbne plandata har eksplicit kommune. De tre RSS-titler ved første udgivelse har tilladelse til visning med kildeangivelse. De analyseres ikke for steder eller tematiske grupper. Hvor en kilde tillader mere, aktiverer `rights.machine` en simpel stedordbog og forsigtig gruppering. Uklare navne og mediernes redaktionsadresser må ikke udløse en markør. En høj sproglig lighed kræver desuden samme sted, centrale egennavne og tal samt højst seks timer imellem forskellige mediers historier. En offentlig plan grupperes med sit stabile plannummer og status. Et forslag er ikke en vedtagelse.
4. **Levering.** Hele udgaven valideres før den kopieres til `public/atlas/`. En tom oversigt, manglende kommuner, ukendte kommunekoder, dublerede ID'er eller mere end 3 MiB i de samlede JSON-filer stopper bygningen. Ingen ny udgave på Pages ved den type fejl. Små kommuner fjernes ikke for at presse datasættet under loftet. Opdel i mindre offentlige indeks og revurder trafik, før kapaciteten eventuelt ændres.

## Opdatering, fejl og gendannelse

En planlagt kontrol er en mulighed for en opdatering. Jobbet kan forsinkes. Et RSS-feed tjekkes som udgangspunkt efter 30 minutter og et planlag efter 180. ETag eller Last-Modified bruges, hvor udgiveren tilbyder det. HTTP 304 bekræfter et eksisterende resultat uden at flytte artiklens publiceringstidspunkt. Ved fejl genbruges sidste gyldige metadata højst en time for de oprindelige RSS-kilder, højst 24 timer for plandata. Det er lokale driftslofter for midlertidig visning. De giver ingen arkivrettighed. Klienten kontrollerer også udløbet. En tidsplan, der går i stå, kan efterlade gamle filer på serveren. Hvis en rettighedsblokering gør den samlede udgave tom, stopper jobbet med en kritisk fejl. Operatøren skal straks kontrollere den senest udgivne version og tage den ned, hvis den indeholder materiale, der ikke længere må vises. Ved vedvarende driftsstop eller krav om fjernelse skal der genudgives straks eller slukkes for den berørte udgivelse.

Efter fejl fordobles ventetiden op til ét døgn. Et længere Retry-After respekteres. Et fungerende svar nulstiller fejltælleren. En enkelt defekt kilde forhindrer ikke andre i at blive opdateret. Efter automatisk gendannelse skal operatøren sammenligne `lastSuccessAt`, `expiresAt`, antal, stikprøvelinks og seneste status. Både en åben browser og en gammel CDN-udgave kan have en tidligere version i kort tid.

- [Status og kontroller](https://drdur88.github.io/SidenSidst/atlas/health.json) indeholder et dagligt resumé, genberegnet ved hver udgivelse. Fejl samles efter årsag og medie. Hver kalenderuge i dansk tid tjekker systemet, om centrale formuleringer stadig findes på godkendte, offentlige vilkårssider. Det er en ændringsindikator. En ny tilladelse kan ikke opstå på denne måde. Manglende indikator blokerer kilden. Utilgængelig side markeres til særskilt kontrol. En fagansvarlig skal gennemgå disse punkter og selve kataloget, inklusive ikke-tilsluttede titler.
- [Manifestet](https://drdur88.github.io/SidenSidst/atlas/manifest.json) rummer tilstand, kontroltid, sidste succes, svartid, evt. frist for næste forsøg, antal rå poster pr. feed og antal unikke viste historier pr. kommune før tidsfiltre. `version` ændres ved nyt indhold, katalog eller ændret kildestatus. Kun ændret kontroltid udløser ikke en besked om nye historier.
- `index.json` rummer landsindekset. `0185.json` er fx Tårnby. Der er én fil pr. kommune og en separat `media.json` med godkendt offentlig kataloginformation. En historie i to kommuner tæller én gang i landsindekset.
- `state.json` gemmer tidligere validerede offentlige poster og HTTP-validatorer pr. kilde. Ingen cookies, private nøgler, private oplysninger om læsere eller redaktionelle tokens. På en ny runner hentes denne fil fra den faste Pages-adresse. En utilgængelig eller inkompatibel fil medfører en ny indsamling. Ved tab af historik kan allerede kendte artikler få ny første observation. Den publicerede dato bevares. Nye data overskriver aldrig gammel kildekode på main.
- Ved fejl i en kodeudgivelse skal seneste gode commit genudgives via en almindelig tilbageførsel med revurderede kildevilkår og den samme testpakke. Kontrollér HTTP-svar på manifest, landsindeks og en kommunefil, og sammenlign tidsstempler og antal. Ved standset tidsplan genaktiveres den i Actions på standardgrenen, hvorefter en manuel kørsel efterfølges af observation af en faktisk planlagt kørsel.

## Afgrænsning af de stedfæstede oplysninger

[Plan- og Landdistriktsstyrelsen, Plandata.dk](https://www.plandata.dk/webservices/introduktion-til-webservices/wfs) leverer [forslag](https://arealdata.miljoeportal.dk/datasets/urn%3Admp%3Ads%3Alokalplaner-forslag) og [vedtagne lokalplaner](https://arealdata.miljoeportal.dk/datasets/urn%3Admp%3Ads%3Alokalplaner-vedtaget). [Danmarks Miljøportals datakatalog](https://datakatalog.miljoeportal.dk/api/datasets?filter=contains%28title%2C%27Lokalplan%27%29&include=license) angiver [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.da) for begge datasæt. Visningen udvælger felter, standardiserer kommunekoder og datoer og føjer planstatus til navnet. PDF-linket peger på udgiverens original. Materialet behandles som myndighedsdata, ikke uafhængig lokaljournalistik.

For forslag bruges datoen for høringens start og om muligt dens slutdato. Vedtagne planer bruger offentliggørelsesdato. Datoer uden klokkeslæt gengives som datoer. Hentningen omfatter seneste 30 dage samt tidligere åbnede, endnu ikke afsluttede høringer. Tidsfiltre kan indsnævre visningen yderligere. En kommune med en lokalplan er ikke automatisk dækket af en aktiv lokalavis. Et sted i en rubrik uden sikker placering giver ingen markør.

## Model og enkle reserver

Den eneste model i rutinedriften er en lokal, éndimensionel kNN-afvigelsesdetektor på **antal poster**, udført på CPU med standardbiblioteket. Kode og parametre til selve detektoren er frigivet under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Den lærer af de seneste højst 30 godkendte tællinger for samme feed. Før otte observationer findes, bruges kun format-, størrelses- og tomhedskontroller. Derefter sammenlignes afstanden til tredje nabo på logaritmisk skala med feedets egne afstande målt uden den enkelte observation. Usædvanlige ændringer giver en advarsel. De kan ikke alene ændre udgivelsesrettigheder, kassere en historie eller skrive i sagsarkivet.

I `scripts/atlas_test.py` giver metoden 0 fejl mod 4 for reglen om kun at reagere på en tom liste i 9 konstruerede eksempler. Stedreglerne klarer 14 af 14 korte danske prøver. Grupperingstesten samler tre ens nyheder og holder fem modprøver adskilt. Dette er udviklingstests uden uafhængig stikprøve fra produktion. Modelstatus angiver antallet af etablerede tællingsserier. Ingen løbende eksterne modelkald, og ingen Codex-session startes af Python-jobbet.
