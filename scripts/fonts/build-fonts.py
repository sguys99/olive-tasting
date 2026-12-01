#!/usr/bin/env python3
"""웹폰트 생성 (DESIGN.md 3.1). 같은 출처(public/fonts/)에서 서체를 받게 해 첫 화면의 외부 연결과 바이트를 줄인다.

사용
  pip install fonttools brotli
  python3 scripts/fonts/build-fonts.py            # 회차 콘텐츠(src/content/**/*.json)를 바꾼 뒤: UI 서브셋과 webfonts.css 다시 생성
  python3 scripts/fonts/build-fonts.py --slices   # 대체 조각(public/fonts/plex-kr/)까지 다시 받기 (처음 한 번, 원본 버전이 바뀔 때)
  원본 파일은 scripts/fonts/.cache/ 에 내려받아 두고 다시 쓴다 (git 제외)

만드는 파일
  public/fonts/bricolage-grotesque.woff2   Bricolage Grotesque. Google Fonts가 주는 latin 파일(opsz 14 고정)에서
                                           wdth 85~90, wght 300~500만 남기고 ASCII, 문장 부호, 콘텐츠에 쓰인 라틴 기호로 줄임
  public/fonts/tasting-kr-{300,400,500}.woff2
                                           "Tasting KR": IBM Plex Sans KR에서 ASCII, 문장 부호, 원문자,
                                           콘텐츠 JSON의 모든 글자만 남긴 서브셋. 300은 화살표(← → ↗), 400은 입력 중 조합 자모(ㄱ~ㅣ)도 포함
  public/fonts/tasting-kr-200.woff2        mark-xl(92px 기호) 전용: 숫자, A~Z, 원문자만
  public/fonts/plex-kr/                    "IBM Plex Sans KR" 300, 400, 500의 Google Fonts unicode-range 조각을 그대로 복사한 것과
                                           plex-kr.css. 서브셋에 없는 글자(참석자가 입력한 이름, 메모)를 같은 모양으로 그린다.
                                           index.html이 load 뒤에 plex-kr.css를 붙이므로 첫 화면을 막지 않는다
  src/styles/webfonts.css                  위 두 서체의 @font-face (생성 파일, 직접 고치지 않는다)

라이선스
  두 서체 모두 SIL OFL 1.1 (public/fonts/OFL-*.txt). IBM Plex는 "Plex"가 예약 이름(Reserved Font Name)이라
  직접 줄인 서브셋은 이름을 "Tasting KR"로 바꾼다. Google이 배포한 조각은 고치지 않고 원래 이름 그대로 둔다

검사
  src/styles/webfonts.test.ts가 콘텐츠의 글자가 서브셋 범위에 모두 있는지 확인한다. 실패하면 이 스크립트를 다시 돌린다
"""

import argparse
import glob
import json
import os
import re
import sys
import urllib.request

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
CACHE = os.path.join(ROOT, "scripts", "fonts", ".cache")
OUT = os.path.join(ROOT, "public", "fonts")
SLICE_DIR = os.path.join(OUT, "plex-kr")
CSS_OUT = os.path.join(ROOT, "src", "styles", "webfonts.css")

# 지금 화면이 받던 것과 같은 Google Fonts 요청. 모바일 UA로 받아야 모바일 기기가 받던 파일(힌팅 없음)이 온다
GOOGLE_CSS = (
    "https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wdth,wght@85..90,300..500"
    "&family=IBM+Plex+Sans+KR:wght@200;300;400;500&display=swap"
)
MOBILE_UA = (
    "Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Mobile Safari/537.36"
)
# IBM Plex Sans KR 원본 TTF (Google Fonts 조각과 윤곽이 같음을 2026-12-01 확인). 커밋을 고정해 다시 만들어도 같은 결과
GF_REPO = "https://raw.githubusercontent.com/google/fonts/3be84ecb1cb6f259e6766badc72d86fcb28f5232/ofl"
PLEX_TTF = {
    200: "IBMPlexSansKR-ExtraLight.ttf",
    300: "IBMPlexSansKR-Light.ttf",
    400: "IBMPlexSansKR-Regular.ttf",
    500: "IBMPlexSansKR-Medium.ttf",
}
SLICE_WEIGHTS = (300, 400, 500)


