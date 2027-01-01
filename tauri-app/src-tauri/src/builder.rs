// 从已落盘的 staging 快照组装新数据集，并把校验结果独立读回一次。
// 所有字段口径与 0.2.0 的 convert-data.mjs 对齐（英雄/海克斯/详情/攻略索引）。

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;

use serde_json::{json, Map, Value};

use crate::bundled::{BUNDLED_AUG, BUNDLED_CHAMP, BUNDLED_ITEM, BUNDLED_SPELL};
use crate::updater::LatestSnapshot;

pub struct BuildError {
    pub message: String,
}

impl BuildError {
    fn new(message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
        }
    }
}

pub struct IconJob {
    pub kind: &'static str,
    pub file: String,
    pub url: Option<String>,
    pub label: String,
}

pub struct Prepared {
    pub rankings: Value,
    pub guides: Value,
    pub hero_extras: Vec<(u32, Value)>,
    pub augment_extras: Vec<(u32, Value)>,
    pub icon_jobs: Vec<IconJob>,
    pub top_hero: Value,
    pub top_aug: Value,
}

pub struct ValidationResult {
    pub errors: Vec<String>,
    pub missing_icons: Vec<Value>,
    pub stats: Value,
}

const ITEM_ICON_BASE: &str = "https://game.gtimg.cn/images/lol/act/img/champion/";
const GUIDE_GROUPS: &[(&str, &str, &str, &[u32])] = &[
    (
        "loop",
        "技能循环",
        "技能冷却与释放节奏发生变化",
        &[2087, 1058, 2123, 1088, 1349],
    ),
    (
        "convert",
        "属性转换",
        "把一项属性转成另一项，或改变属性的收益方式",
        &[3018, 1030, 2018, 1205, 1206],
    ),
    (
        "shape",
        "形态改变",
        "攻击距离或终极技能的使用方式改变",
        &[1004, 1134],
    ),
    (
        "crit",
        "伤害结构",
        "技能伤害的结算方式改变",
        &[1048],
    ),
];

fn round2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}

fn parse_f64(s: &str) -> Option<f64> {
    let t = s.trim();
    if t.is_empty() {
        return None;
    }
    t.parse::<f64>().ok()
}

fn parse_u32(s: &str) -> Option<u32> {
    s.trim().parse::<u32>().ok()
}

fn level_of(rarity: i32) -> &'static str {
    match rarity {
        1 => "silver",
        2 => "gold",
        3 => "prismatic",
        _ => "special",
    }
}

fn code_letter(code: &str) -> &str {
    match code {
        "1" | "Q" => "Q",
        "2" | "W" => "W",
        "3" | "E" => "E",
        "4" | "R" => "R",
        other => other,
    }
}

fn master_obj<'a>(masters: &'a Value, key: &str) -> Option<&'a Map<String, Value>> {
    masters.get(key).and_then(|v| v.as_object())
}

fn master_str<'a>(masters: &'a Value, group: &str, id: &str, field: &str) -> Option<&'a str> {
    master_obj(masters, group)?
        .get(id)?
        .get(field)?
        .as_str()
}

fn item_name_and_icon(masters: &Value, id: u32) -> (String, Option<String>) {
    let key = id.to_string();
    let name = master_str(masters, "items", &key, "name")
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
        .unwrap_or_else(|| format!("装备 {id}"));
    let icon = master_str(masters, "items", &key, "icon")
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string());
    (name, icon)
}

pub fn is_valid_icon_file(path: &Path) -> bool {
    let Ok(meta) = fs::metadata(path) else {
        return false;
    };
    if meta.len() < 300 {
        return false;
    }
    let Ok(bytes) = fs::read(path) else {
        return false;
    };
    bytes.starts_with(&[0x89, b'P', b'N', b'G'])
}

fn icon_file_exists(icons_dir: &Path, kind: &str, file: &str) -> bool {
    is_valid_icon_file(&icons_dir.join(kind).join(format!("{file}.png")))
}

#[derive(Clone)]
struct AugEntry {
    id: u32,
    source_rank: u32,
    reliable: f64,
    wr: f64,
    delta: f64,
    pick: f64,
    sample: f64,
    name: String,
    desc: String,
    level: &'static str,
}

fn parse_augment_rank(raw: &str, masters: &Value) -> Result<Vec<AugEntry>, BuildError> {
    let mut list = Vec::new();
    for line in raw.split('#').map(str::trim).filter(|s| !s.is_empty()) {
        let f: Vec<&str> = line.split('_').collect();
        if f.len() < 8 {
            continue;
        }
        let Some(id) = parse_u32(f[1]) else { continue };
        if id == 0 {
            continue; // 101 原始排行里的 id=0 脏行
        }
        let source_rank = match parse_u32(f[0]) {
            Some(v) => v,
            None => continue,
        };
        let rarity = f[2].trim().parse::<i32>().unwrap_or(-1);
        let reliable = parse_f64(f[3]).unwrap_or(0.0);
        let wr = parse_f64(f[4]).unwrap_or(0.0);
        let delta = parse_f64(f[5]).unwrap_or(0.0);
        let pick = parse_f64(f[6]).unwrap_or(0.0);
        let sample = parse_f64(f[7]).unwrap_or(0.0);
        let key = id.to_string();
        let Some(name) = master_str(masters, "augments", &key, "name").map(str::to_string) else {
            return Err(BuildError::new(format!("海克斯 {id} 缺少官方名称（kiwi_augments.json）")));
        };
        if name.is_empty() {
            return Err(BuildError::new(format!("海克斯 {id} 名称为空")));
        }
        // 官方清单里极少数海克斯（如 2140、2143）没有 tooltip / 描述，与旧数据口径一致使用兜底文案
        const DESC_FALLBACK: &str = "这个海克斯的具体效果以游戏内说明为准。";
        let mut desc = master_str(masters, "augments", &key, "desc")
            .map(str::to_string)
            .unwrap_or_default();
        if desc.trim().is_empty() {
            desc = DESC_FALLBACK.to_string();
        }
        let level = level_of(rarity);
        list.push(AugEntry {
            id,
            source_rank,
            reliable,
            wr,
            delta,
            pick,
            sample,
            name,
            desc,
            level,
        });
    }
    if list.is_empty() {
        return Err(BuildError::new("海克斯排行解析后为空"));
    }
    // 与旧数据一致：详情与排行展示顺序按胜率变化（lift）降序，同值按 101 原始顺序
    list.sort_by(|a, b| {
        b.delta
            .partial_cmp(&a.delta)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then(a.source_rank.cmp(&b.source_rank))
    });
    Ok(list)
}

