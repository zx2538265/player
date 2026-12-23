import importlib.util
import io
import json
import re
from pathlib import Path
import shutil
import unittest
from unittest.mock import patch
from urllib.error import HTTPError, URLError
import uuid

spec = importlib.util.spec_from_file_location("prepare", Path(__file__).resolve().parents[1] / "scripts/prepare_pages.py")
prepare = importlib.util.module_from_spec(spec)
spec.loader.exec_module(prepare)


class CompareTests(unittest.TestCase):
    def test_preview_includes_only_listed_local_subtitles(self):
        (self.root / "srt").mkdir()
        for vid in ("AAAAAAAAAAA", "BBBBBBBBBBB", "CCCCCCCCCCC"):
            (self.root / "srt" / (vid + ".srt")).write_text(
                "1\n01:02:03,456 --> 01:02:05,000\n<i>台詞</i>\n第二行\u200b\n", encoding="utf-8-sig")
        prepare.build_subtitle_index(self.root, [
            {"url": "https://allenka.com/?v=AAAAAAAAAAA"},
            {"url": "https://example.com/?v=BBBBBBBBBBB"},
        ])
        prepare.build_preview(prepare.ROOT, self.root)
        preview = self.root / "test"
        self.assertEqual((preview / "lines.json").read_bytes(), (self.root / "lines.json").read_bytes())
        self.assertEqual(json.loads((preview / "lines.json").read_text(encoding="utf-8")),
                         {"AAAAAAAAAAA": [[3723, "台詞 第二行"]]})
        self.assertEqual({p.name for p in preview.iterdir()},
                         {"index.html", "library.html", "library.css", "library.js", "state.js", "lines.json", "durations.json"})
        durations = json.loads((preview / "durations.json").read_text(encoding="utf-8"))
        for vid, seconds in durations.items():
            self.assertRegex(vid, r"^[A-Za-z0-9_-]{11}$")
            self.assertIsInstance(seconds, int)
            self.assertGreater(seconds, 0)

    def setUp(self):
        self.root = Path(__file__).resolve().parents[1] / ".notion-preview" / ("compare-" + uuid.uuid4().hex)
        self.root.mkdir(parents=True)
        self.addCleanup(shutil.rmtree, self.root)
        (self.root / "data").mkdir()
        self.payload = {"works": [{"id": "a", "title": "one"}, {"id": "b", "title": "two"}], "syncedAt": "first"}
        self.write()

    def write(self):
        (self.root / "data/library.json").write_text(json.dumps(self.payload), encoding="utf-8")

    def test_timestamp_does_not_redeploy(self):
        before = prepare.fingerprint(self.root)
        self.payload["syncedAt"] = "later"
        self.write()
        self.assertEqual(before, prepare.fingerprint(self.root))

    def test_content_and_order_changes_redeploy(self):
        before = prepare.fingerprint(self.root)
        self.payload["works"].reverse()
        self.write()
        after_order = prepare.fingerprint(self.root)
        self.assertNotEqual(before, after_order)
        self.payload["works"][0]["title"] = "changed"
        self.write()
        self.assertNotEqual(after_order, prepare.fingerprint(self.root))

    def test_player_and_subtitle_changes_redeploy(self):
        before = prepare.fingerprint(self.root)
        (self.root / "index.html").write_text("player")
        self.assertNotEqual(before, prepare.fingerprint(self.root))

    def test_bigbang_chant_runtime_is_in_public_artifact(self):
        source = self.root / "source"
        source.mkdir()
        for name in ("index.html", "test.html", "test-youtube-ratio.js", "test-video-geometry.json", "library.html", "library.css", "library.js", "state.js", "durations.json", "playlist.js", "share.js", "playback-progress.js", ".nojekyll"):
            (source / name).write_text("")
        shutil.copy2(prepare.ROOT / "playback-progress.js", source / "playback-progress.js")
        shutil.copy2(prepare.ROOT / "test-youtube-ratio.js", source / "test-youtube-ratio.js")
        shutil.copy2(prepare.ROOT / "test-video-geometry.json", source / "test-video-geometry.json")
        (source / "srt").mkdir()
        shutil.copytree(prepare.ROOT / "bigbang", source / "bigbang")
        shutil.copytree(prepare.ROOT / "ateez", source / "ateez")
        shutil.copytree(prepare.ROOT / "babymonster", source / "babymonster")
        shutil.copytree(prepare.ROOT / "rescene", source / "rescene")
        site = self.root / "site"
        prepare.prepare(source, self.root / "data/library.json", site)
        self.assertEqual((site / "playback-progress.js").read_bytes(), (source / "playback-progress.js").read_bytes())
        self.assertEqual((site / "test-youtube-ratio.js").read_bytes(), (source / "test-youtube-ratio.js").read_bytes())
        self.assertEqual((site / "test-video-geometry.json").read_bytes(), (source / "test-video-geometry.json").read_bytes())
        self.assertEqual((site / "bigbang/chant.js").read_bytes(), (source / "bigbang/chant.js").read_bytes())
        html = (site / "bigbang/index.html").read_text(encoding="utf-8")
        self.assertLess(html.index('src="chant.js'), html.index('src="practice.js'))
        self.assertFalse((site / "bigbang/README.md").exists())
        for name in ("index.html", "practice.css", "practice.js", "chant.js", "songs.json", "share-cover.png"):
            self.assertEqual((site / "ateez" / name).read_bytes(), (source / "ateez" / name).read_bytes())
        self.assertFalse((site / "ateez/README.md").exists())
        for name in ("index.html", "practice.css", "ux.css", "practice.js", "chant.js", "subtitles.js", "songs.json", "share-cover.png", "share-cover-wide.png"):
            self.assertEqual((site / "babymonster" / name).read_bytes(), (source / "babymonster" / name).read_bytes())
        self.assertFalse((site / "babymonster/README.md").exists())
        for name in ("practice.css", "pulse.css", "remine.css", "remine.js", "chant.js", "subtitles.js", "songs.json", "banner.png", "pulse-banner.webp"):
            self.assertEqual((site / "rescene" / name).read_bytes(), (source / "rescene" / name).read_bytes())
        html = (site / "rescene/index.html").read_text(encoding="utf-8")
        version = re.search(r'practice\.js\?v=([a-f0-9]{16})"', html)[1]
        self.assertIn("songs.json?v=" + version, (site / "rescene/practice.js").read_text(encoding="utf-8"))
        self.assertFalse((site / "rescene/README.md").exists())
        track = json.loads((site / "bigbang/songs.json").read_text(encoding="utf-8"))[0]["chant"]
        self.assertEqual(track["videoId"], "5eiytN0_YR8")
        self.assertEqual(len(track["cues"]), 37)

    def test_tournament_is_isolated_and_versioned(self):
        source = prepare.ROOT / "song-tournament"
        site = self.root / "public"
        (site / "rescene").mkdir(parents=True)
        (site / "rescene/index.html").write_text("practice")
        prepare.publish_tournament(source, site)
        game = site / "song-tournament"
        self.assertEqual((site / "rescene/index.html").read_text(), "practice")
        self.assertEqual((game / "rescene/index.html").read_bytes(), (source / "rescene/index.html").read_bytes())
        self.assertFalse((game / ".git").exists())
        self.assertFalse((game / "rescene/metadata.json").exists())
        before = prepare.fingerprint(site)
        (game / "shared/app.js").write_text("updated")
        self.assertNotEqual(before, prepare.fingerprint(site))

    def test_rhythm_version_includes_nested_modules_and_shared_assets(self):
        def build(name, change=None):
            site = self.root / name
            game = site / "game/rhythm/rescene"
            game.mkdir(parents=True)
            (site / "rescene").mkdir()
            references = {
                "index.html": ["style.css", "game.mjs", "pulse-banner.webp"],
                "game.mjs": ["chart.mjs", "youtube.mjs", "songs.json"],
                "chart.mjs": ["guides.mjs"],
            }
            for file in (*references, "guides.mjs", "youtube.mjs", "style.css"):
                shutil.copy2(prepare.ROOT / "game/rhythm/rescene" / file, game / file)
            for file in ("songs.json", "pulse-banner.webp"):
                shutil.copy2(prepare.ROOT / "rescene" / file, site / "rescene" / file)
            if change:
                with (site / change).open("ab") as output:
                    output.write(b"\n")
            prepare.version_rhythm_assets(site)
            key = "?v=" + json.loads((game / "version.json").read_bytes())["version"]
            for file, assets in references.items():
                text = (game / file).read_text(encoding="utf-8")
                for asset in assets:
                    self.assertIn(asset + key, text)
                self.assertNotIn("version.json?v=", text)
            return key

        initial = build("initial")
        self.assertEqual(initial, build("unchanged"))
        self.assertNotEqual(initial, build("chart", "game/rhythm/rescene/chart.mjs"))
        self.assertNotEqual(initial, build("guides", "game/rhythm/rescene/guides.mjs"))
        self.assertNotEqual(initial, build("songs", "rescene/songs.json"))
        self.assertNotEqual(initial, build("banner", "rescene/pulse-banner.webp"))

    def test_remine_versions_follow_assets_without_changing_entry_links(self):
        def build(name, change=None):
            site = self.root / name
            practice = site / "rescene"
            practice.mkdir(parents=True)
            for file in ("index.html", "remine.js", "practice.js", "songs.json"):
                shutil.copy2(prepare.ROOT / "rescene" / file, practice / file)
            prepare.publish_tournament(prepare.ROOT / "song-tournament", site)
            if change:
                with (site / change).open("ab") as output:
                    output.write(b"\n")
            prepare.version_remine_assets(site)
            html = (practice / "index.html").read_text(encoding="utf-8")
            version = re.search(r'practice\.js(\?v=[a-f0-9]{16})"', html)[1]
            self.assertEqual(json.loads((practice / "version.json").read_bytes())["version"], version[3:])
            self.assertIn('href="https://allenka.com/rescene/"', html)
            self.assertIn('href="../song-tournament/rescene/"', html)
            for path, assets in {
                "rescene/index.html": ["remine.js", "pulse-banner.webp", "chant.js", "pulse.css"],
                "rescene/practice.js": ["songs.json"],
                "song-tournament/index.html": ["shared/catalog.js", "shared/style.css"],
                "song-tournament/rescene/index.html": ["shared/app.js", "theme.css", "rescene/remine.js"],
                "song-tournament/rescene/theme.css": ["pulse-banner.webp"],
                "song-tournament/shared/app.js": ["catalog.js", "result.js", "sources.js"],
                "song-tournament/shared/result.js": ["bracket.js"],
                "song-tournament/shared/bracket.js": ["tournament.js"],
            }.items():
                text = (site / path).read_text(encoding="utf-8")
                for asset in assets:
                    self.assertIn(asset + version, text, path)
            return version

        initial = build("initial")
        self.assertEqual(initial, build("unchanged"))
        self.assertNotEqual(initial, build("practice", "rescene/songs.json"))
        self.assertNotEqual(initial, build("catalog", "song-tournament/rescene/songs.json"))
        self.assertNotEqual(initial, build("module", "song-tournament/shared/bracket.js"))

    def test_release_metadata_not_part_of_digest(self):
        before = prepare.fingerprint(self.root)
        (self.root / "release.json").write_text("{}")
        self.assertEqual(before, prepare.fingerprint(self.root))

    def run_main(self, response=None, error=None, build_error=None):
        output = self.root / "output"
        summary = self.root / "summary"
        output.write_text("")
        summary.write_text("")
        with patch.object(prepare, "prepare", return_value="a" * 64, side_effect=build_error), \
                patch.object(prepare, "urlopen", side_effect=error,
                             return_value=io.BytesIO(response or b"")), \
                patch.dict(prepare.os.environ, GITHUB_OUTPUT=str(output), GITHUB_STEP_SUMMARY=str(summary)), \
                patch("sys.argv", ["prepare_pages.py", "--catalog", "catalog.json", "--site", "site"]), \
                patch("sys.stdout", new_callable=io.StringIO) as stdout:
            prepare.main()
        return output.read_text(), summary.read_text(encoding="utf-8"), stdout.getvalue()

    def test_remote_failures_continue_deployment(self):
        for error in (HTTPError(prepare.SITE, 403, "Forbidden", {}, None),
                      HTTPError(prepare.SITE, 404, "Not Found", {}, None),
                      HTTPError(prepare.SITE, 503, "Unavailable", {}, None),
                      URLError("DNS failure"), TimeoutError()):
            with self.subTest(error=error):
                output, summary, log = self.run_main(error=error)
                self.assertEqual(output, "changed=true\n")
                self.assertIn("略過比較", summary)
                self.assertIn("::warning::", log)

    def test_invalid_release_continues_deployment(self):
        for response in (b"<html>blocked</html>", b"{}", b"[]", b"null",
                         b'{"digest": null}', b'{"digest": "invalid"}', b"\xff"):
            with self.subTest(response=response):
                output, _, log = self.run_main(response=response)
                self.assertEqual(output, "changed=true\n")
                self.assertIn("::warning::", log)

    def test_valid_release_controls_deployment(self):
        for digest, changed in (("a" * 64, "false"), ("b" * 64, "true")):
            with self.subTest(digest=digest):
                output, _, log = self.run_main(response=json.dumps({"digest": digest}).encode())
                self.assertEqual(output, f"changed={changed}\n")
                self.assertNotIn("::warning::", log)

    def test_release_comparison_uses_explicit_user_agent(self):
        with patch.object(prepare, "Request", wraps=prepare.Request) as request:
            self.run_main(response=json.dumps({"digest": "a" * 64}).encode())
        self.assertEqual(request.call_args.kwargs["headers"]["User-Agent"], "player-notion-sync/1.0")

    def test_local_build_failure_still_fails(self):
        with self.assertRaisesRegex(ValueError, "Invalid cover"):
            self.run_main(build_error=ValueError("Invalid cover"))
