"""保存 101 当前国服海克斯大乱斗的官方原始响应，可断点续采。
只写 design-hex-archive/data/recovery；不推算缺失指标。
"""
import json
import sys
import threading
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(__file__).resolve().parent / "recovery"
BASE = "https://mlol.qt.qq.com/go/battle_info/odp_proxy/"
VERSION = "16.24"
DATE = "20261223"
HEADERS = {"Referer": "https://101.qq.com/", "User-Agent": "Mozilla/5.0"}
LOCK = threading.Lock()
STATE = {"requests": 0, "retries": 0, "failed": 0}


def fetch(ep, params):
    query = urllib.parse.urlencode({"version_id": VERSION, **params})
    url = BASE + ep + "?" + query
    wait = [4, 10, 24, 45]
    last = None
    for attempt in range(len(wait) + 1):
        try:
            with LOCK:
                STATE["requests"] += 1
            with urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=18) as res:
                body = json.loads(res.read().decode("utf-8"))
            if body.get("code") != 0:
                raise ValueError(str(body.get("message") or body.get("msg") or "code"))
            data = body.get("data") or {}
            text = data.get("result")
            if not text:
                text = next(iter((data.get("_fieldValues") or {}).values()), "")
            result = json.loads(text) if isinstance(text, str) else text
            if not result:
                return {}
            if result.get("dtstatdate") != DATE:
                raise ValueError("unexpected statistics date: %s" % result.get("dtstatdate"))
            return result
        except Exception as exc:
            last = exc
            if attempt < len(wait):
                with LOCK:
                    STATE["retries"] += 1
                time.sleep(wait[attempt])
    raise RuntimeError("%s %s: %s" % (ep, params, last))


def decode_fuwen(result):
    if not result:
        return {"dtstatdate": "", "itemout": "", "skill_json": {}}
    payload = dict(result)
    try:
        payload["skill_json"] = json.loads(payload.get("skill_json") or "{}")
    except Exception:
        payload["skill_json"] = {}
    return payload


def hero_job(hero_id):
    dest = ROOT / "heroes" / (str(hero_id) + ".json")
    if dest.exists():
        try:
            old = json.loads(dest.read_text("utf-8"))
            if old.get("overview", {}).get("dtstatdate") == DATE and old.get("fuwen", {}).get("dtstatdate") == DATE:
                return hero_id, "cached"
        except Exception:
            pass
    overview = fetch("hex_station_hero_overview", {"championid": hero_id})
    fuwen = decode_fuwen(fetch("fuwen_hero_rank", {"championid": hero_id}))
    payload = {"heroId": hero_id, "dataDate": DATE, "overview": overview, "fuwen": fuwen}
    tmp = dest.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), "utf-8")
    tmp.replace(dest)
    time.sleep(0.12)
    return hero_id, "saved"


def augment_job(augment_id):
    dest = ROOT / "augments" / (str(augment_id) + ".json")
    if dest.exists():
        try:
            old = json.loads(dest.read_text("utf-8"))
            if old.get("fit", {}).get("dtstatdate") == DATE and old.get("timing", {}).get("dtstatdate") == DATE:
                return augment_id, "cached"
        except Exception:
            pass
    fit = fetch("hex_station_augment_hero_perf", {"augmentid": augment_id, "gain_filter": 0, "sort_metric": 1, "sort_order": 2})
    timing = fetch("hex_station_augment_pick_timing", {"augmentid": augment_id, "sort_metric": 1, "sort_order": 2})
    payload = {"augmentId": augment_id, "dataDate": DATE, "fit": fit, "timing": timing}
    tmp = dest.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), "utf-8")
    tmp.replace(dest)
    time.sleep(0.12)
    return augment_id, "saved"


def main():
    phase = sys.argv[1] if len(sys.argv) > 1 else "heroes"
    (ROOT / "heroes").mkdir(parents=True, exist_ok=True)
    (ROOT / "augments").mkdir(parents=True, exist_ok=True)
    data = json.loads((Path(__file__).resolve().parent.parent / "data.js").read_text("utf-8").split("=", 1)[1].strip().rstrip(";"))
    if phase == "heroes":
        ids = [h["id"] for h in data["heroes"]]
        job = hero_job
    else:
        ids = [int(a["id"]) for a in data["augments"]]
        job = augment_job
    if len(sys.argv) > 3:
        start, end = int(sys.argv[2]), int(sys.argv[3])
        ids = ids[start:end]
    done = failed = 0
    started = time.time()
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = {pool.submit(job, i): i for i in ids}
        for fut in as_completed(futures):
            i = futures[fut]
            try:
                _, status = fut.result()
                done += 1
                if done % 12 == 0 or done == len(ids):
                    print(phase, done, "/", len(ids), "failed", failed, "requests", STATE["requests"], "retries", STATE["retries"], "seconds", round(time.time() - started), flush=True)
            except Exception as exc:
                failed += 1
                print("FAILED", phase, i, str(exc)[:220], flush=True)
    print("DONE", phase, "success", done, "failed", failed, "requests", STATE["requests"], "retries", STATE["retries"], "seconds", round(time.time() - started), flush=True)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
