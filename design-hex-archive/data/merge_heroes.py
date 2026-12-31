"""将101官方英雄详情原始响应合并进本地展示数据（12月23日国服样本）。"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REC = ROOT / "data" / "recovery" / "heroes"
KEYMAP = {"1": "Q", "2": "W", "3": "E", "4": "R", "Q": "Q", "W": "W", "E": "E", "R": "R"}


def read_main():
    raw = (ROOT / "data.js").read_text("utf-8").split("=", 1)[1].strip().rstrip(";")
    return json.loads(raw)


def write_main(data):
    tmp = ROOT / "data.js.next"
    tmp.write_text("window.HEX_DATA = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n", "utf-8")
    tmp.replace(ROOT / "data.js")


def main():
    d = read_main()
    date = d["meta"]["date"].replace("-", "")
    inventory = json.loads((ROOT.parent / "design-backup/data/items.js").read_text("utf-8"))["items"]
    items = {}
    for entry in inventory:
        i = str(entry.get("itemId", ""))
        if i.isdigit():
            icon = ROOT / "assets/item" / ("%s.png" % i)
            items[int(i)] = {"id": int(i), "name": entry.get("name") or ("装备 %s" % i), "hasIcon": icon.exists() and icon.stat().st_size > 500}
    # 若官方主数据已提供图标或更新名称，以已同步的图标存在性为准
    count = {"overview": 0, "starting": 0, "skills": 0}
    for hero in d["heroes"]:
        hid = int(hero["id"])
        path = REC / ("%d.json" % hid)
        if not path.exists():
            continue
        payload = json.loads(path.read_text("utf-8"))
        assert payload.get("dataDate") == date and payload["overview"].get("dtstatdate") == date and payload["fuwen"].get("dtstatdate") == date
        fields = payload["overview"]["datadetails"].split("_")
        if len(fields) == 7:
            ident, tier, wr, wins, pick, games, rank = fields
            assert int(ident) == hid
            hero.update(tier=tier, wr=float(wr), wins=int(wins), pick=float(pick), games=int(games), rank=int(rank))
            count["overview"] += 1
        extra = d["heroExtras"].setdefault(str(hid), {})
        # 出门装备
        starting = []
        for line in (payload["fuwen"].get("itemout") or "").split("#"):
            parts = line.split("$")
            if len(parts) != 3:
                continue
            ids = [int(x) for x in parts[0].split(",") if x.isdigit() and int(x) > 0]
            if not ids:
                continue
            try:
                pick, wr = float(parts[1]) * 100, float(parts[2]) * 100
            except ValueError:
                continue
            starting.append({"items": [items.get(i, {"id": i, "name": "装备 %s" % i, "hasIcon": False}) for i in ids], "pick": round(pick, 2), "wr": round(wr, 2)})
        starting.sort(key=lambda row: row["pick"], reverse=True)
        extra["starting"] = starting
        if starting:
            count["starting"] += 1
        # 该英雄整体技能加点
        plans = []
        for plan_key, plan in (payload["fuwen"].get("skill_json") or {}).items():
            priority = [KEYMAP.get(x, x) for x in (plan.get("qwe") or "").split("&") if x]
            if not priority:
                continue
            try:
                wr, pick = float(plan.get("qwe_w")) / 100, float(plan.get("qwe_s")) / 100
            except (TypeError, ValueError):
                wr, pick = None, None
            sequences = []
            for seq_key, seq in sorted((plan.get("sks") or {}).items(), key=lambda pair: int(pair[0]) if str(pair[0]).isdigit() else 99):
                codes = [KEYMAP.get(x, x) for x in (seq.get("sk") or "").split("&") if x]
                if not codes:
                    continue
                try:
                    sw, sp = float(seq.get("sk_w")) / 100, float(seq.get("sk_s")) / 100
                except (TypeError, ValueError):
                    sw, sp = None, None
                sequences.append({"sequence": codes, "wr": sw, "pick": sp})
            if sequences:
                chosen = max(sequences, key=lambda s: s.get("pick") or 0) if any(s.get("pick") is not None for s in sequences) else sequences[0]
                plans.append({"priority": priority, "sequence": chosen["sequence"], "wr": wr, "pick": pick})
        plans.sort(key=lambda p: p.get("pick") or 0, reverse=True)
        extra["skills"] = plans
        if plans:
            count["skills"] += 1
        extra["date"] = date
        for row in extra.get("cores") or []:
            for it in row.get("items") or []:
                p = ROOT / "assets/item" / ("%s.png" % it["id"])
                it["hasIcon"] = p.exists() and p.stat().st_size > 500
        for it in (extra.get("items") or []) + (extra.get("shoes") or []):
            p = ROOT / "assets/item" / ("%s.png" % it["id"])
            it["hasIcon"] = p.exists() and p.stat().st_size > 500
    d["heroes"].sort(key=lambda h: h.get("rank") or 999)
    d["meta"]["heroCount"] = len(d["heroes"])
    d["meta"]["augmentCount"] = len(d["augments"])
    write_main(d)
    print("hero merge", count, "of", len(d["heroes"]))


if __name__ == "__main__":
    main()
