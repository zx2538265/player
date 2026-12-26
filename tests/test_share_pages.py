import importlib.util
import json
from html.parser import HTMLParser
from pathlib import Path
import shutil
import uuid
import unittest
import xml.etree.ElementTree as ET
from unittest.mock import patch


spec = importlib.util.spec_from_file_location("prepare", Path(__file__).resolve().parents[1] / "scripts/prepare_pages.py")
prepare = importlib.util.module_from_spec(spec)
spec.loader.exec_module(prepare)


class Metadata(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.meta = {}
        self.scripts = 0
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "meta":
            self.meta[attrs.get("property", attrs.get("name"))] = attrs.get("content")
        if tag == "script":
            self.scripts += 1


class SharePagesTests(unittest.TestCase):
    def setUp(self):
        preview = Path(__file__).resolve().parents[1] / ".notion-preview"
        self.site = (preview / ("share-test-" + uuid.uuid4().hex)).resolve()
        self.assertEqual(self.site.parent, preview.resolve())
        self.site.mkdir(parents=True)
        self.addCleanup(shutil.rmtree, self.site)
        (self.site / "srt").mkdir()
        (self.site / "data").mkdir()
        self.vid = "x8EU50FVB1k"
        (self.site / "srt" / f"{self.vid}.srt").write_text("subtitle")
        self.work = {"title": '中文 "標題" & <script>alert(1)</script> VIDEO_ID',
                     "url": f"https://allenka.com/?v={self.vid}", "artist": "RESCENE", "type": "綜藝",
                     "image": f"https://i.ytimg.com/vi/{self.vid}/hqdefault.jpg"}
        self.work.update(shareImage="data/covers/" + "a" * 64 + ".jpg", shareImageWidth=1280, shareImageHeight=720)
        (self.site / "data/covers").mkdir()
        (self.site / self.work["shareImage"]).write_bytes(b"fixture")

    def build(self, works=None):
        prepare.build_share_pages({"works": works if works is not None else [self.work]}, self.site)

    def test_metadata_without_javascript_and_safe_title(self):
        self.build()
        html = (self.site / "share" / self.vid / "index.html").read_text(encoding="utf-8")
        parsed = Metadata(html)
        self.assertEqual(parsed.meta["og:title"], self.work["title"])
        self.assertEqual(parsed.meta["og:image"], prepare.SITE + self.work["shareImage"])
        self.assertEqual(parsed.meta["og:image:width"], "1280")
        self.assertEqual(parsed.meta["og:image:height"], "720")
        self.assertNotIn("ytimg.com", html)
        self.assertEqual(parsed.meta["og:url"], f"https://allenka.com/share/{self.vid}/")
        self.assertEqual(parsed.meta["twitter:card"], "summary_large_image")
        self.assertIn("RESCENE · 綜藝", parsed.meta["og:description"])
        self.assertEqual(parsed.scripts, 1)
        self.assertIn('new URLSearchParams(window.location.search).get("t")', html)
        self.assertIn(f'window.location.replace("../../?v={self.vid}" + timeQuery)', html)
        manifest = json.loads((self.site / "data/share.json").read_text())
        self.assertEqual(manifest["videos"][self.vid], parsed.meta["og:url"])

    def test_external_and_invalid_links_do_not_create_routes(self):
        for url in ("https://example.com/?v=" + self.vid, "https://allenka.com/?v=../../bad",
                    "https://allenka.com.evil.test/?v=" + self.vid, "http://allenka.com/?v=" + self.vid,
                    "https://user:pass@allenka.com/?v=" + self.vid):
            self.assertEqual(prepare.share_video_id({"url": url}), "")
        self.build([{**self.work, "url": "https://example.com/"}])
        self.assertFalse((self.site / "share").exists())

    def test_drive_playlist_preview_and_manifest(self):
        self.work["playlists"] = ["我的駕訓大叔"]
        self.build()
        html = (self.site / "p/drive/index.html").read_text(encoding="utf-8")
        meta = Metadata(html).meta
        self.assertEqual(meta["og:title"], "我的駕訓大叔｜播放清單")
        self.assertEqual(meta["og:image"], prepare.SITE + self.work["shareImage"])
        self.assertEqual(meta["og:url"], prepare.SITE + "p/drive/")
        manifest = json.loads((self.site / "data/share.json").read_text(encoding="utf-8"))
        self.assertEqual(manifest["playlists"]["我的駕訓大叔"], {"slug": "drive", "videos": [self.vid]})

    def test_joonggosaeng_defaults_to_episode_one_regardless_of_catalog_order(self):
        first = "OEo-LuPR0xQ"
        (self.site / "srt" / f"{first}.srt").write_text("subtitle")
        self.work["playlists"] = ["中古車生活白皮書", "我的駕訓大叔"]
        self.build([self.work, dict(self.work, url=f"https://allenka.com/?v={first}")])

        def target(slug):
            page = (self.site / f"p/{slug}/index.html").read_text(encoding="utf-8")
            return next(line for line in page.splitlines() if "const target =" in line)

        self.assertIn(f"&v={first}", target("joonggosaeng"))
        self.assertNotIn("&v=", target("drive"))

    def test_liner_starts_with_first_upload_and_lists_all_nine_in_order(self):
        ids = "Lkby3ZUBmQ8 4d1E4p4yRoA Jhg9ZpaJgfA Eil0aH9FQXs eVY6OMFmTaM b407YiSddDI cORXi6VKhD0 lYcNfA08yQw RhIzV6UeXdA".split()
        works = []
        for day, vid in enumerate(ids, 1):
            (self.site / "srt" / f"{vid}.srt").write_text("subtitle")
            works.append(dict(self.work, url=f"https://allenka.com/?v={vid}",
                              playlists=["萊納的文化衝擊"], uploadedAt=f"2026-07-{day:02d}"))
        self.build(works[::-1])
        manifest = json.loads((self.site / "data/share.json").read_text(encoding="utf-8"))
        self.assertEqual(manifest["playlists"]["萊納的文化衝擊"], {"slug": "liner", "videos": ids})
        page = (self.site / "p/liner/index.html").read_text(encoding="utf-8")
        self.assertIn("&v=Lkby3ZUBmQ8", next(line for line in page.splitlines() if "const target =" in line))

    def test_rescene_live_opens_debut_showcase_and_puts_undated_videos_last(self):
        ids = ["8T0J9NrvxYs", "wKoIL4KobIs", "00000000000"]
        works = []
        for vid, date in zip(ids, ["2024-03-26", "2024-04-05", None]):
            (self.site / "srt" / f"{vid}.srt").write_text("subtitle")
            works.append(dict(self.work, url=f"https://allenka.com/?v={vid}",
                              playlists=["RESCENE 直播"], uploadedAt=date))
        self.build(works[::-1])
        manifest = json.loads((self.site / "data/share.json").read_text(encoding="utf-8"))
        self.assertEqual(manifest["playlists"]["RESCENE 直播"], {"slug": "rescene-live", "videos": ids})
        page = (self.site / "p/rescene-live/index.html").read_text(encoding="utf-8")
        self.assertIn("&v=8T0J9NrvxYs", next(line for line in page.splitlines() if "const target =" in line))

    def test_rescene_backstage_opens_episode_one(self):
        name = "RESCENE-偶像幕後直擊"
        ids = ["pHYC8bO6B2o", "6q76zd38izM", "MWEBO7idPhQ", "GJCJHzWkvZ8", "wlfyyIK0be8"]
        works = []
        for day, vid in enumerate(ids, 1):
            (self.site / "srt" / f"{vid}.srt").write_text("subtitle")
            works.append(dict(self.work, url=f"https://allenka.com/?v={vid}",
                              playlists=[name], uploadedAt=f"2025-09-{day:02d}"))
        self.build(works[::-1])
        manifest = json.loads((self.site / "data/share.json").read_text(encoding="utf-8"))
        self.assertEqual(manifest["playlists"][name], {"slug": "rescene-Idolbackstage", "videos": ids})
        page = (self.site / "p/rescene-Idolbackstage/index.html").read_text(encoding="utf-8")
        self.assertIn("&v=pHYC8bO6B2o", next(line for line in page.splitlines() if "const target =" in line))

    def test_playlists_use_latest_available_cover_without_reordering(self):
        works = []
        playlists = {**prepare.PLAYLIST_SLUGS, "新增清單": "new-list"}
        for i, date in enumerate([None, "2026-11-02T10:00:00+08:00",
                                  "2026-11-02T03:00:00Z", "2026-11-03"]):
            vid = f"{i:011d}"
            (self.site / "srt" / f"{vid}.srt").write_text("subtitle")
            work = dict(self.work, url=f"https://allenka.com/?v={vid}",
                        playlists=list(playlists), uploadedAt=date, date=f"2026-12-{10-i:02d}")
            work["shareImage"] = f"data/covers/{i:064d}.jpg"
            if i == 3:
                work.pop("shareImage")
            else:
                (self.site / work["shareImage"]).write_bytes(b"fixture")
            works.append(work)
        with patch.object(prepare, "PLAYLIST_SLUGS", playlists):
            self.build(works)
        manifest = json.loads((self.site / "data/share.json").read_text(encoding="utf-8"))
        for name, slug in playlists.items():
            meta = Metadata((self.site / f"p/{slug}/index.html").read_text(encoding="utf-8")).meta
            for tag in ("og:image", "twitter:image"):
                self.assertEqual(meta[tag], prepare.SITE + works[2]["shareImage"])
            order = [1, 2, 3, 0] if slug in ("rescene-live", "rescene-Idolbackstage") else range(4)
            self.assertEqual(manifest["playlists"][name]["videos"], [f"{i:011d}" for i in order])

    def test_legacy_player_links_supported(self):
        self.assertEqual(prepare.share_video_id({"url": f"https://zx2538265.github.io/player/?v={self.vid}"}), self.vid)

    def test_duplicate_video_fails_instead_of_overwriting(self):
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            self.build([self.work, self.work])

    def test_missing_subtitle_fails(self):
        (self.site / "srt" / f"{self.vid}.srt").unlink()
        with self.assertRaisesRegex(ValueError, "Missing share subtitle"):
            self.build()

    def test_unsafe_image_fails(self):
        self.work["shareImage"] = "javascript:alert(1)"
        with self.assertRaisesRegex(ValueError, "Invalid share image"):
            self.build()

    def test_no_uploaded_image_does_not_fall_back_to_youtube(self):
        self.work.pop("shareImage")
        self.build()
        html = (self.site / "share" / self.vid / "index.html").read_text(encoding="utf-8")
        self.assertNotIn("og:image", html)
        self.assertNotIn("ytimg.com", html)

    def test_generated_metadata_participates_in_release_digest(self):
        self.build()
        before = prepare.fingerprint(self.site)
        path = self.site / "share" / self.vid / "index.html"
        path.write_text(path.read_text(encoding="utf-8").replace("RESCENE", "新標題"), encoding="utf-8")
        self.assertNotEqual(before, prepare.fingerprint(self.site))

    def test_sitemap_tracks_published_routes(self):
        self.work["playlists"] = ["RESCENE 直播"]
        self.build()
        for route in ("test", "song-tournament/rescene", "game/rhythm/rescene", "ateez"):
            (self.site / route).mkdir(parents=True)
            (self.site / route / "index.html").touch()
        (self.site / "song-tournament/index.html").touch()
        (self.site / "song-tournament/artists.json").write_text('["rescene"]')
        (self.site / "library.html").touch()
        (self.site / "index.html").touch()

        def locations():
            prepare.build_sitemap(self.site)
            root = ET.parse(self.site / "sitemap.xml").getroot()
            ns = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
            self.assertEqual(root.tag, ns + "urlset")
            return [node.findtext(ns + "loc") for node in root.findall(ns + "url")]

        fixed = ["", "ateez/", "game/rhythm/rescene/", "song-tournament/rescene/"]
        routes = fixed + ["p/rescene-live/", f"share/{self.vid}/"]
        self.assertEqual(locations(), sorted(prepare.SITE + route for route in routes))
        shutil.rmtree(self.site / "share")
        shutil.rmtree(self.site / "p")
        self.assertEqual(locations(), sorted(prepare.SITE + route for route in fixed))

    def test_build_includes_manifest_script_and_deterministic_pages(self):
        root = Path(__file__).resolve().parents[1]
        first, second = self.site / "first", self.site / "second"
        self.assertEqual(prepare.prepare(root, root / "data/library.json", first),
                         prepare.prepare(root, root / "data/library.json", second))
        game = first / "game/rhythm/rescene"
        self.assertEqual({path.name for path in game.iterdir()},
                         {"index.html", "style.css", "game.mjs", "chart.mjs", "guides.mjs", "youtube.mjs",
                          "share-cover.jpg", "version.json"})
        game_html = (game / "index.html").read_text(encoding="utf-8")
        cover_url = "https://allenka.com/game/rhythm/rescene/share-cover.jpg"
        self.assertIn(f'property="og:image" content="{cover_url}"', game_html)
        self.assertIn(f'name="twitter:image" content="{cover_url}"', game_html)
        manifest = json.loads((first / "data/share.json").read_text())
        self.assertEqual((first / "robots.txt").read_text().strip(), "Sitemap: https://allenka.com/sitemap.xml")
        sitemap = (first / "sitemap.xml").read_text(encoding="utf-8")
        for url in manifest["videos"].values():
            self.assertIn(f"<loc>{url}</loc>", sitemap)
        self.assertGreater(len(manifest["videos"]), 0)
        self.assertTrue((first / "share.js").is_file())
        for vid in manifest["videos"]:
            self.assertTrue((first / "share" / vid / "index.html").is_file())
