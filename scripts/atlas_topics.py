"""Fixed subject labels for registered publisher links. No title reconstruction."""
import re
from unicodedata import normalize
from urllib.parse import unquote, urlsplit

# Specific themes precede general ones. Exclude generic words like 'kamp', 'hus',
# 'pris', 'penge', 'kommune', numbers, and personal or geographical names.
# Each entry is one whole token, never a prefix or substring.
_TOPICS = (
    ("Boligskat", "boligskat boligskatten boligskatter ejendomsskat grundskyld grundskylden ejendomsvaerdiskat"),
    ("Vand og afløb", "spildevand spildevandet renseanlaeg kloak kloakken kloakker kloakkerne vandpris vandprisen vandpriser vandregning vandregningen vandforsyning drikkevand vandvaerk"),
    ("Affald og genbrug", "affald affaldsgebyr affaldsregningen affaldet affaldssortering genbrug genbrugsplads genbrugsstation genbrugsgebyret renovation renovationsgebyr storskrald"),
    ("Varme og energi", "fjernvarme fjernvarmen fjernvarmeroer fjernvarmepriser varmepriser varmepumpe varmepumper varmeregning elpris elpriser elprisen elregning solceller solcellepark solcelleparker vindmoellepark bioenergi"),
    ("Dagtilbud", "vuggestue vuggestuen vuggestuer dagpleje dagplejen dagtilbud daginstitution daginstitutioner boernehave boernehaven boernehaver boernehus boernehuset"),
    ("Pension", "pension pensionen pensioner pensionsalder pensionsalderen pensionskasse pensionskasser pensionsselskab pensionsselskabs pensionsbranchen folkepension foertidspension fortidspension seniorpension"),
    ("Fodbold", "fodbold fodbolden fodboldklub fodboldspillere fodboldspiller kvindefodbold superligaen"),
    ("Håndbold", "haandbold haandbolden haandboldklub haandboldspiller damehaandbold herrehaandbold"),
    ("Ishockey", "ishockey ishockeyklub ishockeyligaen"),
    ("Idræt og motion", "idraet idraetsforening motionsloeb loebsserie tennis padel golfklub krolf basketball basketspillere basketbanen cykelsport mountainbikes svoemmeklub svommeklub kajakklub sejlklub vinterbadning"),
    ("Musik og koncerter", "koncert koncerter koncerten nytaarskoncert julekoncert brassband jazz faellessang korproeve symfoniorkester musikhuset harmoniorkester"),
    ("Film og teater", "film filmene spillefilm yndlingsfilm streaming biografer folketeatrets biograf biografen biograflaerredet kortfilm boernebiffen bornebiffen gallapremiere filminstruktoer teater teatret teaterfestival amatoerteater amatorteater teaterforestilling"),
    ("Bøger og biblioteker", "bibliotek biblioteket biblioteker bibliotekerne hovedbibliotek hovedbiblioteket stadsbiblioteket bornebibliotek boernebibliotek folkebibliotek laeseklub torsdagslaeseklub hoejtlaesning hojtlaesning bogklub romaner forlag biblioteks"),
    ("Kunst og kultur", "kunsthal kunstmuseum udstilling udstillingen lokalarkiv museum museet kulturhuset museumsinspektoer soefartsmuseum kulturhus festival festivalen kunstvaerk vaegkunst gavlmaleri keramikvaerksted"),
    ("Foreninger og frivillighed", "foreningsliv foreninger borgerforening frivilligpris frivillige frivillighed spejdere spejderne generalforsamling"),
    ("Skole og uddannelse", "skole skolen skoler skolerne skoleklasse folkeskole folkeskolen laererne laereruddannelsen elev elever eleverne gymnasium gymnasiet gymnasieelever htx hhx uddannelse uddannelser erhvervsuddannelse"),
    ("Børn og familie", "barsel legestue babycafe barselscafe babytegn babyer babyens julehjaelp boernefamilier"),
    ("Sundhed og pleje", "sundhed sundhedshus sundhedstilbud sundhedsopgaver sygehus sygehuset hospital hospitalet laeger laegehus intensivpladser sygepleje sygeplejersker tandklinik sundhedsvaner plejehjem plejecentre hjemmepleje hjemmeplejedistrikter plejeboliger aeldreboliger akutteam demens demenslinje smertelindring rygestop rygestopkursus sundhedsplejerske"),
    ("Bolig og byggeri", "bolig boliger boligerne boligpriser boligmarked boligmarkedet boligsalg flexbolig raekkehuse sommerhus sommerhuse ejerlejlighed lejeboliger hoejhuse byggeri byggeriet byggegrunde byggetilladelse rejsegilde lokalplan lokalplaner"),
    ("Kollektiv trafik", "busruter busrute busser busserne lokaltog togdrift togtrafik togtrafikken metro metrolinje metroforlaengelse metrostation koereplan koereplanerne movia"),
    ("Trafik og transport", "lufthavn lufthavnen flyruter faerger faergerute faergefart trafik trafikken bilister lastbiler bycykler vejarbejde ensrettes vejspaerring omkoersel fartkontrol trafikulykke faerdselsuheld"),
    ("Elbiler og opladning", "elbil elbiler elbilens elbilejere ladestander ladestandere ladestation lynladestation"),
    ("Natur og miljø", "natur naturen naturprojekter biodiversitet naturpleje fuglekiggeri miljoegodkendelse miljogodkendelse vandloeb vandlob skovrydning klimaforandringer klimatilpasning"),
    ("Landbrug og fiskeri", "landbrug landbruget husdyrbrug landmaend fiskeri skovbrug"),
    ("Forskning og teknologi", "forskning forskningen forskere forskers robotter software fibernet fibernettet bredbaand bredbaandspuljen"),
    ("Erhverv og job", "virksomheder virksomhederne erhverv erhvervsliv erhvervsvirksomheder arbejdspladser arbejdsmarkedet beskaeftigelse jobvaekst gazellepris gazelleprisen loenmodtagere lonmodtagere"),
    ("Skat og fradrag", "skattefradrag fradraget skattesager udbytteskat indkomstskat fradrag skattebetaling skattefri skattepligt aarsopgoerelse forskudsopgoerelse"),
    ("Kommunalpolitik", "byraad byraadet kommunalbestyrelse kommunalbestyrelsen kommunalvalg kommunalvalget borgmesteren kommunalpolitik"),
    ("Politi og retsvæsen", "politi politiet politiets anholdt anholdelse sigtet tiltalt retsmoede retssag domstolene laegdommer varetaegtsfaengslet kontaktbedrageri cannabissagen"),
    ("Rejser og turisme", "turisme turismen turister turismeaktoerer vandreturisme autocamper autocamperen"),
    ("Kirke og tro", "folkekirken gudstjeneste julegudstjeneste kirkeraad kirkehoejskole sognekirke"),
    ("Arbejdsliv", "fagbevaegelsen fagbevaegelsens fagforening fagforeninger overenskomst overenskomster arbejdsforhold"),
    ("Forsvar og sikkerhed", "forsvaret vaernepligt vaernepligten militaer militaeret nato soldater flyvestation"),
    ("Forbrug og handel", "butikkerne butikkernes butiksliv webshoppen netbutik netbutikker onlinehandel dagligvarer dagligvarepriser"),
    ("Vejr", "vejr vejret vejrudsigten vejrudsigt meteorologer dmi skybrud snevejr"),
    ("Digital sikkerhed", "cyberangreb itangreb computervirus datalaek phishing hackerangreb hackere hackerne identitetstyveri"),
    ("Jul og nytår", "julen julemanden julemarked julemarkedet julebal julekonkurrence julevindue nytaarsparade nytaarsmarch nytaarsaften"),
    ("Året i tilbageblik", "aarsquiz aarskavalkade aarsrevy tilbageblik"),
)
_WORDS = tuple((name, frozenset(words.split())) for name, words in _TOPICS)
_DANISH = str.maketrans({"æ": "ae", "ø": "oe", "å": "aa"})


def category(url: str) -> str | None:
    """Choose one broad topic using only whole words in the public article path."""
    if not isinstance(url, str) or not url.startswith(("/", "https://")) or len(url) > 2500:
        return None
    try:
        path = unquote(urlsplit(url).path, errors="strict")
    except (ValueError, UnicodeError):
        return None
    terms = re.findall(r"[^\W_]+", normalize("NFC", path).casefold().translate(_DANISH))
    words = set(terms)
    phrases = " " + " ".join(terms) + " "
    if " mest laeste " in phrases and words.intersection({"artikler", "historier"}):
        return "Læserfavoritter"
    if " aaret der gik " in phrases or ("quiz" in words and any(re.fullmatch(r"20[0-9]{2}", w) for w in words)):
        return "Året i tilbageblik"
    if {"tog", "koereplan"} <= words or {"batteri", "tog"} <= words:
        return "Kollektiv trafik"
    if {"forsyning", "el"} <= words:
        return "Varme og energi"
    if " kunstig intelligens " in phrases:
        return "Forskning og teknologi"
    for label, keys in _WORDS:
        if not words.isdisjoint(keys):
            return label
    return None
