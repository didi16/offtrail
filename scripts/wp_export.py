"""Export the offtrail.run WordPress.com site into Astro content collections.

Fetches posts and pages from the public WordPress.com REST API, downloads every
image at full resolution next to the Markdown file that uses it, converts the
HTML to Markdown and rewrites internal links to the new (identical) URL scheme.

Run with: pixi run export-wordpress
Re-running overwrites the generated content folders.
"""

from __future__ import annotations

import html
import io
import re
import shutil
import sys
from pathlib import Path
from urllib.parse import urlparse

import requests
import yaml
from bs4 import BeautifulSoup, NavigableString, Tag
from markdownify import MarkdownConverter
from PIL import Image, ImageOps

SITE = "offtrail.run"
API = f"https://public-api.wordpress.com/wp/v2/sites/{SITE}"
ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "src" / "content"
MAX_IMAGE_EDGE = 2400  # px; originals are downscaled to this to keep the repo small
USER_AGENT = "offtrail-static-export/1.0"

session = requests.Session()
session.headers["User-Agent"] = USER_AGENT


def fetch_all(endpoint: str) -> list[dict]:
    """Fetch every item of a paginated WordPress REST endpoint."""
    items, page = [], 1
    while True:
        r = session.get(f"{API}/{endpoint}", params={"per_page": 100, "page": page}, timeout=60)
        r.raise_for_status()
        items += r.json()
        if page >= int(r.headers.get("X-WP-TotalPages", 1)):
            return items
        page += 1


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


class ImageStore:
    """Downloads images into one folder, de-duplicating by source URL."""

    def __init__(self, folder: Path):
        self.folder = folder
        self.by_url: dict[str, str] = {}

    def get(self, url: str) -> str:
        """Return the local './name' path for an image URL, downloading it if needed."""
        url = url.split("?")[0]
        if url.startswith("//"):
            url = "https:" + url
        if url in self.by_url:
            return self.by_url[url]
        stem, _, ext = Path(urlparse(url).path).name.rpartition(".")
        ext = ext.lower()
        name = f"{slugify(stem)}.{ext}"
        n = 1
        while any(v == f"./{name}" for v in self.by_url.values()):
            n += 1
            name = f"{slugify(stem)}-{n}.{ext}"
        r = session.get(url, timeout=120)
        r.raise_for_status()
        self.folder.mkdir(parents=True, exist_ok=True)
        self._save(r.content, self.folder / name, ext)
        self.by_url[url] = f"./{name}"
        return self.by_url[url]

    @staticmethod
    def _save(data: bytes, dest: Path, ext: str) -> None:
        """Save an image, rotated upright, downscaled, and with metadata (incl. GPS) stripped."""
        if ext not in {"jpg", "jpeg", "png", "webp"}:
            dest.write_bytes(data)
            return
        img = ImageOps.exif_transpose(Image.open(io.BytesIO(data)))
        img.thumbnail((MAX_IMAGE_EDGE, MAX_IMAGE_EDGE))
        if ext in {"jpg", "jpeg"}:
            img.convert("RGB").save(dest, quality=88, optimize=True, progressive=True)
        else:
            img.save(dest, optimize=True)


class Converter(MarkdownConverter):
    """markdownify converter that leaves placeholder tokens untouched."""

    def convert_img(self, *args, **kwargs):  # images are handled before conversion
        return ""


def img_source(img: Tag) -> str | None:
    return img.get("data-orig-file") or img.get("src")


def md_image(img: Tag, store: ImageStore) -> str:
    alt = html.unescape(img.get("alt", "")).replace("]", "").replace("\n", " ").strip()
    return f"![{alt}]({store.get(img_source(img))})"


def caption_of(node: Tag) -> str:
    cap = node.find("figcaption")
    return " ".join(cap.get_text(" ", strip=True).split()) if cap else ""


def heading_slug(text: str, seen: dict[str, int]) -> str:
    """Reproduce github-slugger (used by Astro) so in-page anchors keep working."""
    base = re.sub(r"[^\w\s-]", "", text.strip().lower()).replace(" ", "-")
    slug, n = base, seen.get(base, 0)
    while slug in seen:
        n += 1
        slug = f"{base}-{n}"
    seen[base] = n
    seen[slug] = 0
    return slug


LIST_ITEM = re.compile(r"^\s*(?:\d+\.|[-*+])\s")


def tidy_line_breaks(md: str) -> str:
    """Remove WordPress <br> leftovers that Markdown would print as a literal backslash."""
    lines = md.split("\n")
    out = []
    for i, line in enumerate(lines):
        if line.strip() == "\\":
            # A line that is only a break: a double <br> (paragraph spacing) or a break opening a paragraph.
            if out and out[-1].rstrip().endswith("\\"):
                out[-1] = out[-1].rstrip()[:-1].rstrip()
                out.append("")
            continue
        out.append(line)
    lines, out = out, []
    for i, line in enumerate(lines):
        nxt = lines[i + 1] if i + 1 < len(lines) else ""
        if line.rstrip().endswith("\\") and (not nxt.strip() or LIST_ITEM.match(nxt)):
            line = line.rstrip()[:-1].rstrip()  # a break right before a paragraph end or a list item does nothing
        out.append(line)
    md = "\n".join(out)
    md = re.sub(r"\n{3,}", "\n\n", md)
    # "**Bold.**Next" does not close the bold in Markdown: add the missing space.
    md = re.sub(r"([.!?:;,)])\*\*(?=[^\s*])", r"\1** ", md)
    return md

