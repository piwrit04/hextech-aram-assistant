// 数据目录与读取：运行时更新后的数据存放在应用数据目录，内置数据仍留在安装包内做兜底。
// 结构：
//   <app_data>/data/active/rankings.json, guides.json
//   <app_data>/data/active/hero-extras/{id}.json, augment-extras/{id}.json
//   <app_data>/data/active/icons/{champ,aug,item,spell}/*.png   （仅更新时补齐的缺失图标）
//   <app_data>/data/last-update.json
//   <app_data>/data/staging/... （更新中快照，可断点续采）

use std::fs;
use std::path::{Path, PathBuf};

use base64::Engine;
use serde_json::Value;
use tauri::{AppHandle, Manager};

pub fn data_root(app: &AppHandle) -> PathBuf {
    app.path()
        .app_data_dir()
        .unwrap_or_else(|_| PathBuf::from("."))
        .join("data")
}

pub fn active_dir(app: &AppHandle) -> PathBuf {
    data_root(app).join("active")
}

pub fn staging_dir(app: &AppHandle) -> PathBuf {
    data_root(app).join("staging")
}

pub fn build_dir(app: &AppHandle) -> PathBuf {
    data_root(app).join("build")
}

pub fn backup_dir(app: &AppHandle) -> PathBuf {
    data_root(app).join("active.bak")
}

pub fn snapshots_dir(app: &AppHandle) -> PathBuf {
    data_root(app).join("snapshots")
}

pub fn report_path(app: &AppHandle) -> PathBuf {
    data_root(app).join("last-update.json")
}

pub fn read_json(path: &Path) -> Option<Value> {
    fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
}

/// 原子写 JSON：先写临时文件，再替换目标文件。
pub fn write_json_atomic(path: &Path, value: &Value) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建目录失败：{e}"))?;
    }
    let data = serde_json::to_vec(value).map_err(|e| format!("序列化失败：{e}"))?;
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, &data).map_err(|e| format!("写入临时文件失败：{e}"))?;
    replace_file(&tmp, path)
}

pub fn replace_file(tmp: &Path, dest: &Path) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        if dest.exists() {
            let _ = fs::remove_file(dest);
        }
    }
    fs::rename(tmp, dest).map_err(|e| format!("替换文件失败：{e}"))
}

pub fn write_bytes_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建目录失败：{e}"))?;
    }
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, bytes).map_err(|e| format!("写入临时文件失败：{e}"))?;
    replace_file(&tmp, path)
}

/// 列出当前激活数据里额外补齐的图标（相对路径，如 "champ/123"）。
pub fn list_icon_overrides(active: &Path) -> Vec<String> {
    let mut out = Vec::new();
    let icons = active.join("icons");
    for kind in ["champ", "aug", "item", "spell"] {
        let dir = icons.join(kind);
        let Ok(entries) = fs::read_dir(&dir) else { continue };
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if let Some(stem) = name.strip_suffix(".png") {
                out.push(format!("{kind}/{stem}"));
            }
        }
    }
    out.sort();
    out
}

/// 读取当前激活数据集的元信息与更新报告（不读取大文件）。
pub fn active_status_value(app: &AppHandle) -> Value {
    let active = active_dir(app);
    let last_report = read_json(&report_path(app));
    let rankings_path = active.join("rankings.json");
    if rankings_path.exists() {
        if let Some(rankings) = read_json(&rankings_path) {
            let meta = rankings.get("meta").cloned().unwrap_or(Value::Null);
            let icons = list_icon_overrides(&active);
            return serde_json::json!({
                "active": true,
                "meta": meta,
                "icons": icons,
                "lastReport": last_report,
            });
        }
    }
    serde_json::json!({
        "active": false,
        "meta": Value::Null,
        "icons": Vec::<String>::new(),
        "lastReport": last_report,
    })
}

/// 读取当前激活数据集的完整首屏数据（rankings + guides）；没有更新过则返回 None，前端用内置数据。
pub fn active_bundle_value(app: &AppHandle) -> Option<Value> {
    let active = active_dir(app);
    let rankings = read_json(&active.join("rankings.json"))?;
    let guides = read_json(&active.join("guides.json"))?;
    let icons = list_icon_overrides(&active);
    Some(serde_json::json!({
        "rankings": rankings,
        "guides": guides,
        "icons": icons,
    }))
}

/// 按需读取更新后的详情文件；不存在时返回 None，前端回退到安装包内置文件。
pub fn read_dataset_file_value(app: &AppHandle, kind: &str, id: &str) -> Option<Value> {
    if kind != "hero-extras" && kind != "augment-extras" {
        return None;
    }
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    read_json(&active_dir(app).join(kind).join(format!("{id}.json")))
}