pub fn parse_hero_ids(raw: &str) -> Vec<u32> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for line in raw.split('#').map(str::trim).filter(|s| !s.is_empty()) {
        let f: Vec<&str> = line.split('_').collect();
        if f.len() < 3 {
            continue;
        }
        if let Some(id) = parse_u32(f[1]) {
            if id > 0 && seen.insert(id) {
                out.push(id);
            }
        }
    }
    out
}

/// 从海克斯排行原始串里取海克斯 id（第 2 段），过滤无效的 id=0。
pub fn parse_augment_ids(raw: &str) -> Vec<u32> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for line in raw.split('#').map(str::trim).filter(|s| !s.is_empty()) {
        let f: Vec<&str> = line.split('_').collect();
        if f.len() < 3 {
            continue;
        }
        if let Some(id) = parse_u32(f[1]) {
            if id > 0 && seen.insert(id) {
                out.push(id);
            }
        }
    }
    out
}

fn skill_plans(fuwen: &Value) -> Vec<Value> {
    let raw = fuwen.get("skill_json");
    let parsed: Value = match raw {
        Some(Value::String(s)) => serde_json::from_str(s).unwrap_or(json!({})),
        Some(v) => v.clone(),
        None => json!({}),
    };
    let Some(obj) = parsed.as_object() else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for plan in obj.values() {
        let qwe = plan.get("qwe").and_then(|v| v.as_str()).unwrap_or("");
        let priority: Vec<&str> = qwe
            .split('&')
            .filter(|s| !s.is_empty())
            .map(code_letter)
            .collect();
        if priority.is_empty() {
            continue;
        }
        let wr = plan
            .get("qwe_w")
            .and_then(|v| v.as_str())
            .and_then(parse_f64)
            .map(|v| round2(v / 100.0))
            .unwrap_or(0.0);
        let pick = plan
            .get("qwe_s")
            .and_then(|v| v.as_str())
            .and_then(parse_f64)
            .map(|v| round2(v / 100.0))
            .unwrap_or(0.0);
        let mut best_seq: Vec<String> = Vec::new();
        let mut best_pick = f64::NEG_INFINITY;
        if let Some(sks) = plan.get("sks").and_then(|v| v.as_object()) {
            let mut keys: Vec<&String> = sks.keys().collect();
            keys.sort_by_key(|k| k.parse::<u32>().unwrap_or(9999));
            for key in keys {
                let seq = &sks[key];
                let sk = seq.get("sk").and_then(|v| v.as_str()).unwrap_or("");
                let codes: Vec<String> = sk
                    .split('&')
                    .filter(|s| !s.is_empty())
                    .map(|s| code_letter(s).to_string())
                    .collect();
                if codes.is_empty() {
                    continue;
                }
                let p = seq
                    .get("sk_s")
                    .and_then(|v| v.as_str())
                    .and_then(parse_f64)
                    .unwrap_or(0.0);
                if p > best_pick {
                    best_pick = p;
                    best_seq = codes;
                }
            }
        }
        if best_seq.is_empty() {
            continue;
        }
        out.push(json!({
            "priority": priority,
            "sequence": best_seq,
            "wr": wr,
            "pick": pick,
        }));
    }
    out.sort_by(|a, b| {
        b["pick"]
            .as_f64()
            .unwrap_or(0.0)
            .partial_cmp(&a["pick"].as_f64().unwrap_or(0.0))
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    out
}

/// 从 staging 组装数据集，并列出需要补齐的图标任务。
pub fn build_prepared(
    latest: &LatestSnapshot,
    masters: &Value,
    hero_ids: &[u32],
    aug_ids: &[u32],
    staging: &Path,
    build_icons_dir: &Path,
) -> Result<Prepared, BuildError> {
    let cur_meta = latest;
    let aug_list = parse_augment_rank(&latest.augment_rank_raw, masters)?;
    let aug_map: HashMap<u32, &AugEntry> = aug_list.iter().map(|a| (a.id, a)).collect();
    let hero_id_set: HashSet<u32> = hero_ids.iter().copied().collect();
    let aug_id_set: HashSet<u32> = aug_ids.iter().copied().collect();

    // ---- 排行榜里的海克斯对象 ----
    let mut augments_json = Vec::with_capacity(aug_list.len());
    for (idx, a) in aug_list.iter().enumerate() {
        augments_json.push(json!({
            "id": a.id,
            "name": a.name,
            "level": a.level,
            "rating": a.reliable,
            "wr": a.wr,
            "delta": a.delta,
            "pick": a.pick,
            "games": a.sample.round() as i64,
            "sourceRank": a.source_rank,
            "hasIcon": true,
            "desc": a.desc,
            "rank": idx + 1,
        }));
    }

    // ---- 排行榜里的英雄对象 + 详情扩展 ----
    let mut hero_rows: Vec<Value> = Vec::with_capacity(hero_ids.len());
    let mut hero_last_rank = 0u32;
    let mut hero_aliases: HashMap<u32, String> = HashMap::new();
    let mut hero_names: HashMap<u32, String> = HashMap::new();
    let mut hero_extras: Vec<(u32, Value)> = Vec::with_capacity(hero_ids.len());
    let mut hero_extra_map: HashMap<u32, Value> = HashMap::new();
    let mut used_items: HashMap<u32, String> = HashMap::new();
    let mut used_spells: HashMap<String, (u32, String)> = HashMap::new();

    for line in latest.hero_rank_raw.split('#').map(str::trim).filter(|s| !s.is_empty()) {
        let f: Vec<&str> = line.split('_').collect();
        if f.len() < 7 {
            continue;
        }
        let Some(hid) = parse_u32(f[1]) else { continue };
        if hid == 0 || !hero_id_set.contains(&hid) {
            continue;
        }
        let rank = parse_u32(f[0]).unwrap_or(0);
        let tier = f[2].to_string();
        let wr = parse_f64(f[3]).unwrap_or(0.0);
        let pick = parse_f64(f[5]).unwrap_or(0.0);
        let mut best_aug = parse_u32(f[6]).unwrap_or(0);

        // 详情快照：拿官方 overview 的 wins / sample，避免自己推算
        let path = staging.join("heroes").join(format!("{hid}.json"));
        let staged = fs::read_to_string(&path)
            .ok()
            .and_then(|s| serde_json::from_str::<Value>(&s).ok())
            .ok_or_else(|| BuildError::new(format!("英雄 {hid} 的详情快照缺失，无法组装")))?;
        let overview = staged.get("overview").cloned().unwrap_or(Value::Null);
        let ov_text = overview
            .get("datadetails")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let ov: Vec<&str> = ov_text.split('_').collect();
        if ov.len() < 7 {
            return Err(BuildError::new(format!("英雄 {hid} 的官方概览字段不完整")));
        }
        let wins = parse_f64(ov[3]).unwrap_or(0.0);
        let sample = parse_f64(ov[5]).unwrap_or(0.0);

        let key = hid.to_string();
        let Some(hname) = master_str(masters, "heroes", &key, "name").map(str::to_string) else {
            return Err(BuildError::new(format!("英雄 {hid} 不在官方英雄清单中")));
        };
        let htitle = master_str(masters, "heroes", &key, "title")
            .unwrap_or("")
            .to_string();
        let alias = master_str(masters, "heroes", &key, "alias")
            .unwrap_or("")
            .to_string();
        let roles = masters
            .get("heroes")
            .and_then(|v| v.get(&key))
            .and_then(|v| v.get("roles"))
            .cloned()
            .unwrap_or(json!([]));
        let magic = masters
            .get("heroes")
            .and_then(|v| v.get(&key))
            .and_then(|v| v.get("magic"))
            .and_then(|v| v.as_u64())
            .unwrap_or(0);
        let attack = masters
            .get("heroes")
            .and_then(|v| v.get(&key))
            .and_then(|v| v.get("attack"))
            .and_then(|v| v.as_u64())
            .unwrap_or(0);
        let defense = masters
            .get("heroes")
            .and_then(|v| v.get(&key))
            .and_then(|v| v.get("defense"))
            .and_then(|v| v.as_u64())
            .unwrap_or(0);
        let difficulty = masters
            .get("heroes")
            .and_then(|v| v.get(&key))
            .and_then(|v| v.get("difficulty"))
            .and_then(|v| v.as_u64())
            .unwrap_or(0);

        let (best_name, best_level) = match aug_map.get(&best_aug) {
            Some(a) if best_aug > 0 => (a.name.clone(), a.level.to_string()),
            _ => {
                best_aug = 0;
                (String::new(), String::new())
            }
        };
        hero_aliases.insert(hid, alias);
        hero_names.insert(hid, hname.clone());

        hero_rows.push(json!({
            "rank": rank,
            "id": hid,
            "name": hname,
            "title": htitle,
            "roles": roles,
            "tier": tier,
            "wr": wr,
            "games": sample.round() as i64,
            "pick": pick,
            "bestAug": best_aug,
            "hasIcon": true,
            "magic": magic,
            "attack": attack,
            "defense": defense,
            "difficulty": difficulty,
            "bestAugName": best_name,
            "bestAugLevel": best_level,
            "bestAugHasIcon": best_aug > 0,
            "wins": wins.round() as i64,
        }));
        if rank > hero_last_rank {
            hero_last_rank = rank;
        }

        // ---- 英雄详情扩展 ----
        let fuwen = staged.get("fuwen").cloned().unwrap_or(Value::Null);
        let shoes_core = staged.get("shoesCore").cloned().unwrap_or(Value::Null);
        let equip = staged.get("equip").cloned().unwrap_or(Value::Null);
        let summoner = staged.get("summoner").cloned().unwrap_or(Value::Null);
        let aug_perf = staged.get("augPerf").cloned().unwrap_or(Value::Null);

        // 推荐海克斯表现（101 hex_hero_augment_performance）
        let mut extra_augments = Vec::new();
        let perf_raw = aug_perf
            .get("data_details")
            .or_else(|| aug_perf.get("datadetails"))
            .and_then(|v| v.as_str())
            .unwrap_or("");
        for l in perf_raw.split('#').map(str::trim).filter(|s| !s.is_empty()) {
            let p: Vec<&str> = l.split('_').collect();
            if p.len() < 10 {
                continue;
            }
            let Some(aid) = parse_u32(p[1]) else { continue };
            if aid == 0 || !aug_id_set.contains(&aid) {
                continue;
            }
            let Some(aentry) = aug_map.get(&aid) else { continue };
            let rarity = p[2].trim().parse::<i32>().unwrap_or(-1);
            let games = parse_f64(p[4]).unwrap_or(0.0);
            let p_wr = parse_f64(p[5]).unwrap_or(0.0);
            let lift = parse_f64(p[6]).unwrap_or(0.0);
            let reliable = p[7].to_string();
            let tier = p[9].to_string();
            extra_augments.push(json!({
                "id": aid,
                "name": aentry.name,
                "hasIcon": true,
                "rank": parse_u32(p[0]).unwrap_or(0),
                "level": level_of(rarity),
                "rarity": rarity,
                "wr": p_wr,
                "delta": lift,
                "pick": Value::Null,
                "games": games.round() as i64,
                "reliable": reliable,
                "tier": tier,
            }));
        }

        // 核心三件套
        let mut cores = Vec::new();
        let triple_raw = shoes_core
            .get("triple_details")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        for l in triple_raw.split('#').map(str::trim).filter(|s| !s.is_empty()) {
            let p: Vec<&str> = l.split('_').collect();
            if p.len() < 6 {
                continue;
            }
            let ids: Vec<u32> = p[0]
                .split(',')
                .filter_map(parse_u32)
                .filter(|id| *id > 0)
                .collect();
            if ids.is_empty() {
                continue;
            }
            let mut items = Vec::new();
            for id in ids {
                let (name, _) = item_name_and_icon(masters, id);
                used_items.entry(id).or_insert_with(|| name.clone());
                items.push(json!({"id": id, "name": name, "hasIcon": true}));
            }
            cores.push(json!({
                "items": items,
                "rank": parse_u32(p[1]).unwrap_or(0),
                "wr": parse_f64(p[2]).unwrap_or(0.0),
                "delta": parse_f64(p[3]).unwrap_or(0.0),
                "pick": parse_f64(p[4]).unwrap_or(0.0),
                "games": parse_f64(p[5]).unwrap_or(0.0).round() as i64,
            }));
        }

        // 鞋子
        let mut shoes = Vec::new();
        let shoes_raw = shoes_core
            .get("shoes_details")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        for l in shoes_raw.split('#').map(str::trim).filter(|s| !s.is_empty()) {
            let p: Vec<&str> = l.split('_').collect();
            if p.len() < 6 {
                continue;
            }
            let Some(id) = parse_u32(p[0]) else { continue };
            if id == 0 {
                continue;
            }
            let (name, _) = item_name_and_icon(masters, id);
            used_items.entry(id).or_insert_with(|| name.clone());
            shoes.push(json!({
                "id": id,
                "name": name,
                "hasIcon": true,
                "wr": parse_f64(p[2]).unwrap_or(0.0),
                "delta": parse_f64(p[3]).unwrap_or(0.0),
                "pick": parse_f64(p[4]).unwrap_or(0.0),
                "games": parse_f64(p[5]).unwrap_or(0.0).round() as i64,
                "rank": parse_u32(p[1]).unwrap_or(0),
            }));
        }

        // 单件装备
        let mut items_rows = Vec::new();
        let equip_raw = equip.get("datadetails").and_then(|v| v.as_str()).unwrap_or("");
        for l in equip_raw.split('#').map(str::trim).filter(|s| !s.is_empty()) {
            let p: Vec<&str> = l.split('_').collect();
            if p.len() < 5 {
                continue;
            }
            let Some(id) = parse_u32(p[0]) else { continue };
            if id == 0 {
                continue;
            }
            let (name, _) = item_name_and_icon(masters, id);
            used_items.entry(id).or_insert_with(|| name.clone());
            items_rows.push(json!({
                "id": id,
                "name": name,
                "hasIcon": true,
                "wr": parse_f64(p[1]).unwrap_or(0.0),
                "delta": 0,
                "pick": parse_f64(p[2]).unwrap_or(0.0),
                "games": parse_f64(p[3]).unwrap_or(0.0).round() as i64,
                "rank": 0,
            }));
        }

        // 出门装备（fuwen itemout）
        let mut starting = Vec::new();
        let itemout = fuwen.get("itemout").and_then(|v| v.as_str()).unwrap_or("");
        for l in itemout.split('#').map(str::trim).filter(|s| !s.is_empty()) {
            let p: Vec<&str> = l.split('$').collect();
            if p.len() != 3 {
                continue;
            }
            let ids: Vec<u32> = p[0]
                .split(',')
                .filter_map(parse_u32)
                .filter(|id| *id > 0)
                .collect();
            if ids.is_empty() {
                continue;
            }
            let (Some(pick), Some(wr)) = (parse_f64(p[1]), parse_f64(p[2])) else {
                continue;
            };
            let mut items = Vec::new();
            for id in ids {
                let (name, _) = item_name_and_icon(masters, id);
                used_items.entry(id).or_insert_with(|| name.clone());
                items.push(json!({"id": id, "name": name, "hasIcon": true}));
            }
            starting.push(json!({
                "items": items,
                "pick": round2(pick * 100.0),
                "wr": round2(wr * 100.0),
            }));
        }
        starting.sort_by(|a, b| {
            b["pick"]
                .as_f64()
                .unwrap_or(0.0)
                .partial_cmp(&a["pick"].as_f64().unwrap_or(0.0))
                .unwrap_or(std::cmp::Ordering::Equal)
        });

        // 技能加点（fuwen skill_json）
        let skills = skill_plans(&fuwen);

        // 召唤师技能（hex_station_hero_summoner_skill）
        let mut spells_rows = Vec::new();
        let summoner_raw = summoner.get("datadetails").and_then(|v| v.as_str()).unwrap_or("");
        for l in summoner_raw.split('#').map(str::trim).filter(|s| !s.is_empty()) {
            let p: Vec<&str> = l.split('_').collect();
            if p.len() < 6 {
                continue;
            }
            let mut spell_list = Vec::new();
            for sid in p[0].split(',').filter_map(parse_u32) {
                let skey = sid.to_string();
                let Some(sname) = master_str(masters, "spells", &skey, "name").map(str::to_string)
                else {
                    continue;
                };
                let alias = master_str(masters, "spells", &skey, "alias")
                    .unwrap_or("")
                    .to_string();
                if alias.is_empty() {
                    continue;
                }
                used_spells
                    .entry(alias.clone())
                    .or_insert_with(|| (sid, sname.clone()));
                spell_list.push(json!({
                    "id": sid,
                    "name": sname,
                    "hasIcon": true,
                    "iconAlias": alias,
                }));
            }
            spells_rows.push(json!({
                "spells": spell_list,
                "rank": parse_u32(p[1]).unwrap_or(0),
                "wr": parse_f64(p[2]).unwrap_or(0.0),
                "delta": parse_f64(p[3]).unwrap_or(0.0),
                "pick": parse_f64(p[4]).unwrap_or(0.0),
                "games": parse_f64(p[5]).unwrap_or(0.0).round() as i64,
            }));
        }

        let extra = json!({
            "augments": extra_augments,
            "cores": cores,
            "shoes": shoes,
            "items": items_rows,
            "skills": skills,
            "starting": starting,
            "spells": spells_rows,
            "date": cur_meta.date_digits,
        });
        hero_extra_map.insert(hid, extra.clone());
        hero_extras.push((hid, extra));
    }

    if hero_rows.is_empty() {
        return Err(BuildError::new("英雄排行解析后为空"));
    }
    hero_rows.sort_by_key(|h| h["rank"].as_u64().unwrap_or(9999));
    hero_extras.sort_by_key(|(id, _)| {
        hero_rows
            .iter()
            .find(|h| h["id"].as_u64() == Some(*id as u64))
            .and_then(|h| h["rank"].as_u64())
            .unwrap_or(9999)
    });

    // ---- 推荐海克斯映射（bestAug 优先，缺失时按详情里排名最靠前的搭配兜底）----
    let mut recommended = Map::new();
    for hero in &hero_rows {
        let hid = hero["id"].as_u64().unwrap_or(0) as u32;
        let mut aug_id = hero["bestAug"].as_u64().unwrap_or(0) as u32;
        if aug_id == 0 || !aug_map.contains_key(&aug_id) {
            let top = hero_extra_map
                .get(&hid)
                .and_then(|e| e.get("augments"))
                .and_then(|v| v.as_array())
                .and_then(|arr| {
                    arr.iter().min_by_key(|p| p["rank"].as_u64().unwrap_or(9999))
                })
                .and_then(|p| p["id"].as_u64())
                .map(|v| v as u32);
            if let Some(id) = top {
                aug_id = id;
                if let Some(h) = hero_extra_map.get(&hid) {
                    let _ = h;
                }
            }
        }
        if aug_id == 0 || !aug_map.contains_key(&aug_id) {
            return Err(BuildError::new(format!(
                "英雄 {hid} 没有可用的推荐海克斯"
            )));
        }
        recommended.insert(hid.to_string(), json!(aug_id));
    }

    // ---- 海克斯适配英雄 ----
    let mut augment_extras: Vec<(u32, Value)> = Vec::with_capacity(aug_list.len());
    for a in &aug_list {
        let path = staging.join("augments").join(format!("{}.json", a.id));
        let staged = fs::read_to_string(&path)
            .ok()
            .and_then(|s| serde_json::from_str::<Value>(&s).ok())
            .ok_or_else(|| BuildError::new(format!("海克斯 {} 的适配快照缺失，无法组装", a.id)))?;
        let fit = staged.get("fit").cloned().unwrap_or(Value::Null);
        let raw = fit.get("datadetails").and_then(|v| v.as_str()).unwrap_or("");
        let mut pairs = Vec::new();
        for l in raw.split('#').map(str::trim).filter(|s| !s.is_empty()) {
            let p: Vec<&str> = l.split('_').collect();
            if p.len() < 9 {
                continue;
            }
            let Some(hid) = parse_u32(p[0]) else { continue };
            if !hero_id_set.contains(&hid) {
                continue;
            }
            let (Some(rank), Some(reliable), Some(delta), Some(wr), Some(base_wr), Some(pick), Some(games), Some(fit_type)) = (
                parse_u32(p[1]),
                parse_f64(p[2]),
                parse_f64(p[3]),
                parse_f64(p[4]),
                parse_f64(p[5]),
                parse_f64(p[6]),
                parse_f64(p[7]),
                p[8].trim().parse::<i32>().ok(),
            ) else {
                continue;
            };
            pairs.push(json!({
                "id": hid,
                "rank": rank,
                "wr": wr,
                "delta": delta,
                "pick": pick,
                "games": games.round() as i64,
                "baseWr": base_wr,
                "reliable": reliable,
                "fit": fit_type,
            }));
        }
        augment_extras.push((a.id, json!({ "heroes": pairs })));
    }

    // ---- 攻略索引（13 篇，分组与旧版一致）----
    let mut hero_guides: Map<String, Value> = Map::new();
    let mut guide_meta: Map<String, Value> = Map::new();
    let mut groups = Vec::new();
    for (key, title, desc, ids) in GUIDE_GROUPS {
        for id in ids.iter() {
            let aid = *id;
            let mut valid_heroes = 0usize;
            if let Some((_, extra)) = augment_extras.iter().find(|(k, _)| *k == aid) {
                if let Some(pairs) = extra.get("heroes").and_then(|v| v.as_array()) {
                    for pair in pairs {
                        let hid = pair["id"].as_u64().unwrap_or(0) as u32;
                        if !hero_id_set.contains(&hid) {
                            continue;
                        }
                        valid_heroes += 1;
                        let entry = hero_guides
                            .entry(hid.to_string())
                            .or_insert_with(|| json!([]));
                        if let Some(arr) = entry.as_array_mut() {
                            if !arr.contains(&json!(aid)) {
                                arr.push(json!(aid));
                            }
                        }
                    }
                }
            }
            guide_meta.insert(
                aid.to_string(),
                json!({"group": key, "heroCount": valid_heroes}),
            );
        }
        groups.push(json!({
            "key": key,
            "title": title,
            "desc": desc,
            "ids": ids,
        }));
    }
    let guides = json!({
        "groups": groups,
        "heroGuides": hero_guides,
        "guides": guide_meta,
    });

    // ---- 图标任务：只补安装包没有的（英雄 / 海克斯 / 装备 / 召唤师技能）----
    let mut jobs: Vec<IconJob> = Vec::new();
    for hero in &hero_rows {
        let hid = hero["id"].as_u64().unwrap_or(0) as u32;
        let file = hid.to_string();
        if !BUNDLED_CHAMP.contains(&hid) && !icon_file_exists(build_icons_dir, "champ", &file) {
            let url = hero_aliases
                .get(&hid)
                .filter(|a| !a.is_empty())
                .map(|a| format!("{ITEM_ICON_BASE}{a}.png"));
            jobs.push(IconJob {
                kind: "champ",
                file,
                url,
                label: hero["name"].as_str().unwrap_or("").to_string(),
            });
        }
    }
    for a in &aug_list {
        let file = a.id.to_string();
        if !BUNDLED_AUG.contains(&a.id) && !icon_file_exists(build_icons_dir, "aug", &file) {
            let url = master_str(masters, "augments", &file, "icon")
                .filter(|s| !s.is_empty())
                .map(|s| s.to_string());
            jobs.push(IconJob {
                kind: "aug",
                file,
                url,
                label: a.name.clone(),
            });
        }
    }
    for (id, name) in &used_items {
        if !BUNDLED_ITEM.contains(id) && !icon_file_exists(build_icons_dir, "item", &id.to_string()) {
            let (_, icon) = item_name_and_icon(masters, *id);
            jobs.push(IconJob {
                kind: "item",
                file: id.to_string(),
                url: icon,
                label: name.clone(),
            });
        }
    }
    for (alias, (sid, name)) in &used_spells {
        if !BUNDLED_SPELL.contains(&alias.as_str())
            && !icon_file_exists(build_icons_dir, "spell", alias)
        {
            let url = master_str(masters, "spells", &sid.to_string(), "icon")
                .filter(|s| !s.is_empty())
                .map(|s| s.to_string());
            jobs.push(IconJob {
                kind: "spell",
                file: alias.clone(),
                url,
                label: name.clone(),
            });
        }
    }

    let meta = json!({
        "patch": cur_meta.patch,
        "date": cur_meta.date_fmt,
        "region": "国服",
        "heroCount": hero_rows.len(),
        "augmentCount": aug_list.len(),
        "source": "腾讯 101 数据站 https://101.qq.com/；海克斯名称/品质：腾讯 game.gtimg.cn kiwi_augments.json",
    });
    let rankings = json!({
        "meta": meta,
        "heroes": hero_rows,
        "augments": augments_json,
        "recommended": Value::Object(recommended),
    });

    let top_hero = rankings["heroes"]
        .get(0)
        .map(|h| {
            json!({
                "id": h["id"],
                "name": h["name"],
                "wr": h["wr"],
                "pick": h["pick"],
                "tier": h["tier"],
            })
        })
        .unwrap_or(Value::Null);
    let top_aug = rankings["augments"]
        .get(0)
        .map(|a| {
            json!({
                "id": a["id"],
                "name": a["name"],
                "wr": a["wr"],
                "delta": a["delta"],
            })
        })
        .unwrap_or(Value::Null);

    Ok(Prepared {
        rankings,
        guides,
        hero_extras,
        augment_extras,
        icon_jobs: jobs,
        top_hero,
        top_aug,
    })
}

fn icon_available(icons_dir: &Path, kind: &str, file: &str) -> bool {
    match kind {
        "champ" => {
            if let Ok(id) = file.parse::<u32>() {
                if BUNDLED_CHAMP.contains(&id) {
                    return true;
                }
            }
        }
        "aug" => {
            if let Ok(id) = file.parse::<u32>() {
                if BUNDLED_AUG.contains(&id) {
                    return true;
                }
            }
        }
        "item" => {
            if let Ok(id) = file.parse::<u32>() {
                if BUNDLED_ITEM.contains(&id) {
                    return true;
                }
            }
        }
        "spell" => {
            if BUNDLED_SPELL.contains(&file) {
                return true;
            }
        }
        _ => {}
    }
    icon_file_exists(icons_dir, kind, file)
}

/// 独立读回生成的数据集做完整性校验；同时产出图标缺失清单。
pub fn validate_dataset(dir: &Path, icons_dir: &Path) -> ValidationResult {
    let mut errors: Vec<String> = Vec::new();
    let mut missing: Vec<Value> = Vec::new();
    let mut missing_seen: HashSet<(String, String)> = HashSet::new();
    let mut add_missing = |kind: &str, file: &str, name: &str, missing: &mut Vec<Value>| {
        if missing_seen.insert((kind.to_string(), file.to_string())) {
            missing.push(json!({"kind": kind, "id": file, "name": name}));
        }
    };

    let rankings = fs::read_to_string(dir.join("rankings.json"))
        .ok()
        .and_then(|s| serde_json::from_str::<Value>(&s).ok());
    let Some(rankings) = rankings else {
        return ValidationResult {
            errors: vec!["rankings.json 缺失或不是合法 JSON".to_string()],
            missing_icons: Vec::new(),
            stats: json!({}),
        };
    };
    let meta = rankings.get("meta").cloned().unwrap_or(Value::Null);
    let heroes = rankings
        .get("heroes")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let augments = rankings
        .get("augments")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    if heroes.is_empty() {
        errors.push("英雄列表为空".to_string());
    }
    if augments.is_empty() {
        errors.push("海克斯列表为空".to_string());
    }
    let hero_ids: HashSet<u32> = heroes
        .iter()
        .filter_map(|h| h["id"].as_u64().map(|v| v as u32))
        .collect();
    let aug_ids: HashSet<u32> = augments
        .iter()
        .filter_map(|a| a["id"].as_u64().map(|v| v as u32))
        .collect();
    if hero_ids.len() != heroes.len() {
        errors.push("英雄 id 存在重复或缺失".to_string());
    }
    if aug_ids.len() != augments.len() {
        errors.push("海克斯 id 存在重复或缺失".to_string());
    }
    if meta.get("heroCount").and_then(|v| v.as_u64()) != Some(heroes.len() as u64) {
        errors.push(format!(
            "meta.heroCount 与英雄数量不一致（{} / {}）",
            meta.get("heroCount").and_then(|v| v.as_u64()).unwrap_or(0),
            heroes.len()
        ));
    }
    if meta.get("augmentCount").and_then(|v| v.as_u64()) != Some(augments.len() as u64) {
        errors.push(format!(
            "meta.augmentCount 与海克斯数量不一致（{} / {}）",
            meta.get("augmentCount").and_then(|v| v.as_u64()).unwrap_or(0),
            augments.len()
        ));
    }
    if meta.get("patch").and_then(|v| v.as_str()).unwrap_or("").is_empty() {
        errors.push("meta.patch 缺失".to_string());
    }
    if meta.get("date").and_then(|v| v.as_str()).unwrap_or("").is_empty() {
        errors.push("meta.date 缺失".to_string());
    }

    // 字段完整性：英雄
    for h in &heroes {
        let id = h["id"].as_u64().unwrap_or(0);
        let ok = h["name"].as_str().map(|s| !s.is_empty()).unwrap_or(false)
            && h["title"].is_string()
            && h["roles"].as_array().map(|a| !a.is_empty()).unwrap_or(false)
            && h["tier"].as_str().map(|s| !s.is_empty()).unwrap_or(false)
            && h["wr"].as_f64().map(|v| (0.0..=100.0).contains(&v)).unwrap_or(false)
            && h["pick"].as_f64().map(|v| v >= 0.0).unwrap_or(false)
            && h["rank"].as_u64().map(|v| v > 0).unwrap_or(false)
            && h["games"].as_i64().map(|v| v >= 0).unwrap_or(false)
            && h["wins"].as_i64().map(|v| v >= 0).unwrap_or(false)
            && h["bestAug"].is_u64();
        if !ok {
            errors.push(format!("英雄 {id} 字段不完整或数值异常"));
        }
        if !icon_available(icons_dir, "champ", &id.to_string()) {
            add_missing(
                "champ",
                &id.to_string(),
                h["name"].as_str().unwrap_or(""),
                &mut missing,
            );
        }
        let best_aug = h["bestAug"].as_u64().unwrap_or(0) as u32;
        if best_aug > 0 {
            if !aug_ids.contains(&best_aug) {
                errors.push(format!("英雄 {id} 的 bestAug {best_aug} 不在海克斯列表中"));
            }
            if !icon_available(icons_dir, "aug", &best_aug.to_string()) {
                add_missing(
                    "aug",
                    &best_aug.to_string(),
                    h["bestAugName"].as_str().unwrap_or(""),
                    &mut missing,
                );
            }
        }
    }

    // 字段完整性：海克斯
    let valid_levels = ["prismatic", "gold", "silver", "special"];
    for a in &augments {
        let id = a["id"].as_u64().unwrap_or(0);
        let ok = a["name"].as_str().map(|s| !s.is_empty()).unwrap_or(false)
            && a["level"]
                .as_str()
                .map(|s| valid_levels.contains(&s))
                .unwrap_or(false)
            && a["desc"].as_str().map(|s| !s.is_empty()).unwrap_or(false)
            && a["wr"].as_f64().map(|v| (0.0..=100.0).contains(&v)).unwrap_or(false)
            && a["delta"].as_f64().is_some()
            && a["pick"].as_f64().map(|v| v >= 0.0).unwrap_or(false)
            && a["rating"].as_f64().is_some()
            && a["rank"].as_u64().map(|v| v > 0).unwrap_or(false)
            && a["sourceRank"].as_u64().map(|v| v > 0).unwrap_or(false)
            && a["games"].as_i64().map(|v| v >= 0).unwrap_or(false);
        if !ok {
            errors.push(format!("海克斯 {id} 字段不完整或数值异常"));
        }
        if !icon_available(icons_dir, "aug", &id.to_string()) {
            add_missing(
                "aug",
                &id.to_string(),
                a["name"].as_str().unwrap_or(""),
                &mut missing,
            );
        }
    }

    // 推荐映射
    let recommended = rankings.get("recommended").and_then(|v| v.as_object());
    match recommended {
        Some(map) => {
            for hid in &hero_ids {
                let key = hid.to_string();
                let Some(aid) = map.get(&key).and_then(|v| v.as_u64()) else {
                    errors.push(format!("英雄 {hid} 缺少推荐海克斯映射"));
                    continue;
                };
                if !aug_ids.contains(&(aid as u32)) {
                    errors.push(format!("英雄 {hid} 的推荐海克斯 {aid} 不存在"));
                }
            }
        }
        None => errors.push("recommended 字段缺失".to_string()),
    }

    // 详情：英雄扩展
    let mut item_names: HashMap<u32, String> = HashMap::new();
    let mut spell_names: HashMap<String, String> = HashMap::new();
    let mut hero_extra_count = 0usize;
    for hid in &hero_ids {
        let path = dir.join("hero-extras").join(format!("{hid}.json"));
        let Some(extra) = fs::read_to_string(&path)
            .ok()
            .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        else {
            errors.push(format!("英雄 {hid} 缺少详情文件"));
            continue;
        };
        hero_extra_count += 1;
        for key in [
            "augments", "cores", "shoes", "items", "skills", "starting", "spells",
        ] {
            if !extra.get(key).map(|v| v.is_array()).unwrap_or(false) {
                errors.push(format!("英雄 {hid} 详情缺少数组字段 {key}"));
            }
        }
        if extra
            .get("augments")
            .and_then(|v| v.as_array())
            .map(|a| a.is_empty())
            .unwrap_or(true)
        {
            errors.push(format!("英雄 {hid} 没有推荐海克斯明细"));
        }
        if let Some(pairs) = extra.get("augments").and_then(|v| v.as_array()) {
            for p in pairs {
                let aid = p["id"].as_u64().unwrap_or(0) as u32;
                if !aug_ids.contains(&aid) {
                    errors.push(format!("英雄 {hid} 详情引用了未知海克斯 {aid}"));
                }
                if !p["name"].as_str().map(|s| !s.is_empty()).unwrap_or(false)
                    || !p["wr"].is_number()
                    || !p["delta"].is_number()
                    || !p["rank"].is_number()
                {
                    errors.push(format!("英雄 {hid} 的海克斯 {aid} 字段不完整"));
                }
            }
        }
        // 装备引用与图标缺失
        let mut visit_item = |it: &Value, errors: &mut Vec<String>, missing: &mut Vec<Value>| {
            let iid = it["id"].as_u64().unwrap_or(0) as u32;
            if iid == 0 {
                errors.push(format!("英雄 {hid} 详情中存在无效装备 id"));
                return;
            }
            let name = it["name"].as_str().unwrap_or("");
            item_names
                .entry(iid)
                .or_insert_with(|| name.to_string());
            if !icon_available(icons_dir, "item", &iid.to_string()) {
                add_missing("item", &iid.to_string(), name, missing);
            }
        };
        for key in ["cores", "starting"] {
            if let Some(rows) = extra.get(key).and_then(|v| v.as_array()) {
                for row in rows {
                    if let Some(items) = row.get("items").and_then(|v| v.as_array()) {
                        for it in items {
                            visit_item(it, &mut errors, &mut missing);
                        }
                    } else {
                        errors.push(format!("英雄 {hid} 的 {key} 缺少 items 列表"));
                    }
                    if !row["pick"].is_number() || !row["wr"].is_number() {
                        errors.push(format!("英雄 {hid} 的 {key} 行缺少 pick/wr"));
                    }
                }
            }
        }
        for key in ["shoes", "items"] {
            if let Some(rows) = extra.get(key).and_then(|v| v.as_array()) {
                for row in rows {
                    visit_item(row, &mut errors, &mut missing);
                    if !row["wr"].is_number() || !row["pick"].is_number() {
                        errors.push(format!("英雄 {hid} 的 {key} 行数值缺失"));
                    }
                }
            }
        }
        if let Some(rows) = extra.get("spells").and_then(|v| v.as_array()) {
            for row in rows {
                if let Some(list) = row.get("spells").and_then(|v| v.as_array()) {
                    for sp in list {
                        let alias = sp["iconAlias"].as_str().unwrap_or("");
                        if alias.is_empty() || !sp["id"].is_number() {
                            errors.push(format!("英雄 {hid} 的召唤师技能字段不完整"));
                            continue;
                        }
                        let name = sp["name"].as_str().unwrap_or("");
                        spell_names
                            .entry(alias.to_string())
                            .or_insert_with(|| name.to_string());
                        if !icon_available(icons_dir, "spell", alias) {
                            add_missing("spell", alias, name, &mut missing);
                        }
                    }
                } else {
                    errors.push(format!("英雄 {hid} 的召唤师技能行缺少 spells"));
                }
            }
        }
        if let Some(plans) = extra.get("skills").and_then(|v| v.as_array()) {
            for plan in plans {
                if !plan["priority"].as_array().map(|a| !a.is_empty()).unwrap_or(false)
                    || !plan["sequence"].as_array().map(|a| !a.is_empty()).unwrap_or(false)
                    || !plan["wr"].is_number()
                    || !plan["pick"].is_number()
                {
                    errors.push(format!("英雄 {hid} 的加点方案字段不完整"));
                }
            }
        } else {
            errors.push(format!("英雄 {hid} 缺少加点方案"));
        }
    }

    // 详情：海克斯扩展
    let mut augment_extra_count = 0usize;
    let mut pair_count = 0usize;
    for aid in &aug_ids {
        let path = dir.join("augment-extras").join(format!("{aid}.json"));
        let Some(extra) = fs::read_to_string(&path)
            .ok()
            .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        else {
            errors.push(format!("海克斯 {aid} 缺少适配英雄文件"));
            continue;
        };
        augment_extra_count += 1;
        let Some(pairs) = extra.get("heroes").and_then(|v| v.as_array()) else {
            errors.push(format!("海克斯 {aid} 缺少 heroes 数组"));
            continue;
        };
        pair_count += pairs.len();
        for p in pairs {
            let hid = p["id"].as_u64().unwrap_or(0) as u32;
            if !hero_ids.contains(&hid) {
                errors.push(format!("海克斯 {aid} 适配列表引用了未知英雄 {hid}"));
            }
            if !p["rank"].is_number()
                || !p["wr"].is_number()
                || !p["delta"].is_number()
                || !p["pick"].is_number()
                || !p["games"].is_number()
                || !p["baseWr"].is_number()
                || !p["reliable"].is_number()
                || !p["fit"].is_number()
            {
                errors.push(format!("海克斯 {aid} 的适配行字段不完整"));
            }
        }
    }

    // 攻略索引
    let guides = fs::read_to_string(dir.join("guides.json"))
        .ok()
        .and_then(|s| serde_json::from_str::<Value>(&s).ok());
    match guides {
        Some(g) => {
            let guide_groups = g.get("groups").and_then(|v| v.as_array());
            match guide_groups {
                Some(gs) => {
                    let mut total_ids = 0usize;
                    for grp in gs {
                        if let Some(ids) = grp.get("ids").and_then(|v| v.as_array()) {
                            for id in ids {
                                total_ids += 1;
                                let aid = id.as_u64().unwrap_or(0) as u32;
                                if !aug_ids.contains(&aid) {
                                    errors.push(format!("攻略引用了未知海克斯 {aid}"));
                                }
                                if let Some(count) = g
                                    .get("guides")
                                    .and_then(|v| v.get(aid.to_string()))
                                    .and_then(|v| v.get("heroCount"))
                                    .and_then(|v| v.as_u64())
                                {
                                    if count == 0 {
                                        errors.push(format!("攻略海克斯 {aid} 没有适配英雄数据"));
                                    }
                                } else {
                                    errors.push(format!("攻略海克斯 {aid} 缺少索引信息"));
                                }
                            }
                        }
                    }
                    if total_ids != 13 {
                        errors.push(format!("攻略数量异常：{total_ids}（应为 13）"));
                    }
                    if let Some(hg) = g.get("heroGuides").and_then(|v| v.as_object()) {
                        for (hid, list) in hg {
                            if !hid.parse::<u32>().map(|v| hero_ids.contains(&v)).unwrap_or(false) {
                                errors.push(format!("攻略反查引用了未知英雄 {hid}"));
                            }
                            if let Some(arr) = list.as_array() {
                                for id in arr {
                                    let aid = id.as_u64().unwrap_or(0) as u32;
                                    if !aug_ids.contains(&aid) {
                                        errors.push(format!("攻略反查引用了未知海克斯 {aid}"));
                                    }
                                }
                            }
                        }
                    }
                }
                None => errors.push("guides.json 缺少 groups".to_string()),
            }
        }
        None => errors.push("guides.json 缺失或不是合法 JSON".to_string()),
    }

    // 防呆：详情文件数量应与排行数量一致
    let count_files = |sub: &str| -> usize {
        fs::read_dir(dir.join(sub))
            .map(|rd| {
                rd.flatten()
                    .filter(|e| e.path().extension().map(|x| x == "json").unwrap_or(false))
                    .count()
            })
            .unwrap_or(0)
    };
    if count_files("hero-extras") != heroes.len() {
        errors.push(format!(
            "英雄详情文件数（{}）与英雄数量（{}）不一致",
            count_files("hero-extras"),
            heroes.len()
        ));
    }
    if count_files("augment-extras") != augments.len() {
        errors.push(format!(
            "海克斯适配文件数（{}）与海克斯数量（{}）不一致",
            count_files("augment-extras"),
            augments.len()
        ));
    }
    let _ = (&item_names, &spell_names);

    let stats = json!({
        "heroCount": heroes.len(),
        "augmentCount": augments.len(),
        "heroExtraCount": hero_extra_count,
        "augmentExtraCount": augment_extra_count,
        "pairCount": pair_count,
        "missingIconCount": missing.len(),
        "errorCount": errors.len(),
    });
    ValidationResult {
        errors,
        missing_icons: missing,
        stats,
    }
}

/// 写入已经校验过的数据集目录（不含 icons：图标由 updater 下载后写入）。
pub fn write_dataset_files(out_dir: &Path, prepared: &Prepared) -> Result<(), String> {
    let write = |path: &Path, value: &Value| -> Result<(), String> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("创建目录失败：{e}"))?;
        }
        let bytes = serde_json::to_vec(value).map_err(|e| format!("序列化失败：{e}"))?;
        fs::write(path, bytes).map_err(|e| format!("写入失败：{e}"))
    };
    write(&out_dir.join("rankings.json"), &prepared.rankings)?;
    write(&out_dir.join("guides.json"), &prepared.guides)?;
    for (hid, extra) in &prepared.hero_extras {
        write(&out_dir.join("hero-extras").join(format!("{hid}.json")), extra)?;
    }
    for (aid, extra) in &prepared.augment_extras {
        write(
            &out_dir.join("augment-extras").join(format!("{aid}.json")),
            extra,
        )?;
    }
    Ok(())
}