def r(a, b):
    return set(range(a, b + 1))


ASCII = r(0x20, 0x7E)
# 문장 부호: NBSP ° · × – — ‘ ’ “ ” …
PUNCT = {0xA0, 0xB0, 0xB7, 0xD7, 0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2026}
ARROWS = {0x2190, 0x2192, 0x2197}  # ← → ↗: Arrow.tsx가 font-ko 300으로 그린다 (DESIGN.md 5.11). 300에만 넣는다
CIRCLED = r(0x2460, 0x2473)  # ①~⑳
JAMO = r(0x3131, 0x318E)  # 한글 호환 자모: 입력 중 조합 상태
# 코드가 만드는 한글: Intl 날짜(formatEventDay의 "12월 8일")와 앞으로 쓸 수 있는 요일, 오전/오후
CODE_TEXT = {ord(c) for c in "월일화수목금토요오전후"}
MARK = {0x20} | r(0x30, 0x39) | r(0x41, 0x5A) | CIRCLED


def fetch(url, path):
    if os.path.exists(path):
        return path
    os.makedirs(os.path.dirname(path), exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": MOBILE_UA})
    with urllib.request.urlopen(req) as res, open(path + ".part", "wb") as f:
        f.write(res.read())
    os.replace(path + ".part", path)
    return path


def google_faces():
    css = open(fetch(GOOGLE_CSS, os.path.join(CACHE, "google.css")), encoding="utf-8").read()
    faces = []
    for block in re.findall(r"@font-face\s*{(.*?)}", css, re.S):
        faces.append(
            {
                "family": re.search(r"font-family: '([^']+)'", block).group(1),
                "weight": re.search(r"font-weight: ([^;]+);", block).group(1),
                "url": re.search(r"url\(([^)]+)\)", block).group(1),
                "range": re.search(r"unicode-range: ([^;]+);", block).group(1),
            }
        )
    return faces, css


def content_chars():
    chars = set()
    for path in sorted(glob.glob(os.path.join(ROOT, "src", "content", "**", "*.json"), recursive=True)):
        def walk(v):
            if isinstance(v, str):
                chars.update(ord(c) for c in v)
            elif isinstance(v, list):
                for x in v:
                    walk(x)
            elif isinstance(v, dict):
                for x in v.values():
                    walk(x)

        walk(json.load(open(path, encoding="utf-8")))
    return {c for c in chars if c >= 0x20}


def unicode_range(cps):
    cps = sorted(cps)
    parts, i = [], 0
    while i < len(cps):
        j = i
        while j + 1 < len(cps) and cps[j + 1] == cps[j] + 1:
            j += 1
        parts.append("U+%X" % cps[i] if i == j else "U+%X-%X" % (cps[i], cps[j]))
        i = j + 1
    return ", ".join(parts)


def subset_font(font, unicodes, keep_all_features=False):
    opts = subset.Options()
    opts.hinting = False
    opts.drop_tables += ["DSIG", "VDMX"]
    opts.name_IDs = ["*"]
    opts.name_languages = ["*"]
    if keep_all_features:
        opts.layout_features = ["*"]
    s = subset.Subsetter(opts)
    s.populate(unicodes=unicodes)
    s.subset(font)
    return set(font.getBestCmap())


def rename(font, weight):
    # OFL 예약 이름 "Plex"를 쓰지 않는다. 저작권(0), 상표(7), 라이선스(13, 14) 줄은 그대로 둔다
    style = {200: "ExtraLight", 300: "Light", 400: "Regular", 500: "Medium"}[weight]
    names = {
        1: "Tasting KR %s" % style if weight != 400 else "Tasting KR",
        2: "Regular",
        3: "TastingKR-%s;1.001" % style,
        4: "Tasting KR %s" % style,
        6: "TastingKR-%s" % style,
        10: "Subset of IBM Plex Sans KR (SIL OFL 1.1) for the VANAPLACE tasting notes page",
        16: "Tasting KR",
        17: style,
    }
    name = font["name"]
    name.names = [n for n in name.names if n.nameID not in names]
    for nid, text in names.items():
        name.setName(text, nid, 3, 1, 0x409)


def save_woff2(font, path):
    font.flavor = "woff2"
    font.save(path)
    return os.path.getsize(path)


def build_bricolage(faces, chars):
    latin = next(f for f in faces if f["family"] == "Bricolage Grotesque" and "U+0000-00FF" in f["range"])
    src = TTFont(fetch(latin["url"], os.path.join(CACHE, "bricolage-latin.woff2")), recalcTimestamp=False)
    font = instancer.instantiateVariableFont(src, {"wdth": (85, 90), "wght": (300, 500)})
    base_cmap = set(font.getBestCmap())
    extra = {c for c in chars if c > 0x7E and not 0xAC00 <= c <= 0xD7A3}
    want = ASCII | PUNCT | (extra & base_cmap)
    got = subset_font(font, want, keep_all_features=True)
    size = save_woff2(font, os.path.join(OUT, "bricolage-grotesque.woff2"))
    return got, size


def build_tasting(weight, unicodes):
    font = TTFont(fetch("%s/ibmplexsanskr/%s" % (GF_REPO, PLEX_TTF[weight]), os.path.join(CACHE, PLEX_TTF[weight])), recalcTimestamp=False)
    missing = unicodes - set(font.getBestCmap())
    got = subset_font(font, unicodes)
    rename(font, weight)
    size = save_woff2(font, os.path.join(OUT, "tasting-kr-%d.woff2" % weight))
    return got, size, missing


def visible_range(text):
    # 제어 문자(U+0~1F)는 글리프가 없는데 Google 범위에 U+D가 들어 있어, 화면의 줄바꿈 하나 때문에 조각을 받는다. 빼고 쓴다
    out = []
    for part in text.replace(" ", "").split(","):
        a, _, b = part[2:].partition("-")
        lo, hi = int(a, 16), int(b or a, 16)
        lo = max(lo, 0x20)
        if lo <= hi:
            out.append("U+%x" % lo if lo == hi else "U+%x-%x" % (lo, hi))
    return ",".join(out)


def build_slices(faces):
    os.makedirs(SLICE_DIR, exist_ok=True)
    for old in glob.glob(os.path.join(SLICE_DIR, "*.woff2")):
        os.remove(old)
    by_weight = {w: [f for f in faces if f["family"] == "IBM Plex Sans KR" and f["weight"] == str(w)] for w in SLICE_WEIGHTS}
    count = len(by_weight[400])
    assert all(len(v) == count for v in by_weight.values())
    total = 0
    rules = []
    # 같은 조각의 굵기 3개를 붙여 써서 gzip이 반복되는 unicode-range를 압축하게 한다
    for i in range(count):
        for w in SLICE_WEIGHTS:
            face = by_weight[w][i]
            name = "plex-kr-%d-%02d.woff2" % (w, i)
            path = fetch(face["url"], os.path.join(CACHE, "plex-kr", name))
            data = open(path, "rb").read()
            open(os.path.join(SLICE_DIR, name), "wb").write(data)
            total += len(data)
            rules.append(
                '@font-face{font-family:"IBM Plex Sans KR";font-style:normal;font-weight:%d;font-display:swap;'
                'src:url(%s)format("woff2");unicode-range:%s}' % (w, name, visible_range(face["range"]))
            )
    header = (
        "/* IBM Plex Sans KR 대체 조각 (DESIGN.md 3.1). scripts/fonts/build-fonts.py --slices가 만든 파일, 직접 고치지 않는다\n"
        "   Google Fonts의 unicode-range 조각을 고치지 않고 복사했다. SIL OFL 1.1, ../OFL-IBM-Plex-Sans-KR.txt */\n"
    )
    open(os.path.join(SLICE_DIR, "plex-kr.css"), "w", encoding="utf-8").write(header + "\n".join(rules) + "\n")
    return count * len(SLICE_WEIGHTS), total


def copy_licenses():
    for family, dest in (("ibmplexsanskr", "OFL-IBM-Plex-Sans-KR.txt"), ("bricolagegrotesque", "OFL-Bricolage-Grotesque.txt")):
        src = fetch("%s/%s/OFL.txt" % (GF_REPO, family), os.path.join(CACHE, "%s-OFL.txt" % family))
        open(os.path.join(OUT, dest), "wb").write(open(src, "rb").read())


def face_css(family, weight, file, cps, stretch=None):
    lines = [
        "@font-face {",
        '  font-family: "%s";' % family,
        "  font-style: normal;",
        "  font-weight: %s;" % weight,
    ]
    if stretch:
        lines.append("  font-stretch: %s;" % stretch)
    lines += [
        "  font-display: swap;",
        '  src: url("/fonts/%s") format("woff2");' % file,
        "  unicode-range: %s;" % unicode_range(cps),
        "}",
    ]
    return "\n".join(lines)


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--slices", action="store_true", help="IBM Plex Sans KR 대체 조각도 다시 만든다")
    args = ap.parse_args()

    os.makedirs(OUT, exist_ok=True)
    faces, _ = google_faces()
    chars = content_chars()
    hangul = {c for c in chars if 0xAC00 <= c <= 0xD7A3}

    brico_cps, brico_size = build_bricolage(faces, chars)
    print("bricolage-grotesque.woff2 %.1fKB, %d자" % (brico_size / 1024, len(brico_cps)))

    ui = ASCII | PUNCT | CIRCLED | CODE_TEXT | chars
    blocks = [face_css("Bricolage Grotesque", "300 500", "bricolage-grotesque.woff2", brico_cps, "85% 90%")]
    problems = []
    for weight in (200, 300, 400, 500):
        want = MARK if weight == 200 else ui | {300: ARROWS, 400: JAMO}.get(weight, set())
        cps, size, missing = build_tasting(weight, want)
        if missing - {0xA0}:
            problems.append("IBM Plex Sans KR %d에 없는 글자: %s" % (weight, "".join(chr(c) for c in sorted(missing))))
        blocks.append(face_css("Tasting KR", weight, "tasting-kr-%d.woff2" % weight, cps))
        print("tasting-kr-%d.woff2 %.1fKB, %d자" % (weight, size / 1024, len(cps)))
    print("콘텐츠 한글 %d자" % len(hangul))

    header = """/* =========================================================
   웹폰트 (DESIGN.md 3.1). 생성 파일: 직접 고치지 않는다
   python3 scripts/fonts/build-fonts.py 로 다시 만든다 (회차 콘텐츠를 바꾼 뒤)
   - Bricolage Grotesque: 영문, 숫자. wdth 85~90, wght 300~500 가변
   - Tasting KR: IBM Plex Sans KR을 화면 문구 글자로 줄인 서브셋 (OFL 예약 이름 때문에 이름만 바꿈)
     서브셋에 없는 글자는 다음 스택인 "IBM Plex Sans KR"(public/fonts/plex-kr/plex-kr.css, load 뒤 붙임)이 같은 모양으로 그린다
   - 경로 /fonts/는 public/ 기준이고 빌드할 때 Vite가 base(/olive-tasting/)를 붙인다
   ========================================================= */
"""
    open(CSS_OUT, "w", encoding="utf-8").write(header + "\n" + "\n\n".join(blocks) + "\n")

    copy_licenses()
    if args.slices:
        n, total = build_slices(faces)
        print("plex-kr/ 조각 %d개, %.0fKB" % (n, total / 1024))

    for p in problems:
        print("주의:", p, file=sys.stderr)


if __name__ == "__main__":
    main()
