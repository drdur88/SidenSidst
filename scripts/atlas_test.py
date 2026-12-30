"""Offline publication contract and small Danish evaluation set. No test data leaves this file."""
from copy import deepcopy
from datetime import datetime, timedelta, timezone
import json
import unittest
from unittest.mock import patch
from urllib.parse import urlsplit

from atlas import ROOT, assemble, outputs, check_one, load_previous
from atlas_analysis import Places, group, volume_alarm
from atlas_health import health, review, check_terms
from atlas_io import (MAX_BODY, FEED_HOSTS, NoRedirect, RetryLater, iso, parse_rss, parse_plans,
                      retry_seconds, source_link, safe_host, request_url, fetch)

NOW = datetime(2026, 12, 29, 11, 0, tzinfo=timezone.utc)
MUNICIPALITIES = json.loads((ROOT / "public/dk.json").read_text())
PLACES = Places(MUNICIPALITIES)
MEDIA = json.loads((ROOT / "data/media.json").read_text())
OUTLET = next(m for m in MEDIA if m["id"] == "beredskabsinfo")
FEED = OUTLET["feeds"][0]
HOST = urlsplit(FEED["url"]).netloc


def rss(n=1, host=HOST, suffix=""):
    items = "".join(
        f"<item><title>Ny skole ved havnen i Tårnby {i}{suffix}</title>"
        f"<link>https://{host}/skole-{i}/?utm_medium=feed</link>"
        "<pubDate>Tue, 29 Dec 2026 10:00:00 GMT</pubDate></item>" for i in range(n))
    return f"<rss><channel>{items}</channel></rss>".encode()


def valid(url, headers):
    return rss(4, urlsplit(url).netloc), {"ETag": '"source-1"'}


def fail(url, headers):
    raise RetryLater(429, 2400)


