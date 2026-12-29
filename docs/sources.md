# Medier, dækning og genbrug

Den 29. december 2026 indeholder [registret](../data/media.json) 481 poster. Heraf er 351 lokale titler eller lokaludgaver, 49 regionale, 33 landsdækkende, 43 specialmedier, fire myndigheder og ét internationalt medie. Flere titler har samme udgiver, redaktion eller hjemmeside.

**Alle 98 kommuner har lokale læsetips i kataloget. Ingen kommune har endnu et godkendt, fungerende feed fra en lokalavis.** Man kan stadig læse de lokale udgivelser hos udgiverne. Kortet viser aktuelt stedfæstede planoplysninger fra en myndighed. Der kan også være lokale emner i nyhedslisten uden et sikkert sted på kortet. En kommune med nul markeringer kan have haft mange andre nyheder.

## Kilder med automatisk hentning

| Kilde og grundlag | Brug i denne udgave |
| --- | --- |
| [BeredskabsInfo](https://www.beredskabsinfo.dk/rss-feeds/) og [ophavsret](https://www.beredskabsinfo.dk/about/ophavsret/) | Tillader visning af RSS på hjemmesider. Vis kilde og evt. byline. Kun den ikke-kommercielle oversigt. |
| [DIGITALT.TV](https://digitalt.tv/rss-feeds/) | Udgiveren beskriver, hvordan egne hjemmesider kan vise de seneste nyheder med RSS. |
| [News Øresund Danmark](https://newsoresund.dk/om-news-oresund/) | Regionalt nyhedsbureau, som tilbyder materiale gratis til danske og svenske medier. Brug her som en dansk, ikke-kommerciel nyhedsoversigt med kildeangivelse. |
| [Plandata.dk](https://www.plandata.dk/webservices/introduktion-til-webservices/wfs) fra Plan- og Landdistriktsstyrelsen | To lag fra WFS med lokalplanforslag og vedtagne lokalplaner. Se [licenser i Miljøportalens datakatalog](https://datakatalog.miljoeportal.dk/api/datasets?filter=contains%28title%2C%27Lokalplan%27%29&include=license) under `urn:dmp:ds:lokalplaner-forslag` og `urn:dmp:ds:lokalplaner-vedtaget`. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.da). Siden sidst udvælger oplysninger, former en kort titel og placerer den med kommunekoden. Forslag og vedtagelse er forskellige trin. |

De tre nyhedsfeeds bruges kun til visning af kilde, overskrift, link, tid og eventuel byline. Ingen import af fotos eller artikeltekst. Vi bruger ingen tekstanalyse på disse tre kilder. Vi har selv sat en grænse på én times cache mellem kontrollerne for RSS og et døgn for plandata. Tiderne er driftsvalg. RSS-udgiverne giver ingen præcis frist for caching eller tilladelse til et selvstændigt nyhedsarkiv. Ved manglende opdatering kan en tidligere statisk udgave blive på serveren, indtil næste udgivelse erstatter den.

## Sådan er kataloget samlet

- Vi tog udgangspunkt i 174 ansøgerposter for 2026 og krydstjekkede med modtagerlisten fra [Ugeavispuljen](https://slks.dk/omraader/medier/tilskud-til-medier/stoette-til-ugeaviser-ugeavispuljen/tilskudsmodtagere-og-ansoegere). Samme ansøgning kan omfatte flere udgaver. Vi har fx samlet KøbenhavnLIVs udgaver og registreret Saxkjøbing Avis sammen med Ugeavisen Guldborgsund som hos [udgiveren](https://ftgruppen.dk/ophavsret/).
- Vi supplerede med [Pressenævnets netmedier](https://www.pressenaevnet.dk/hvem-kan-man-klage-over/), [Danske Lokalaviser](https://www.danske-lokalaviser.dk/aviser), [Mediehusene Midtjylland](https://mhm.dk/advicer-medier/), [Sjællandske Mediers 28 ugeaviser](https://salg.sjmedier.dk/print/ugeaviser) og [SLKS' redaktionelle produktionsstøtte](https://slks.dk/omraader/medier/skrevne-medier-trykteweb/redaktionel-produktionsstoette/tilskudsmodtagere/). Vi medtog også [TV 2-regionerne](https://tv2regionerne.dk/) og DR's ti regionale P4-stationer fra [Det Kgl. Biblioteks kanaloversigt](https://www.kb.dk/find-materiale/samlinger/radio-og-tv-samlingen/radiokanaler).
- [Udfasningen af den fælles sn.dk-forside](https://goroskilde.dk/nyheder/sn-dk-lukker-dagbladet-bliver-nyt-digitalt-samlingspunkt-i-roskilde/) er indarbejdet. De fire regionale titler har hver sin indgang. De 28 trykte ugeaviser peger på udgiverens titelliste. De er ikke 28 selvstændige digitale redaktioner.
- Vi medtog [Vores Vestegn](https://voresvestegn.dk/) og udelod fire [lukkede ugeaviser på Vestegnen](https://danskekommuner.dk/artikler/nyheder/2026/december/02/vestegns-kommuner-vil-holde-liv-i-lokale-nyheder-efter-avislukninger). En ældre registrering hos Pressenævnet er i sig selv utilstrækkelig dokumentation for aktuel udgivelse.
- [Danmarks Dagblad](https://danmarksdagblad.dk/) viser 98 lokale udgaver i samme netværk. Vi registrerer udgaverne under én fælles udgiver. [MinBy](https://minbymedie.dk/alle-medier/) har langt flere domæner end de 30 ansøgertitler og tre supplerende steder, vi har medtaget. [LokalNyt](https://lokal-nyt.dk/100-byer/) er en byportal med e-aviser, lokale nyheder og tilbud. Vi har medtaget de 40 bydomæner, der fremgik af Pressenævnets oversigt ved gennemgangen. En byportal er ingen dokumentation for en selvstændig lokalredaktion.
- Tårnby har bl.a. [2770 Tårnby](https://avisen2770.dk/) og [AmagerNyt](https://amagernyt.dk/). Andre eksempler er [Hvidovre Avis](https://hvidovreavis.dk/), [HvidovreNyt](https://hvidovrenyt.dk/), [Vores Brabrand](https://voresbrabrand.dk/) og [Bornholm.nu](https://bornholm.nu/). Disse indgange optræder i kataloget, selv om automatisk visning af deres historier mangler.

Der findes ingen fuldstændig optælling i dette projekt. Uafhængige netmedier, hyperlokale udgaver og ændringer siden registrene blev opdateret kan mangle. Nogle titler henviser til udgiverens fælles portal. Fanø Ugeblad er kun dokumenteret med et registerlink. Områdekoder er et redaktionelt skøn over kernedækning og kan overlappe. De bestemmer aldrig, hvor en historie placeres. En tom liste kan betyde landsdækning eller uafklaret geografi. Udgiverfeltet kan være den redaktionelle organisation eller navnet fra støtteansøgningen.

## Hvilke kilder venter?

| Situation | Afgørelse |
| --- | --- |
| [JFM](https://www.midtfynsposten.dk/vis/info/ophavsret), [Din Avis](https://dinavis.dk/ophavsret/), [Bornholm.nu](https://bornholm.nu/info/om-os-kontakt), [TjekDet](https://www.tjekdet.dk/artikel/her-er-tjekdets-rss-feeds) | Ingen offentlig RSS-visning på de gældende vilkår uden yderligere adgang. Vi bruger forsidelinks og undlader systematiske links til historier. |
| [NetAvisen](https://navisen.dk/om-netavisen/) | CC BY 4.0 med krav om journalistens byline. Det tilbudte feed svarede med HTTP 403 under hentning. Kontrollér både XML, bylines og kildeangivelse før tilkobling. |
| [Djurslandsportalen](https://djurslandsportalen.dk/) | Tilbyder RSS til brug på andre hjemmesider. Det annoncerede link gav HTTP 404. |
| DR Indland, BBC, Odense Kommune, Københavns Kommune | Den statiske oversigt genbruger ikke automatisk den gamle Workers kildeliste. Offentlig brug i denne kontekst, herunder systematisk udtræk, er uafklaret. Seks BBC-feeds er samlet under én titel. |

## Kontrol og ændringer

Kør `python3 scripts/catalog-check.py` fra projektroden. Kontrollen læser kun de lokale filer. Den afviser dubletter, ugyldige kommunekoder, usikre URL-formater og aktiverede feeds uden den nødvendige adgangspolitik. Tallene for konfigurerede feeds siger intet om seneste hentnings succes. Se `atlas/manifest.json` og `atlas/health.json` for den udgivne versions faktiske status.

`checked` er tidspunktet for gennemgang af katalogposten. `evidence` kan være dokumentation for titlen alene. Manglende `feeds` betyder altid, at kilden kun indgår i kataloget. For hver ny integration skal en anden gennemgå udgiverens vilkår, afklare visning, artikellinks, cache, behandling og kreditering, kontrollere et ægte svar og lægge den godkendte vært og vilkårskontrol i de to separate kontrolfiler. Udfyld først derefter `feeds` med `url`, `terms`, `intervalMinutes` og `rights`. Brug stabile ID'er ved navneskift. Ved ændrede vilkår sættes `rights.display` eller `rights.links` til `false`, eller feedet fjernes. Byg en ny godkendt udgave uden kildens data, og kontrollér den udgivne version. Hvis alle kilder mister deres tilladelse samtidigt, skal den gamle udgave tages ned særskilt, da sikkerhedstjekket ellers vil afvise et tomt resultat. Den ugentlige kontrol ser efter ændringer i udvalgt tekst hos aktiverede kilder. Nye medier og ændringer i kataloget kræver fortsat redaktionel gennemgang.
