"""Build a public-only Pages artifact and compare it with the live release."""
import argparse
from datetime import datetime, timezone
import hashlib
import io
from html import escape
from http.client import HTTPException
import json
import os
from pathlib import Path
import shutil
import re
import xml.etree.ElementTree as ET
from urllib.parse import urlsplit, parse_qs, urlencode
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://allenka.com/"
PLAYLIST_SLUGS = {
    "我的駕訓大叔": "drive",
    "安沅請關": "Anwonjabu",
    "中古車生活白皮書": "joonggosaeng",
    "萊納的文化衝擊": "liner",
    "RESCENE 直播": "rescene-live",
    "RESCENE-偶像幕後直擊": "rescene-Idolbackstage",
}


def upload_time(work):
    try:
        value = datetime.fromisoformat((work.get("uploadedAt") or "").replace("Z", "+00:00"))
    except ValueError:
        return datetime.min.replace(tzinfo=timezone.utc)
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def share_video_id(work):
    """Only publish share routes for recognized local player links."""
    url = urlsplit(work.get("url", ""))
    local = (url.hostname == "allenka.com" and url.path.rstrip("/") in ("", "/index.html")) or (
        url.hostname == "zx2538265.github.io" and url.path.rstrip("/") in ("/player", "/player/index.html"))
    vid = parse_qs(url.query).get("v", [""])[0]
    return vid if local and url.scheme == "https" and not url.username and not url.password and re.fullmatch(r"[A-Za-z0-9_-]{11}", vid) else ""


def share_page(site, work, title, description, share_url, player_url, redirect, action):
    image = work.get("shareImage", "")
    image_tags, image_body = "", ""
    if image:
        if not re.fullmatch(r"data/covers/[a-f0-9]{64}\.(jpg|png|webp|gif)", image) or not (site / image).is_file():
            raise ValueError("Invalid share image")
        width, height = work.get("shareImageWidth"), work.get("shareImageHeight")
        if not isinstance(width, int) or not isinstance(height, int) or width <= 0 or height <= 0:
            raise ValueError("Invalid share image dimensions")
        image = SITE + image
        mime = {"jpg": "image/jpeg", "png": "image/png", "webp": "image/webp", "gif": "image/gif"}[image.rsplit(".", 1)[1]]
        image_tags = f'''<meta property="og:image" content="{image}">
  <meta property="og:image:secure_url" content="{image}">
  <meta property="og:image:width" content="{width}">
  <meta property="og:image:height" content="{height}">
  <meta property="og:image:type" content="{mime}">
  <meta property="og:image:alt" content="{escape(title, quote=True)}">
  <meta name="twitter:image" content="{image}">'''
        image_body = f'<img src="{image}" alt="{escape(title, quote=True)}">'
    values = {key: escape(value, quote=True) for key, value in {
        "title": title, "description": description, "image": image,
        "share": share_url, "player": player_url}.items()}
    page = '''<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{title}｜翻譯收藏室</title>
  <meta name="description" content="{description}">
  <link rel="canonical" href="{share}">
  <meta property="og:type" content="website">
  <meta property="og:locale" content="zh_TW">
  <meta property="og:site_name" content="翻譯收藏室">
  <meta property="og:title" content="{title}">
  <meta property="og:description" content="{description}">
  <meta property="og:url" content="{share}">
  {image_tags}
  <meta name="twitter:card" content="{card}">
  <meta name="twitter:title" content="{title}">
  <meta name="twitter:description" content="{description}">
  <style>body {{ margin: 40px auto; padding: 0 20px; max-width: 720px; background: #111; color: #fff; font-family: system-ui, sans-serif; }} img {{ max-width: 100%; border-radius: 12px; }} a {{ color: #9ecbff; }}</style>
</head>
<body>
  {image_body}
  <h1>{title}</h1>
  <p>{description}</p>
  <p><a href="{player}">{action} →</a></p>
  <script>
    {redirect}
  </script>
</body>
</html>
'''.format(**values, redirect=redirect, action=action, image_tags=image_tags, image_body=image_body, card="summary_large_image" if image else "summary")
    return page


