"""合并已核验的101海克斯适配英雄官方详情（只替换已经成功落盘的条目）。"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REC = ROOT / "data" / "recovery" / "augments"


def main():
    raw = (ROOT / "data.js").read_text("utf-8").split("=", 1)[1].strip().rstrip(";")
    d = json.loads(raw)
    date = d["meta"]["date"].replace("-", "")
    updated = 0
    hero_ids = {int(h["id"]) for h in d["heroes"]}
    for path in sorted(REC.glob("*.json")):
        try:
            payload = json.loads(path.read_text("utf-8"))
            aid = int(payload["augmentId"])
            fit = payload["fit"]
            if fit.get("dtstatdate") != date:
                continue
            heroes = []
            for line in fit.get("datadetails", "").split("#"):
                fields = line.split("_")
                if len(fields) != 9:
                    continue
                try:
                    hid, rank, reliable, delta, wr, base_wr, pick, games, fit_type = fields
                    hid = int(hid)
                    if hid not in hero_ids:
                        continue
                    heroes.append({"id": hid, "rank": int(rank), "wr": float(wr), "delta": float(delta), "pick": float(pick), "games": int(float(games)), "baseWr": float(base_wr), "reliable": float(reliable), "fit": int(fit_type)})
                except ValueError:
                    continue
            if not heroes:
                continue
            d["augmentExtras"][str(aid)] = {"heroes": heroes, "sourceDate": date, "completePairDetail": True}
            updated += 1
        except Exception as exc:
            print("skip invalid checkpoint", path.name, str(exc)[:80])
    d["meta"]["heroCount"] = len(d["heroes"])
    d["meta"]["augmentCount"] = len(d["augments"])
    tmp = ROOT / "data.js.next"
    tmp.write_text("window.HEX_DATA = " + json.dumps(d, ensure_ascii=False, separators=(",", ":")) + ";\n", "utf-8")
    tmp.replace(ROOT / "data.js")
    full = sum(1 for x in d["augmentExtras"].values() if x.get("completePairDetail"))
    pairs = sum(len(x.get("heroes") or []) for x in d["augmentExtras"].values())
    print("official full augment details", full, "/", len(d["augments"]), "pair rows", pairs)


if __name__ == "__main__":
    main()
