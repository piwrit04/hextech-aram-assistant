"""补齐详情使用的腾讯官方图标；图片只从 game.gtimg.cn 拉取并落本地。"""
import json
import re
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HEADERS = {"User-Agent": "Mozilla/5.0", "Referer": "https://101.qq.com/"}


def get(url, timeout=15):
    return urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=timeout).read()


def main():
    d = json.loads((ROOT / "data.js").read_text("utf-8").split("=", 1)[1].strip().rstrip(";"))
    jobs = {}
    # 英雄头像（腾讯英雄列表使用英文别名作为图片名）
    raw_heroes = (ROOT.parent / "design-backup/data/hero_list.js").read_text("utf-8")
    hero_master = json.loads(re.sub(r"^var\s+hero\s*=\s*", "", raw_heroes).rstrip(";\n "))
    aliases = {int(h["heroId"]): h["alias"] for h in hero_master["hero"]}
    for h in d["heroes"]:
        dest = ROOT / "assets/champ" / (str(h["id"]) + ".png")
        if not (dest.exists() and dest.stat().st_size > 500):
            jobs[("champ", str(h["id"]))] = dest, "https://game.gtimg.cn/images/lol/act/img/champion/%s.png" % aliases[int(h["id"])]
    # 装备图标
    master = json.loads(get("https://game.gtimg.cn/images/lol/act/img/js/items/items.js", 25)).get("items", [])
    item_icons = {}
    for item in master:
        if item.get("itemId") and item.get("iconPath"):
            item_icons[int(item["itemId"])] = item["iconPath"]
    used_items = set()
    for e in d["heroExtras"].values():
        for row in (e.get("cores") or []) + (e.get("starting") or []):
            used_items.update(int(it["id"]) for it in row.get("items", []) if str(it.get("id", "")).isdigit())
        used_items.update(int(it["id"]) for it in (e.get("items") or []) + (e.get("shoes") or []) if str(it.get("id", "")).isdigit())
    for iid in sorted(used_items):
        dest = ROOT / "assets/item" / (str(iid) + ".png")
        if not (dest.exists() and dest.stat().st_size > 500):
            url = item_icons.get(iid)
            if url:
                jobs[("item", str(iid))] = dest, url
    # 召唤师技能
    spell_data = json.loads((ROOT.parent / "design-backup/data/dd_spells.json").read_text("utf-8"))["data"]
    alias = {int(v["key"]): k for k, v in spell_data.items() if str(v.get("key", "")).isdigit()}
    used_spells = set()
    for e in d["heroExtras"].values():
        for row in e.get("spells") or []:
            used_spells.update(int(s["id"]) for s in row.get("spells", []))
    for sid in sorted(used_spells):
        a = alias.get(sid)
        dest = ROOT / "assets/spell" / ((a + ".png") if a else (str(sid) + ".png"))
        if a and not (dest.exists() and dest.stat().st_size > 500):
            jobs[("spell", str(sid))] = dest, "https://game.gtimg.cn/images/lol/act/img/spell/%s.png" % a

    done, failed = 0, []

    def fetch_one(key, spec):
        dest, url = spec
        try:
            data = get(url)
            if len(data) < 300 or data.lstrip().startswith(b"<"):
                raise ValueError("not an image (%s bytes)" % len(data))
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(data)
            return key, None
        except Exception as exc:
            return key, str(exc)[:120]

    print("icons to download", len(jobs), flush=True)
    with ThreadPoolExecutor(max_workers=6) as pool:
        for fut in as_completed([pool.submit(fetch_one, k, v) for k, v in jobs.items()]):
            k, err = fut.result()
            if err:
                failed.append((k, err))
            else:
                done += 1
    print("downloaded", done, "failed", len(failed), failed[:15], flush=True)
    # 将官方图片可用性写回数据标记（只修改 *_hasIcon）
    for h in d["heroes"]:
        p = ROOT / "assets/champ" / (str(h["id"]) + ".png")
        h["hasIcon"] = p.exists() and p.stat().st_size > 500
    for a in d["augments"]:
        p = ROOT / "assets/aug" / (str(a["id"]) + ".png")
        a["hasIcon"] = p.exists() and p.stat().st_size > 500
    for e in d["heroExtras"].values():
        for aug in e.get("augments") or []:
            p = ROOT / "assets/aug" / (str(aug["id"]) + ".png")
            aug["hasIcon"] = p.exists() and p.stat().st_size > 500
        for row in (e.get("cores") or []) + (e.get("starting") or []):
            for it in row.get("items") or []:
                p = ROOT / "assets/item" / (str(it["id"]) + ".png")
                it["hasIcon"] = p.exists() and p.stat().st_size > 500
        for it in (e.get("items") or []) + (e.get("shoes") or []):
            p = ROOT / "assets/item" / (str(it["id"]) + ".png")
            it["hasIcon"] = p.exists() and p.stat().st_size > 500
        for row in e.get("spells") or []:
            for sp in row.get("spells") or []:
                a = alias.get(int(sp["id"]))
                p = ROOT / "assets/spell" / ((a + ".png") if a else (str(sp["id"]) + ".png"))
                sp["hasIcon"] = p.exists() and p.stat().st_size > 500
                if a:
                    sp["iconAlias"] = a
    tmp = ROOT / "data.js.next"
    tmp.write_text("window.HEX_DATA = " + json.dumps(d, ensure_ascii=False, separators=(",", ":")) + ";\n", "utf-8")
    tmp.replace(ROOT / "data.js")
    print("data updated", flush=True)


if __name__ == "__main__":
    main()