def build_share_pages(payload, site):
    videos = {}
    for work in payload["works"]:
        vid = share_video_id(work)
        if not vid:
            continue
        if vid in videos:
            raise ValueError(f"Duplicate share video: {vid}")
        if not (site / "srt" / f"{vid}.srt").is_file():
            raise ValueError(f"Missing share subtitle: {vid}")
        title = work["title"].strip()
        if not title:
            raise ValueError("Empty share title")
        description = " · ".join(value for value in (work.get("artist"), work.get("type"), "中文字幕｜翻譯收藏室") if value)
        share_url = SITE + f"share/{vid}/"
        player_url = SITE + f"?v={vid}"
        redirect = f'''const start = new URLSearchParams(window.location.search).get("t");
    const timeQuery = /^[0-9]+$/.test(start) && Number.isSafeInteger(Number(start)) ? "&t=" + Number(start) : "";
    window.location.replace("../../?v={vid}" + timeQuery);'''
        page = share_page(site, work, title, description, share_url, player_url, redirect, "觀看中文字幕影片")
        destination = site / "share" / vid
        destination.mkdir(parents=True)
        (destination / "index.html").write_text(page, encoding="utf-8")
        videos[vid] = share_url
    playlists = {}
    for name, slug in PLAYLIST_SLUGS.items():
        members = [work for work in payload["works"] if name in work.get("playlists", []) and share_video_id(work)]
        if not members:
            continue
        if slug in ("rescene-live", "rescene-Idolbackstage"):
            # Match selectWorks: missing upload times follow all dated videos.
            members.sort(key=lambda work: (not work.get("uploadedAt"), upload_time(work)))
        elif slug == "liner":
            members.sort(key=upload_time)  # Match the player's upload-oldest queue.
        ids = [share_video_id(work) for work in members]
        route = f"p/{slug}/"
        params = {"playlist": name}
        if slug == "joonggosaeng" and "OEo-LuPR0xQ" in ids:
            params["v"] = "OEo-LuPR0xQ"  # EP.01
        elif slug in ("liner", "rescene-live", "rescene-Idolbackstage"):
            params["v"] = ids[0]
        target = "index.html?" + urlencode(params)
        redirect = f'''const query = new URLSearchParams(location.search);
    const target = new URL("../../{target}", location.href);
    const video = query.get("v");
    if ({json.dumps(ids)}.includes(video)) {{
      target.searchParams.set("v", video);
      const time = query.get("t");
      if (/^[0-9]+$/.test(time) && Number.isSafeInteger(Number(time))) target.searchParams.set("t", time);
    }}
    location.replace(target.href);'''
        covers = (w for w in members if w.get("shareImage"))
        cover = max(covers, key=upload_time, default={})
        page = share_page(site, cover, name + "｜播放清單", f"共 {len(ids)} 支影片 · 中文字幕｜翻譯收藏室",
                          SITE + route, SITE + target, redirect, "開啟播放清單")
        destination = site / route
        destination.mkdir(parents=True)
        (destination / "index.html").write_text(page, encoding="utf-8")
        playlists[name] = {"slug": slug, "videos": ids}
    (site / "data/share.json").write_text(json.dumps({"version": 1, "videos": videos, "playlists": playlists}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return playlists


def build_sitemap(site):
    # Public routes use directory indexes. Standalone HTML files are noindex or tests.
    urls = {SITE}
    for page in site.rglob("index.html"):
        route = page.parent.relative_to(site)
        if not route.parts or route.parts[0] == "test":
            continue
        if route == Path("song-tournament"):
            # With one artist the tournament menu redirects to that artist.
            if len(json.loads((page.parent / "artists.json").read_text(encoding="utf-8"))) == 1:
                continue
        urls.add(SITE + route.as_posix() + "/")

    root = ET.Element("urlset", xmlns="http://www.sitemaps.org/schemas/sitemap/0.9")
    for url in sorted(urls):
        ET.SubElement(ET.SubElement(root, "url"), "loc").text = url
    ET.indent(root)
    ET.ElementTree(root).write(site / "sitemap.xml", encoding="utf-8", xml_declaration=True)
    (site / "robots.txt").write_text(f"Sitemap: {SITE}sitemap.xml\n", encoding="utf-8")


def fingerprint(site):
    hashes = {}
    for path in sorted(site.rglob("*")):
        if not path.is_file() or path.name == "release.json":
            continue
        relative = path.relative_to(site).as_posix()
        content = path.read_bytes()
        if relative == "data/library.json":
            payload = json.loads(content)
            payload.pop("syncedAt", None)
            payload.pop("classificationSource", None)
            content = json.dumps(payload, ensure_ascii=False, sort_keys=True).encode()
        hashes[relative] = hashlib.sha256(content).hexdigest()
    return hashlib.sha256(json.dumps(hashes, sort_keys=True).encode()).hexdigest()


def library_thumbnail(source, site):
    with Image.open(source) as image:
        thumbnail = ImageOps.fit(image.convert("RGB"), (480, 270), Image.Resampling.LANCZOS)
        encoded = io.BytesIO()
        thumbnail.save(encoded, "WEBP", quality=80, method=6)
    content = encoded.getvalue()
    path = f"data/covers/{hashlib.sha256(content).hexdigest()}.webp"
    (site / path).write_bytes(content)
    return path


def build_preview(root, site):
    if not (root / "test").is_dir():
        return
    target = site / "test"
    target.mkdir()
    shutil.copy2(site / "lines.json", target / "lines.json")
    for name in ("index.html", "library.html", "library.css", "library.js", "state.js", "durations.json"):
        shutil.copy2(root / "test" / name, target / name)


def build_subtitle_index(site, works):
    index = {}
    for vid in sorted(set(map(share_video_id, works)) - {""}):
        source = site / "srt" / (vid + ".srt")
        if not source.is_file():
            continue
        cues = []
        for block in re.split(r"\n[ \t]*\n+", source.read_text(encoding="utf-8-sig", errors="replace")):
            match = re.search(r"(?m)^(\d+):(\d+):(\d+)[,.]\d+\s*-->[^\n]*\n", block)
            if match:
                h, m, s = map(int, match.groups())
                line = re.sub(r"<[^>]+>|\u200b", "", block[match.end():])
                cues.append([h * 3600 + m * 60 + s, " ".join(line.split())])
        if cues:
            index[vid] = cues
    (site / "lines.json").write_text(json.dumps(index, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def publish_tournament(source, site):
    target = site / "song-tournament"
    files = ["index.html", "artists.json", "shared/style.css"]
    files.extend(f"shared/{name}.js" for name in (
        "app", "bracket", "catalog", "frame-scale", "result", "sources", "tournament"))
    artists = json.loads((source / "artists.json").read_text(encoding="utf-8"))
    if not isinstance(artists, list) or "rescene" not in artists:
        raise ValueError("Missing RESCENE tournament")
    for artist in artists:
        if not isinstance(artist, str) or not re.fullmatch(r"[a-z0-9][a-z0-9-]*", artist):
            raise ValueError("Invalid tournament artist")
        files.extend(f"{artist}/{name}" for name in ("index.html", "config.json", "songs.json", "theme.css"))
    files.append("rescene/pulse-banner.webp")
    for name in files:
        (target / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source / name, target / name)


def version_remine_assets(site):
    """Give both public entry points and their dependencies one stable cache key."""
    roots = [site / name for name in ("rescene", "song-tournament") if (site / name).is_dir()]
    if not roots:
        return
    # Hash the published files before rewriting. A data-only or nested module
    # change must also invalidate its loader, but unrelated releases must not.
    inputs = {root.name: fingerprint(root) for root in roots}
    version = hashlib.sha256(json.dumps(inputs, sort_keys=True).encode()).hexdigest()[:16]
    if (site / "rescene/remine.js").is_file():
        (site / "rescene/version.json").write_bytes(json.dumps({"version": version}).encode())
    stamp_assets(roots, version)


def version_rhythm_assets(site):
    game = site / "game/rhythm/rescene"
    if not game.is_dir():
        return
    digest = hashlib.sha256(fingerprint(game).encode())
    for name in ("songs.json", "pulse-banner.webp"):
        digest.update(hashlib.sha256((site / "rescene" / name).read_bytes()).digest())
    version = digest.hexdigest()[:16]
    (game / "version.json").write_bytes(json.dumps({"version": version}).encode())
    stamp_assets([game], version)


def stamp_assets(roots, version):
    # Only local asset references, never navigation, canonical or YouTube URLs.
    patterns = {
        ".html": r'(?:src=|href=|\bfrom\s+)',
        ".css": r'url\(\s*',
        ".js": r'(?:\bfrom\s+|\bfetch\(\s*)',
        ".mjs": r'(?:\bfrom\s+|\bfetch\(\s*)',
    }
    asset = r"""(?P<quote>["'])(?P<path>[.\w/-]+\.(?:m?js|css|json|webp|png))(?:\?v=[\w.-]+)?(?P=quote)"""
    for suffix, prefix in patterns.items():
        reference = re.compile(f"(?P<prefix>{prefix})" + asset)
        for root in roots:
            for file in root.rglob("*" + suffix):
                source = file.read_text(encoding="utf-8")
                updated = reference.sub(
                    rf"\g<prefix>\g<quote>\g<path>?v={version}\g<quote>", source)
                if updated != source:
                    file.write_bytes(updated.encode("utf-8"))


def prepare(root, catalog, site):
    if site.exists():
        raise ValueError("Output must be a new directory")
    site.mkdir(parents=True)
    for name in ("index.html", "test.html", "test-youtube-ratio.js", "test-video-geometry.json", "library.html", "library.css", "library.js", "state.js", "durations.json", "playlist.js", "share.js", "playback-progress.js", ".nojekyll"):
        shutil.copy2(root / name, site / name)
    shutil.copytree(root / "srt", site / "srt")
    if (root / "bigbang").is_dir():
        (site / "bigbang").mkdir()
        for name in ("index.html", "practice.css", "practice.js", "chant.js", "subtitles.js", "songs.json", "share-cover.png"):
            shutil.copy2(root / "bigbang" / name, site / "bigbang" / name)
    if (root / "babymonster").is_dir():
        (site / "babymonster").mkdir()
        for name in ("index.html", "practice.css", "ux.css", "practice.js", "chant.js", "subtitles.js", "songs.json", "share-cover.png", "share-cover-wide.png"):
            shutil.copy2(root / "babymonster" / name, site / "babymonster" / name)
    if (root / "rescene").is_dir():
        (site / "rescene").mkdir()
        for name in ("index.html", "practice.css", "pulse.css", "remine.css", "remine.js", "practice.js", "chant.js", "subtitles.js", "songs.json", "banner.png", "pulse-banner.webp"):
            shutil.copy2(root / "rescene" / name, site / "rescene" / name)
    game = Path("game/rhythm/rescene")
    if (root / game).is_dir():
        (site / game).mkdir(parents=True)
        for name in ("index.html", "style.css", "game.mjs", "chart.mjs", "guides.mjs", "youtube.mjs", "share-cover.jpg"):
            shutil.copy2(root / game / name, site / game / name)
    if (root / "ateez").is_dir():
        (site / "ateez").mkdir()
        for name in ("index.html", "practice.css", "practice.js", "chant.js", "songs.json", "share-cover.png"):
            shutil.copy2(root / "ateez" / name, site / "ateez" / name)
    (site / "data/covers").mkdir(parents=True)
    payload = json.loads(catalog.read_text(encoding="utf-8"))
    if not payload.get("works"):
        raise ValueError("Empty catalog")
    for work in payload["works"]:
        # Regenerate from verified covers, including those retained by incremental sync.
        work.pop("libraryThumbnail", None)
        for field in ("image", "shareImage"):
            image = work.get(field, "")
            if image.startswith("data/covers/"):
                if not re.fullmatch(r"data/covers/[a-f0-9]{64}\.(jpg|png|webp|gif)", image):
                    raise ValueError("Invalid cover")
                filename = Path(image).name
                source = catalog.parent / "covers" / filename
                if hashlib.sha256(source.read_bytes()).hexdigest() != Path(filename).stem:
                    raise ValueError("Invalid cover")
                shutil.copy2(source, site / image)
                if field == "shareImage":
                    work["libraryThumbnail"] = library_thumbnail(source, site)
    playlists = build_share_pages(payload, site)
    build_subtitle_index(site, payload["works"])
    build_preview(root, site)
    payload["playlistSlugs"] = {name: entry["slug"] for name, entry in playlists.items()}
    (site / "data/library.json").write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    if (root / "song-tournament").is_dir():
        publish_tournament(root / "song-tournament", site)
    version_remine_assets(site)
    version_rhythm_assets(site)
    build_sitemap(site)
    digest = fingerprint(site)
    (site / "release.json").write_text(json.dumps({"version": 1, "digest": digest}) + "\n", encoding="utf-8")
    return digest


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--catalog", type=Path, required=True)
    parser.add_argument("--site", type=Path, required=True)
    args = parser.parse_args()
    digest = prepare(ROOT, args.catalog, args.site)
    previous = None
    try:
        request = Request(SITE + "release.json", headers={
            "Cache-Control": "no-cache", "User-Agent": "player-notion-sync/1.0"})
        with urlopen(request, timeout=30) as response:
            previous = json.load(response)["digest"]
            if (not isinstance(previous, str) or len(previous) != 64
                    or any(char not in "0123456789abcdef" for char in previous)):
                raise ValueError("Invalid release digest")
    except (HTTPError, URLError, OSError, HTTPException, ValueError, KeyError, TypeError) as error:
        previous = None
        reason = f"HTTP {error.code}" if isinstance(error, HTTPError) else type(error).__name__
        print(f"::warning::無法讀取線上版本（{reason}），將繼續發布。")
    changed = digest != previous
    with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
        output.write("changed=" + str(changed).lower() + "\n")
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as output:
        if previous is None:
            output.write("無法取得有效線上版本，略過比較並繼續發布。\n")
        else:
            output.write("內容有變更，準備發布。\n" if changed else "內容未變更，略過發布。\n")
    print("changed=" + str(changed).lower())


if __name__ == "__main__":
    main()