TOC_LINE = re.compile(r"^(?:(\d+(?:\.\d+)*)\.?\s+)?\[(?:(\d+(?:\.\d+)*)\.?\s+)?([^\]]+)\]\((#[^)]+)\)$")


def tidy_tables_of_contents(md: str) -> str:
    """Hand-typed contents lists ("1. [Intro](#intro)", "1.1 [Sub](#sub)") -> one nested list in a <nav>."""
    blocks = md.split("\n\n")
    for i, block in enumerate(blocks):
        lines = [l.strip().rstrip("\\").strip() for l in block.strip().split("\n")]
        matches = [TOC_LINE.match(l) for l in lines]
        if len(lines) < 3 or not all(matches):
            continue
        items = []
        for m in matches:
            number = (m.group(1) or m.group(2) or "").strip(".")
            depth = number.count(".") if number else 0
            items.append("  " * depth + f"- [{m.group(3).strip()}]({m.group(4)})")
        blocks[i] = '<nav class="toc" aria-label="In this story">\n\n' + "\n".join(items) + "\n\n</nav>"
    return "\n\n".join(blocks)


def fix_empty_table_header(md: str) -> str:
    """WordPress tables without a header row convert to an empty header; promote the first row."""
    return re.sub(
        r"^(\|(?:\s*\|)+)\n(\|(?:\s*-+\s*\|)+)\n(\|.*\|)$",
        lambda m: f"{m.group(3)}\n{m.group(2)}",
        md,
        flags=re.M,
    )


def convert_html(body: str, store: ImageStore, link_map: dict[str, str], own_path: str) -> str:
    """Convert a WordPress post body to Markdown, with images stored locally."""
    soup = BeautifulSoup(body, "html.parser")
    blocks: dict[str, str] = {}

    # WordPress heading ids -> the ids Astro will generate from the heading text.
    seen: dict[str, int] = {}
    anchor_map = {}
    for h in soup.find_all(re.compile(r"^h[1-6]$")):
        slug = heading_slug(h.get_text("", strip=False), seen)
        if h.get("id"):
            anchor_map[h["id"]] = slug

    def placeholder(node: Tag, markdown: str) -> None:
        key = f"XQBLOCK{len(blocks)}XQ"
        blocks[key] = markdown
        p = soup.new_tag("p")
        p.string = key
        node.replace_with(p)

    # Internal links -> site-relative paths; same-page anchors -> '#anchor'.
    for a in soup.find_all("a", href=True):
        href = a["href"]
        host = urlparse(href).netloc
        if host in {SITE, f"www.{SITE}"}:
            path, _, frag = urlparse(href).path, None, urlparse(href).fragment
            slug = next((s for s in link_map if s in path), None)
            target = link_map.get(slug, path or "/")
            if target == own_path and frag:
                a["href"] = f"#{anchor_map.get(frag, frag)}"
            else:
                a["href"] = target + (f"#{frag}" if frag else "")

    # Links that only wrap an image (lightbox links to the original file) are dropped.
    for a in soup.find_all("a", href=re.compile("^#")):
        a["href"] = "#" + anchor_map.get(a["href"][1:], a["href"][1:])

    for a in soup.find_all("a"):
        if a.find("img") and not a.get_text(strip=True):
            a.unwrap()

    # Galleries (core and Jetpack tiled) -> a gallery div of Markdown images.
    gallery_classes = ("wp-block-gallery", "wp-block-jetpack-tiled-gallery")
    for g in soup.find_all(lambda t: any(c in (t.get("class") or []) for c in gallery_classes)):
        if g.find_parent(lambda t: any(c in (t.get("class") or []) for c in gallery_classes)):
            continue
        imgs = [md_image(i, store) for i in g.find_all("img")]
        cap = caption_of(g)
        md = imgs[0] if len(imgs) == 1 else '<div class="gallery">\n\n' + "\n\n".join(imgs) + "\n\n</div>"
        if cap:
            md += f"\n\n<p class=\"caption\">{html.escape(cap)}</p>"
        placeholder(g, md)

    # Columns that contain only images behave as a gallery; otherwise flatten them.
    for cols in soup.find_all(class_="wp-block-columns"):
        if cols.find("img") and not cols.get_text(strip=True):
            imgs = [md_image(i, store) for i in cols.find_all("img")]
            placeholder(cols, '<div class="gallery">\n\n' + "\n\n".join(imgs) + "\n\n</div>")
        else:
            cols.unwrap()

    # Single images (with optional caption).
    for fig in soup.find_all("figure"):
        img = fig.find("img")
        if img is None or fig.find("table"):
            continue
        md = md_image(img, store)
        cap = caption_of(fig)
        if cap:
            md += f"\n\n<p class=\"caption\">{html.escape(cap)}</p>"
        placeholder(fig, md)
    for img in soup.find_all("img"):  # stray images outside figures
        placeholder(img, md_image(img, store))

    # Collapsible <details> blocks keep their HTML wrapper, with Markdown inside.
    for d in soup.find_all("details"):
        summary = d.find("summary")
        title = summary.get_text(" ", strip=True) if summary else "Details"
        if summary:
            summary.extract()
        inner = Converter(heading_style="ATX", bullets="-", newline_style="backslash").convert_soup(d).strip()
        placeholder(d, f"<details>\n<summary>{html.escape(title)}</summary>\n\n{inner}\n\n</details>")

    md = Converter(heading_style="ATX", bullets="-", newline_style="backslash", escape_misc=False).convert_soup(soup)
    for key, value in blocks.items():
        md = md.replace(key, value)
    md = re.sub(r"[ \t]+\n", "\n", md.replace(" ", " "))
    md = re.sub(r"\\\n(?:[ \t]*\\\n)*\s*(?=\n|$)", "\n", md)  # no hard break at the end of a paragraph
    md = re.sub(r"\\\n[ \t]+", "\\\n", md)  # no indentation after a hard break
    md = re.sub(r"\n{3,}", "\n\n", md)
    md = fix_empty_table_header(md)
    md = tidy_tables_of_contents(tidy_line_breaks(md))
    # Race/day stat lines ("📍 Arouca | 🏃 103km | ⛰️ …") get a wrapper so they can be styled.
    md = re.sub(r"^((?:📍|🏨)[^\n]*)$", lambda m: f'<div class="stat-line">\n\n{m.group(1)}\n\n</div>', md, flags=re.M)
    return md.strip() + "\n"