class Tests(unittest.TestCase):
    def test_01_places(self):
        self.assertEqual(len(PLACES.ids), 98)
        test = {
            "Ny skole i Aalborg": ["0851"], "Åbning i Hvidovre": ["0167"],
            "Storm ved Kastrup Lufthavn": ["0185"], "Storm i Tårnby": ["0185"],
            "Uheld mellem Aarhus og Odense": ["0461", "0751"],
            "Varm luft på Bornholm": ["0400"], "Nyt i Rønne": ["0400"],
            "Forår i København": ["0101"], "Så er der nyt i 2770 Kastrup": ["0185"],
            "Brand i Nykøbing": [], "Kastrup: Ny skole": [], "I dag er vejen lukket": [],
            "Aarhus Universitet får donation": [], "Solen skinner i Danmark": [],
        }
        for title, expected in test.items():
            self.assertEqual(PLACES.locate(title), expected, title)

    def test_02_rss_atom_and_security(self):
        self.assertEqual(len(parse_rss(rss(25), HOST, NOW)), 25)
        article = parse_rss(rss(), HOST, NOW)[0]
        self.assertEqual(article["url"], f"https://{HOST}/skole-0/")
        atom = (f'<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Politik og byrum</title>'
                f'<link href="https://{HOST}/nyhed/1"/><updated>2026-12-29T10:00Z</updated></entry></feed>')
        self.assertEqual(parse_rss(atom.encode(), HOST, NOW)[0]["title"], "Politik og byrum")
        for broken in (b"<rss></rss>", b"<!DOCTYPE rss>" + rss(), b"a"*(MAX_BODY+1),
                       rss(host="example.org"), rss().replace(b"2026", b"2029"),
                       rss().replace(b"Ny skole", b"&lt;script&gt;")):
            with self.assertRaises(ValueError):
                parse_rss(broken, HOST, NOW)
        for link in ("http://"+HOST, "https://"+HOST+"@invalid.dk/", "https://"+HOST+".other.dk/a",
                     "javascript:alert()", "https://"+HOST+"\\@127.0.0.1/a"):
            with self.assertRaises(ValueError):
                source_link(link, HOST)
        self.assertIsNone(NoRedirect().redirect_request(None, None, None, None, None, None))
        with self.assertRaises(ValueError):
            fetch("https://127.0.0.1/atlas/state.json", previous=True)
        self.assertEqual(retry_seconds("Thu, 31 Dec 2026 10:00:00 GMT", NOW), 47*3600+1)
        self.assertEqual(retry_seconds("2700", NOW), 2700)

    def test_03_federation(self):
        # 48 synthetic titles, 4 articles each, different feeds on one approved host.
        # Last title represents the small municipal outlet.
        data = []
        for i in range(48):
            outlet = deepcopy(OUTLET)
            outlet["id"] = f"title-{i}"
            outlet["feeds"][0]["url"] += str(i)
            data.append(outlet)
        state, m, articles, local = assemble(data, MUNICIPALITIES, {}, NOW, valid)
        self.assertEqual((len(articles), len(m["feeds"]), len(local)), (192, 48, 98))
        self.assertTrue(any(x["links"][0]["sourceId"] == "title-47" for x in articles))
        self.assertFalse(any(x["places"] for x in articles))  # machine:false
        files = outputs(state, m, articles, local, data)
        self.assertEqual(json.loads(files["index.json"]), articles)
        self.assertEqual(len([s for s in files if s[:4].isdigit()]), 98)
        with self.assertRaises(ValueError):
            outputs(state, m, articles, local, ["." * (3 * 1024 * 1024)])
        with self.assertRaises(ValueError):
            assemble(data, MUNICIPALITIES[:-1], {}, NOW, valid)

    def test_04_cache_and_recovery(self):
        sid = OUTLET["id"]
        first, report, items = check_one(sid, FEED, {}, PLACES, NOW, valid)
        self.assertTrue(items)
        self.assertEqual(report["status"], "ok")
        after = NOW + timedelta(minutes=31)
        stale, report, cached = check_one(sid, FEED, first, PLACES, after, fail)
        self.assertEqual(report["status"], "cached")
        self.assertEqual(report["lastSuccessAt"], iso(NOW))
        self.assertEqual(report["nextAt"], iso(after + timedelta(seconds=2400)))
        self.assertEqual(items, cached)
        expired, report, rows = check_one(sid, FEED, stale, PLACES, NOW + timedelta(minutes=61), valid)
        self.assertEqual((report["status"], rows), ("error", []))
        _, report, _ = check_one(sid, FEED, expired, PLACES, NOW + timedelta(minutes=72), valid)
        self.assertEqual(report["status"], "ok")
        recovered, report, rows = check_one(sid, FEED, first, PLACES, after,
                                            lambda u, h: (None, h))
        self.assertEqual(report["lastSuccessAt"], iso(after))
        self.assertEqual(rows[0]["firstSeenAt"], iso(NOW))
        self.assertEqual(rows[0]["publishedAt"], items[0]["publishedAt"])
        bad = deepcopy(first)
        bad["items"][0]["url"] = "https://other.invalid/private/"
        clean, _, _ = check_one(sid, FEED, bad, PLACES, NOW, valid)
        self.assertEqual(len(clean["items"]), 3)
        self.assertEqual(first["validators"], recovered["validators"])

    def test_05_policy_and_outages(self):
        state, _, before, _ = assemble([OUTLET], MUNICIPALITIES, {}, NOW, valid)
        newer = deepcopy(OUTLET)
        newer["feeds"][0]["rights"]["links"] = False
        with self.assertRaisesRegex(RuntimeError, "rights check"):
            assemble([newer], MUNICIPALITIES, state, NOW, valid)
        with self.assertRaises(RuntimeError):
            assemble([OUTLET], MUNICIPALITIES, state, NOW + timedelta(hours=4), fail)
        more = deepcopy(OUTLET)
        more["id"] = "another"
        more["feeds"][0]["url"] += "other"
        partial, m, after, _ = assemble([OUTLET, more], MUNICIPALITIES, state, NOW, fail)
        self.assertEqual(before, after)
        self.assertEqual([x["status"] for x in m["feeds"]], ["ok", "error"])
        self.assertEqual(health(partial, m, NOW)["daily"]["error"], 1)
        with patch("atlas.OUT", ROOT/"scripts/nonexistent"), patch("atlas.fetch", return_value=(b"{}", {})):
            self.assertEqual(load_previous(NOW), {})
        a, b, same, _ = assemble([OUTLET], MUNICIPALITIES, {}, NOW, valid)
        self.assertEqual(same, before)

    def test_06_wfs(self):
        base = "https://geoserver.plandata.dk/geoserver/wfs?typeNames=pdk:theme_pdk_lokalplan_forslag"
        self.assertIn("datoslut", request_url(base, NOW))
        data = {"type":"FeatureCollection","features":[{"properties":{
            "status":"F","datostart":20261223,"datoslut":20270110,"planid":9,
            "plannavn":"Boliger ved testvej","doklink":"https://dokument.plandata.dk/20_9_123.pdf",
            "komnr":185}}]}
        rows = parse_plans(json.dumps(data), base, NOW)
        self.assertEqual(rows[0]["places"], ["0185"])
        self.assertEqual(rows[0]["until"], "2027-01-10")
        self.assertEqual(rows[0]["publishedAt"], "2026-12-22T23:00:00Z")
        data["numberMatched"] = 2
        with self.assertRaises(ValueError):
            parse_plans(json.dumps(data), base, NOW)

    def test_07_cluster(self):
        title = "Ny bro over kanalen i Hvidovre åbner for trafik"
        first = dict(title=title, url="https://example.dk/1", sourceId="1", places=["0167"],
                     publishedAt=iso(NOW), firstSeenAt=iso(NOW), machine=True)
        second = dict(first, sourceId="2", url="https://second.dk/1",firstSeenAt=iso(NOW+timedelta(hours=1)))
        third = dict(second, sourceId="3", url="https://third.dk/1",title=title + " nu")
        combined = group([first, second, first, third])
        self.assertEqual(len(combined), 1)
        self.assertEqual(len(combined[0]["links"]), 3)
        self.assertEqual(combined[0]["id"], group([first])[0]["id"])
        for change in ({"places": ["0185"]}, {"machine":False}, {"title":title+" i morgen aften"},
                       {"publishedAt": iso(NOW+timedelta(hours=8))},
                       {"title": title.replace("åbner","åbner ikke")}, {"title":title+" 27"}):
            self.assertEqual(len(group([first, dict(second, **change)])), 2, change)

    def test_08_volume_model_and_weekly(self):
        examples = [([10]*8, 10, False), ([10]*8, 1, True), ([10]*8, 45, True),
                    ([10]*8, 9, False), ([5,7,5,7,5,7,5,7], 6, False), ([80]*8, 18, True),
                    ([130]*8, 131, False), ([10]*8, 2, True), ([1]*8, 1, False)]
        self.assertEqual(sum(volume_alarm(xs, n) != label for xs, n, label in examples), 0)
        self.assertEqual(sum((n == 0) != label for _, n, label in examples), 4)
        self.assertFalse(volume_alarm([10]*7, 1))
        week = review([OUTLET], {}, NOW, lambda _: "ok")
        same = review([OUTLET], {"weekly":week}, NOW, lambda _: self.fail("duplicate check"))
        self.assertEqual(week, same)
        changed = review([OUTLET], {"weekly":week}, NOW+timedelta(days=7), lambda _: "review")
        with self.assertRaises(RuntimeError):
            assemble([OUTLET], MUNICIPALITIES, {}, NOW, valid, changed)
        self.assertEqual(check_terms("https://invalid.invalid/"), "review")
        for media in MEDIA:
            for feed in media.get("feeds", []):
                safe_host(feed["url"], FEED_HOSTS)


    def test_09_retry_only_unavailable_terms(self):
        def limited(url):
            if url == FEED["terms"]:
                raise RetryLater(429, 7200)
            return "ok"

        week = review(MEDIA, {}, NOW, limited)
        def early(url):
            self.fail("checked too early or checked the wrong site")
        self.assertEqual(week, review(MEDIA, {"weekly":week}, NOW+timedelta(hours=1), early))
        called = []
        def available(url):
            called.append(url)
            return "ok"
        fresh = review(MEDIA, {"weekly":week}, NOW+timedelta(hours=2), available)
        self.assertEqual(called, [FEED["terms"]])
        self.assertTrue(all(r["status"] == "ok" for r in fresh["reviews"]))
        self.assertEqual(fresh, review(MEDIA, {"weekly":fresh}, NOW+timedelta(hours=3), early))
        legacy = dict(week=week["week"], checkedAt=iso(NOW),
                      reviews=[dict(sourceId=OUTLET["id"], url=FEED["terms"], status="unreachable")])
        restored = review([OUTLET], {"weekly":legacy}, NOW+timedelta(minutes=6), available)
        self.assertEqual(restored["reviews"][0]["status"], "ok")


    def test_10_no_automatic_clearance_or_early_retry_on_week_change(self):
        def forbidden(url):
            self.fail("attempted to bypass a hold")
        def limited(url):
            raise RetryLater(429, 10 * 86400)

        for check, expected in ((limited, "unreachable"), (lambda url: "review", "review")):
            before = review([OUTLET], {}, NOW, check)
            after = review([OUTLET], {"weekly": before}, NOW + timedelta(days=9), forbidden)
            self.assertEqual(after["reviews"][0]["status"], expected)
            if expected == "review":
                with self.assertRaises(RuntimeError):
                    assemble([OUTLET], MUNICIPALITIES, {}, NOW, valid, after)


    def test_11_wfs_backoff_and_recovery(self):
        source = next(m for m in MEDIA if m["id"] == "plandata")
        feed = next(f for f in source["feeds"] if f["url"].endswith("_forslag"))

        def good(url, headers):
            props = dict(status="F", datostart=20261223, datoslut=20270110, planid=9,
                         plannavn="Testplan", doklink="https://dokument.plandata.dk/20_9_123.pdf", komnr=185)
            return json.dumps(dict(type="FeatureCollection", features=[dict(properties=props)])), {}

        def timeout(url, headers):
            raise TimeoutError()

        def early(url, headers):
            self.fail("WFS requested before nextAt")

        def check(state, minutes, fetcher):
            return check_one("plandata", feed, state, PLACES, NOW + timedelta(minutes=minutes), fetcher)

        first, report, rows = check({}, 0, good)
        self.assertEqual(report["nextAt"], iso(NOW + timedelta(minutes=180)))
        failed, report, cached = check(first, 180, timeout)
        self.assertEqual((report["status"], cached), ("cached", rows))
        self.assertEqual(report["nextAt"], iso(NOW + timedelta(minutes=195)))
        # The previous release would have waited 180 minutes even for a timeout.
        legacy = dict(failed, nextAt=iso(NOW + timedelta(minutes=360)))
        check(legacy, 194, early)
        second, report, _ = check(legacy, 195, timeout)
        self.assertEqual(report["nextAt"], iso(NOW + timedelta(minutes=225)))
        third, report, _ = check(second, 225, timeout)
        self.assertEqual(report["nextAt"], iso(NOW + timedelta(minutes=285)))
        _, report, fresh = check(third, 285, good)
        self.assertEqual((report["status"], report["failures"]), ("ok", 0))
        self.assertEqual(report["nextAt"], iso(NOW + timedelta(minutes=465)))
        self.assertEqual(fresh[0]["firstSeenAt"], rows[0]["firstSeenAt"])
        limited, report, _ = check(first, 180, fail)
        self.assertEqual(report["nextAt"], iso(NOW + timedelta(minutes=220)))
        check(limited, 219, early)
        self.assertEqual(check(limited, 220, good)[1]["status"], "ok")
        _, rss_report, _ = check_one(OUTLET["id"], FEED, {}, PLACES, NOW, timeout)
        self.assertEqual(rss_report["nextAt"], iso(NOW + timedelta(minutes=FEED["intervalMinutes"])))


if __name__ == "__main__":
    unittest.main(verbosity=2)