/// 图标下载完成后，把缺失清单里的图标在数据里标记为 hasIcon=false。
pub fn apply_missing_icons(prepared: &mut Prepared, missing: &[Value]) {
    let mut missing_set: HashSet<(String, String)> = HashSet::new();
    for m in missing {
        missing_set.insert((
            m["kind"].as_str().unwrap_or("").to_string(),
            m["id"].as_str().unwrap_or("").to_string(),
        ));
    }
    let is_missing = |kind: &str, file: &str| -> bool {
        missing_set.contains(&(kind.to_string(), file.to_string()))
    };
    // rankings
    if let Some(heroes) = prepared.rankings.get_mut("heroes").and_then(|v| v.as_array_mut()) {
        for h in heroes {
            let id = h["id"].as_u64().unwrap_or(0).to_string();
            if let Some(obj) = h.as_object_mut() {
                obj.insert("hasIcon".into(), json!(!is_missing("champ", &id)));
                let best = obj.get("bestAug").and_then(|v| v.as_u64()).unwrap_or(0);
                if best > 0 {
                    obj.insert(
                        "bestAugHasIcon".into(),
                        json!(!is_missing("aug", &best.to_string())),
                    );
                }
            }
        }
    }
    if let Some(augs) = prepared.rankings.get_mut("augments").and_then(|v| v.as_array_mut()) {
        for a in augs {
            let id = a["id"].as_u64().unwrap_or(0).to_string();
            if let Some(obj) = a.as_object_mut() {
                obj.insert("hasIcon".into(), json!(!is_missing("aug", &id)));
            }
        }
    }
    // hero extras
    for (_, extra) in prepared.hero_extras.iter_mut() {
        if let Some(augs) = extra.get_mut("augments").and_then(|v| v.as_array_mut()) {
            for a in augs {
                let id = a["id"].as_u64().unwrap_or(0).to_string();
                if let Some(obj) = a.as_object_mut() {
                    obj.insert("hasIcon".into(), json!(!is_missing("aug", &id)));
                }
            }
        }
        for key in ["cores", "starting"] {
            if let Some(rows) = extra.get_mut(key).and_then(|v| v.as_array_mut()) {
                for row in rows {
                    if let Some(items) = row.get_mut("items").and_then(|v| v.as_array_mut()) {
                        for it in items {
                            let id = it["id"].as_u64().unwrap_or(0).to_string();
                            if let Some(obj) = it.as_object_mut() {
                                obj.insert("hasIcon".into(), json!(!is_missing("item", &id)));
                            }
                        }
                    }
                }
            }
        }
        for key in ["shoes", "items"] {
            if let Some(rows) = extra.get_mut(key).and_then(|v| v.as_array_mut()) {
                for row in rows {
                    let id = row["id"].as_u64().unwrap_or(0).to_string();
                    if let Some(obj) = row.as_object_mut() {
                        obj.insert("hasIcon".into(), json!(!is_missing("item", &id)));
                    }
                }
            }
        }
        if let Some(rows) = extra.get_mut("spells").and_then(|v| v.as_array_mut()) {
            for row in rows {
                if let Some(list) = row.get_mut("spells").and_then(|v| v.as_array_mut()) {
                    for sp in list {
                        let alias = sp["iconAlias"].as_str().unwrap_or("").to_string();
                        if let Some(obj) = sp.as_object_mut() {
                            obj.insert("hasIcon".into(), json!(!is_missing("spell", &alias)));
                        }
                    }
                }
            }
        }
    }
}