def first_paragraph(body: str, limit: int = 220) -> str:
    """First real paragraph of a post (skipping short lines and link lists), trimmed for previews."""
    for para in BeautifulSoup(body, "html.parser").find_all("p"):
        text = " ".join(para.get_text(" ", strip=True).split())
        if len(text) >= 60 and len(para.find_all("a")) < 3:
            if len(text) <= limit:
                return text
            return text[:limit].rsplit(" ", 1)[0].rstrip(",;:") + "…"
    return ""


def post_path(post: dict) -> str:
    return urlparse(post["link"]).path


# Hand-written table-of-contents links that were already broken on WordPress (typos),
# pointed at the heading they were meant for.
ANCHOR_FIXES = {
    "100m-oh-meu-deus-by-utmb-dnf": {"the-race": "oh-meu-deus-by-utmb", "looking-firward": "looking-forward"},
    "ultra-trail-serra-da-freita-100k": {"lessons-for-the-future": "looking-forward"},
    "hiking-the-gr132-in-la-gomera": {"day-2--hermigua-to-vallehermoso": "day-2-hermigua-to-vallehermoso"},
}


def apply_anchor_fixes(slug: str, md: str) -> str:
    for old, new in ANCHOR_FIXES.get(slug, {}).items():
        md = md.replace(f"(#{old})", f"(#{new})")
    return md


def write_entry(folder: Path, front: dict, body: str) -> None:
    fm = yaml.safe_dump(front, allow_unicode=True, sort_keys=False, width=1000)
    (folder / "index.md").write_text(f"---\n{fm}---\n\n{body}", encoding="utf-8")


def main() -> int:
    posts, pages = fetch_all("posts"), fetch_all("pages")
    cats = {c["id"]: html.unescape(c["name"]) for c in fetch_all("categories")}
    tags = {t["id"]: html.unescape(t["name"]) for t in fetch_all("tags")}
    link_map = {p["slug"]: post_path(p) for p in posts + pages}

    for sub in ("blog", "pages"):
        shutil.rmtree(CONTENT / sub, ignore_errors=True)

    for p in posts:
        folder = CONTENT / "blog" / p["slug"]
        folder.mkdir(parents=True)
        store = ImageStore(folder)
        body = apply_anchor_fixes(p["slug"], convert_html(p["content"]["rendered"], store, link_map, post_path(p)))
        excerpt = first_paragraph(p["content"]["rendered"])
        front = {
            "title": html.unescape(p["title"]["rendered"]),
            "slug": p["slug"],
            "date": p["date"][:10],
            "description": excerpt,
            "categories": [cats[c] for c in p["categories"] if c in cats],
            "tags": [tags[t] for t in p["tags"] if t in tags],
        }
        if p.get("jetpack_featured_media_url"):
            front["cover"] = store.get(p["jetpack_featured_media_url"])
        write_entry(folder, front, body)
        print(f"post  {p['slug']}: {len(store.by_url)} images")

    for p in pages:
        folder = CONTENT / "pages" / p["slug"]
        folder.mkdir(parents=True)
        store = ImageStore(folder)
        body = convert_html(p["content"]["rendered"], store, link_map, post_path(p))
        write_entry(folder, {"title": html.unescape(p["title"]["rendered"]), "slug": p["slug"]}, body)
        print(f"page  {p['slug']}: {len(store.by_url)} images")
    return 0


if __name__ == "__main__":
    sys.exit(main())
