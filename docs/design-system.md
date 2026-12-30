# Kort og læseoplevelse på GitHub Pages

[Designvalg og referencer](design-research.md) · [Geografi](map.md) · [Kilderegister](sources.md) · [Drift og test](operations.md)

## Læserens vej

1. Søg efter en by, et postnummer eller en kommune. Brug piletaster og Enter til at vælge. Flere steder med samme navn udløser en liste. Et kommunevalg kan deles som et link.
2. Vælg tidsrum. **Siden sidst** bruger tidspunktet for den foregående udgave på denne enhed. Kalenderen viser udgivelsesdage i dansk tid. Det valgte tidsrum gælder for både kort og liste. Et tryk på en talgruppe zoomer ind.
3. Tryk på **Filtre** for at vælge kildetype, afsender, ord, emne eller kortindhold. Et temalag for eksempelvis boliger bygger på ord i lokalplantitler. Beredskab er en filtrering på afsender. Vi tildeler ikke avisoverskrifter koordinater ud fra gæt.
4. Hold markøren over en stedfæstet historie, eller fokusér overskriften med tastaturet. **Vis på kort** åbner den tilknyttede kommune. En nyhedsartikel åbnes hos udgiveren. Kortet viser kommunen, aldrig en anslået gadeadresse.
5. Følg en kommune eller en historie og find den under **Mit Danmark**. Et nyt kildelink på samme historie markeres, indtil læseren kvitterer. **Gemt** er en separat læseliste. I **Mine sager** bevares den redaktionelle tidslinje, ændringer, kilder, åbne spørgsmål og den enkelte læsers læseposition.

## Visuelt system

| Element | Princip |
| --- | --- |
| Identitet | Et orange S med en prik og et ordmærke i Source Serif. Orange markerer også aktuel sektion og nye oplysninger. |
| Typografi | Lokale Source Serif til overskrifter og Open Sans til kontroltekster. Vægt og størrelse adskiller hovedhistorien, de øvrige historier og kildeoplysninger. |
| Farver | Variabler i `web/atlas.css` styrer papir, tekst, skillelinjer og handlinger. Kortets farveskala ligger i `web/map.css`. Den mørke palette kan følge systemet eller vælges i topbjælken. |
| Kort | SVG med delt grænsegeometri, forskudt Bornholm og dynamiske etiketter. Fordeling viser absolutte antal. Sammenlign altid med mediedækning. |
| Layout | På brede skærme kan skillelinjen trækkes eller flyttes med piletaster. Enter og dobbeltklik nulstiller. På telefoner skifter håndtaget mellem tre højder via strøg. Tryk skifter mellem liste og delt visning. |
| Adgang | Kommuneliste og artikler kan bruges uden kortet. Kortet understøtter piletaster, plus, minus og Home. Escape lukker lagvælger, dialog og fuldskærm. Reduceret bevægelse følger systemet. |
| Fejl og ventetid | Indlæsning, tomt udvalg, forsinket opdatering og manglende lokale kilder har forskellige beskeder. Udløbne feeds tæller ikke som aktive. |

## Drift og privatliv

Browseren husker farvetema, kortbredde, landsudsnit og fulgte historielinks i `ss-theme`, `ss-map-size`, `ss-danmark-view` og `ss-tracked`. De tidligere profilnøgler bevares. Eksport af nyhedsprofilen indeholder de fulgte historier. Præcis position bruges kun ved tryk på placeringsknappen og efter browserens tilladelse. Opslaget mod kommunepolygonerne sker på enheden. Ved kyst og kommunegrænse kan GPS og forenklede linjer give en anden kommune.

Sagsoversigten og dens formateringsregler hentes efter behov. Kortet har ingen ekstern korttjeneste eller betalt nøgle. Kildeopdateringen anvender fortsat det offentlige projekts eksisterende tidsplan. Tidsplanen er ingen leveringsgaranti.

## Reproduktion af test

Kør kontrolrækken i [driftsvejledningen](operations.md). Browserprøven dækker også lagvalg, tidslinje, personlig læseliste, Læsø og mobilpanelets højder. Til supplement tjekkes 320, 375, 390, 430, 768, 844 i landskab, 1024, 1366, 1440 og 1920 px. Sammenlign den offentlige `release.json` med commit på main. Brug ikke farven på et workflow alene som dokumentation for en ny udgave.