/// 读取更新后补齐的图标，返回 data URL；没有则返回 None（前端使用安装包内置图标）。
pub fn icon_data_url(app: &AppHandle, kind: &str, file: &str) -> Option<String> {
    if !matches!(kind, "champ" | "aug" | "item" | "spell") {
        return None;
    }
    if file.is_empty()
        || !file
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        return None;
    }
    let path = active_dir(app)
        .join("icons")
        .join(kind)
        .join(format!("{file}.png"));
    let bytes = fs::read(path).ok()?;
    if bytes.len() < 300 || !bytes.starts_with(&[0x89, b'P', b'N', b'G']) {
        return None;
    }
    let encoded = base64::engine::general_purpose::STANDARD.encode(bytes);
    Some(format!("data:image/png;base64,{encoded}"))
}

/// 启动 / 打开设置页时的例行清理：快照只保留最近 3 份；
/// staging 目标版本已不比当前数据新（已应用或已过期）时删除；
/// 组装残留 build 目录直接删除。返回清理摘要（用于日志）。
pub fn prune_stale(app: &AppHandle) -> Value {
    let mut removed_snapshots = 0usize;
    let mut removed_staging = false;
    let mut removed_build = false;

    // 1. 快照目录：按文件名倒序保留最新 3 份
    let snaps = snapshots_dir(app);
    if snaps.is_dir() {
        let mut names: Vec<String> = fs::read_dir(&snaps)
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|e| e.file_name().into_string().ok())
            .filter(|n| n.ends_with(".json"))
            .collect();
        names.sort();
        names.reverse();
        for stale in names.iter().skip(3) {
            if fs::remove_file(snaps.join(stale)).is_ok() {
                removed_snapshots += 1;
            }
        }
    }

    // 2. staging：目标版本不比当前 active 新时（已应用 / 已过期）才清理；
    //    active 不存在（还在用内置数据）时永远保留，避免误删断点进度
    let staging = staging_dir(app);
    if staging.is_dir() {
        // 判断 staging 是否已无保留价值：目标版本不比当前数据新（已应用 / 已过期）→ 清理；
        // active 不存在（还在用内置数据）或 state.json 缺失时一律保留，避免误删断点进度
        let stale = match read_json(&staging.join("state.json")) {
            Some(state) => {
                let target = format!(
                    "{} {}",
                    state.get("patch").and_then(|v| v.as_str()).unwrap_or(""),
                    state.get("date").and_then(|v| v.as_str()).unwrap_or("")
                );
                let active_meta = read_json(&active_dir(app).join("rankings.json"))
                    .and_then(|r| r.get("meta").cloned());
                match active_meta {
                    Some(meta) => {
                        let cur = format!(
                            "{} {}",
                            meta.get("patch").and_then(|v| v.as_str()).unwrap_or(""),
                            meta.get("date").and_then(|v| v.as_str()).unwrap_or("")
                        );
                        // 目标 (patch, date) <= 当前 → 没有更新价值
                        compare_meta_text(&target, &cur) != std::cmp::Ordering::Greater
                    }
                    None => false, // 无 active：保留断点
                }
            }
            None => false, // 没有 state.json 的残缺 staging：保留（可能正被更新流程使用）
        };
        if stale && fs::remove_dir_all(&staging).is_ok() {
            removed_staging = true;
        }
    }

    // 3. build：组装过程的临时目录，正常结束时已被移走，残留即垃圾
    let build = build_dir(app);
    if build.is_dir() && fs::remove_dir_all(&build).is_ok() {
        removed_build = true;
    }

    serde_json::json!({
        "removedSnapshots": removed_snapshots,
        "removedStaging": removed_staging,
        "removedBuild": removed_build,
    })
}

/// 比较两个 "patch yyyymmdd" 形式的数据版本文本：先比补丁号，再比统计日期。
fn compare_meta_text(a: &str, b: &str) -> std::cmp::Ordering {
    let parse = |s: &str| -> (Vec<u32>, String) {
        let mut it = s.split_whitespace();
        let patch: Vec<u32> = it
            .next()
            .unwrap_or("")
            .split('.')
            .map(|p| p.trim().parse::<u32>().unwrap_or(0))
            .collect();
        (patch, it.next().unwrap_or("").trim().to_string())
    };
    let (pa, da) = parse(a);
    let (pb, db) = parse(b);
    for i in 0..pa.len().max(pb.len()) {
        let x = *pa.get(i).unwrap_or(&0);
        let y = *pb.get(i).unwrap_or(&0);
        if x != y {
            return x.cmp(&y);
        }
    }
    da.cmp(&db)
}
