# Tre bud på den geografiske forside

## Hvad vil læseren vide?

En læser, der søger på Kastrup, skal kunne genkende Tårnby, se om der er nyt og vælge at følge kommunen. En læser, der kommer tilbage, skal kunne se, hvad der er ændret, og vende tilbage til landsoversigten uden at miste sin plads. Begge skal kunne se forskel på et link til en lokalavis og en historie, som Siden sidst faktisk har hentet.

## Hvad vi lærte af andre produkter

Sammenligningen bygger på udgivernes produktbeskrivelser, hjælpetekster og en teknisk gennemgang fra en kortleverandør. Det er en faglig vurdering. Der er hverken gennemført interviews eller målt læsetid hos de ti medier.

| Reference | Observation | Valg for Siden sidst |
| --- | --- | --- |
| [DR Nyheder](https://apps.apple.com/dk/app/dr-nyheder/id398346158) | En fælles forside og mulighed for at læse trafikmeldinger for et bestemt område. | Lad hele landet være et synligt alternativ, når læseren vælger en kommune. |
| [TV 2 Nyheder](https://play.google.com/store/apps/details?hl=da&id=dk.tv2.nyhedscenter) | Læseren kan tilpasse de seneste nyheder ved at vælge sektioner. | Vis det aktive filter, så læseren kan se, hvorfor oversigten er kortere. |
| [Zetland](https://play.google.com/store/apps/details?hl=da&id=com.zetland) | Læseren kan gemme en historie og vende tilbage til den. | Giv plads til længere sagsforløb og en enkel vej til gemte historier. |
| [Reuters](https://apps.apple.com/us/app/reuters-breaking-world-news/id602660809?platform=ipad) | Dagens nyhedsudvalg og emner, man følger, har hver deres plads. | Skeln mellem overblikket over landet og de områder, man selv følger. |
| [Ground News](https://help.ground.news/en/articles/485057) | Kilder til en historie samles i én visning. | Vis udgiveren i listen og originale kildelinks i detaljevisningen. Gør kun opmærksom på flere kilder, hvor de faktisk findes. |
| [Apple News](https://support.apple.com/guide/iphone/see-news-stories-chosen-just-for-you-iph5b557ed3d/27/ios/27) | En personlig oversigt får indhold fra emner og kanaler, man vælger at følge. | Gør det muligt at følge en kommune netop dér, hvor den allerede er valgt. |
| [Google Maps](https://support.google.com/maps/answer/9948049?hl=en) | Valg af et gemt sted viser både placering og detaljer. | Hold kort og nyhedsliste synkroniseret. Lad en almindelig liste fungere uden kortbevægelser. |
| [New York Times Graphics, beskrevet af Mapbox](https://www.mapbox.com/blog/new-york-times-live-mapping-virginia-election) | Ét valgkort viser både den aktuelle stemmefordeling og ændringer fra tidligere valg. | Giv hvert lag sin egen enhed og forklaring. Antal registrerede poster og antal lokale medier er to forskellige mål. |
| [The Economist Espresso](https://subscribenow.economist.com/espresso) | En begrænset daglig udgave kan læses færdig. | Vis et tydeligt slutpunkt efter gennemgang af nye poster. Ved kildefejl skal usikkerheden fortsat fremgå. |
| [Financial Times, Visual Vocabulary](https://github.com/Financial-Times/chart-doctor/blob/main/visual-vocabulary/README.md) | Valget af diagram begynder med den relation, man vil vise. | Vis antal med tal på kortet. En farveflade skal have en tydelig skala. Ingen optælling fortæller i sig selv, hvor meget der sker i en kommune. |

## Valg af koncept

| Koncept | Overblik og navigation | Æstetik og læsning | Troværdighed | Mobil |
| --- | --- | --- | --- | --- |
| **A · Kortredaktionen** | Kort til venstre, historier til højre. Samme valg styrer begge. | Lyse havflader, mørk sats og fine skillelinjer. | Tæt forbindelse mellem tal, kilde og sted. Forklar også, hvilke poster der mangler en placering. | Kort og panel kan dele pladsen. Kræver en synlig knap som alternativ til træk. |
| **B · Morgenudgaven** | Læseren begynder med et kort udvalg af sager. Et lille kort giver adgang til geografien. | Stor skrift, papirfarver og få elementer. | God plads til kilde og baggrund. En fremhævet historie kan fejlagtigt ligne en redaktionel prioritering. | Nem at læse ved almindeligt rul. Små øer er svære at vælge i det lille oversigtskort. |
| **C · Kortbordet** | Stort kort med få fritstående kontroller. Listen hentes frem ved behov. | Fokus på geografien med dybblå havflader og lyse markeringer. | Stærk geografisk sammenhæng. Landsnyheder uden sted risikerer at forsvinde. | God plads til at panorere. Kontroller og paneler kan skygge for kortet. |

**Vi valgte A.** Kastrup-søgningen skal føre direkte til Tårnby og lokale kilder. Det er lettere at kontrollere med både kortet og listen synlige. Fra B henter vi et afsluttet overblik med rolige overskrifter. Fra C henter vi muligheden for at fordybe sig i et større kort.

### Grænser for visningen

Kortet skal vise, hvor oplysningerne er registreret. Et punkt for en kommune siger intet om en adresse. Hvis en kilde ikke leverer historier til kortet, må dens forside stadig gerne optræde som et tydeligt mærket læsetip. [Kilderegisteret](sources.md) og [kortets datagrundlag](map.md) forklarer forskellen. Ved gennemgang af nye udgaver skal man derfor også prøve en kommune med tom liste og se, om læseren kan finde de lokale kilder og nulstille sine filtre.
