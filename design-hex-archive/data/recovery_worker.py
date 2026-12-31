"""温和续采：单并发，遇到官方 WAF 的 501 就冷却后再试，已完成条目永不重采。"""
import json
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
REC = ROOT / "recovery" / "augments"
BASE = "https://mlol.qt.qq.com/go/battle_info/odp_proxy/"
DATE = "20261223"
HEAD = {"Referer": "https://101.qq.com/", "User-Agent": "Mozilla/5.0"}


class WAFBlocked(Exception):
    pass


def req(ep, params):
    url = BASE + ep + "?" + urllib.parse.urlencode({"version_id": "16.24", **params})
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=HEAD), timeout=15) as r:
            text = r.read().decode("utf8")
            if r.status != 200 or text.lstrip().startswith("<!DOCTYPE"):
                raise WAFBlocked(ep)
            body = json.loads(text)
    except urllib.error.HTTPError as exc:
        if exc.code in (501, 502, 503):
            raise WAFBlocked("%s %s" % (exc.code, ep))
        raise
    if body.get("code") != 0:
        raise RuntimeError(body.get("message") or body.get("msg") or ep)
    d = body.get("data") or {}
    v = d.get("result") or next(iter((d.get("_fieldValues") or {}).values()), "")
    obj = json.loads(v) if isinstance(v, str) and v else v
    if obj and obj.get("dtstatdate") != DATE:
        raise RuntimeError("统计日期变化: %s" % obj.get("dtstatdate"))
    return obj or {}


def main():
    d = json.loads((ROOT.parent / "data.js").read_text("utf8").split("=", 1)[1].strip().rstrip(";"))
    ids = [int(a["id"]) for a in d["augments"]]
    started = time.time()
    saved_now = 0
    while True:
        pending = [i for i in ids if not (REC / ("%d.json" % i)).exists()]
        print("remaining", len(pending), "elapsed", round(time.time() - started), flush=True)
        if not pending or time.time() - started > 1800:
            print("STOP remaining", len(pending), "saved this run", saved_now, flush=True)
            return
        blocked = False
        for aid in pending:
            try:
                fit = req("hex_station_augment_hero_perf", {"augmentid": aid, "gain_filter": 0, "sort_metric": 1, "sort_order": 2})
            except WAFBlocked as exc:
                print("WAF pause at", aid, str(exc), flush=True)
                blocked = True
                break
            except Exception as exc:
                print("retry other error", aid, str(exc)[:120], flush=True)
                time.sleep(1)
                blocked = True
                break
            payload = {"augmentId": aid, "dataDate": DATE, "fit": fit}
            tmp = REC / ("%d.tmp" % aid)
            tmp.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), "utf8")
            tmp.replace(REC / ("%d.json" % aid))
            saved_now += 1
            if saved_now % 5 == 0:
                print("saved", saved_now, "latest", aid, "fit rows", len(fit.get("datadetails", "").split("#")), "elapsed", round(time.time() - started), flush=True)
            time.sleep(1.05)
        if blocked:
            time.sleep(60)


if __name__ == "__main__":
    main()
