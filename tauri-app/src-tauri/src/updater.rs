// 101 数据自动更新：检查快照、限速抓取、断点续采、组装校验、原子替换与回滚。
// 口径与旧项目 design-hex-archive/data 的脚本及 0.2.0 的 convert-data 保持一致：
// - 英雄排行：hex_station_hero_rank + hex_station_hero_overview（拿官方 wins / sample）
// - 海克斯排行：hex_station_augment_rank（rarity=0，过滤 id=0 脏行；展示顺序按 lift 降序）
// - 英雄详情：fuwen_hero_rank（出门/加点）+ hex_station_hero_shoes_core（核心三件套/鞋子）
//   + hex_station_hero_equip_perf（单件装备）+ hex_station_hero_summoner_skill（召唤师技能）
//   + hex_hero_augment_performance（推荐海克斯）
// - 海克斯适配：hex_station_augment_hero_perf（gain_filter=0）
// - 名称/描述/图标：game.gtimg.cn 的 kiwi_augments.json、hero_list.js、items.js、summonerskill_list.js

use std::collections::HashSet;
use std::fs;
use std::io::Read;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde_json::{json, Map, Value};
use tauri::{AppHandle, Emitter, Manager};

use crate::builder::{
    apply_missing_icons, build_prepared, validate_dataset, write_dataset_files, BuildError,
};
use crate::dataset::{
    active_dir, backup_dir, build_dir, data_root, read_json, report_path, snapshots_dir, staging_dir,
    write_bytes_atomic, write_json_atomic,
};

pub struct UpdateManager {
    pub running: AtomicBool,
    pub progress: Mutex<Option<Value>>,
}

/// 101 数据抓取总开关：开发阶段暂停（避免触发风控）。恢复时改为 false。
pub const FETCH_PAUSED: bool = true;
const FETCH_PAUSED_MESSAGE: &str = "开发阶段已暂停 101 数据抓取（避免触发风控），当前使用安装包内置数据。";

const API_BASE: &str = "https://mlol.qt.qq.com/go/battle_info/odp_proxy/";
const VERSION_URL: &str = "https://mlol.qt.qq.com/go/database/versionlist?zone=lol&from=h5";
const HERO_LIST_URL: &str =
    "https://game.gtimg.cn/images/lol/act/img/js/heroList/hero_list.js";
const KIWI_AUGMENTS_URL: &str =
    "https://game.gtimg.cn/images/lol/act/img/js/kiwi/kiwi_augments.json";
const ITEMS_URL: &str = "https://game.gtimg.cn/images/lol/act/img/js/items/items.js";
const SPELLS_URL: &str =
    "https://game.gtimg.cn/images/lol/act/img/js/summonerskillList/summonerskill_list.js";
const USER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) HextechArchive/0.3";
const WAF_SCHEDULE_SECS: &[u64] = &[45, 120, 300, 600, 1200];
const NET_SCHEDULE_SECS: &[u64] = &[2, 5, 10, 20];

#[derive(Debug, Clone)]
pub enum FetchError {
    Waf(String),
    Network(String),
    Api(String),
    Data(String),
}

impl FetchError {
    fn human(&self) -> String {
        match self {
            FetchError::Waf(d) => format!(
                "101 数据站暂时限制了访问（{d}），已按限流规则冷却重试仍未恢复。当前仍使用旧数据，请稍后再试。"
            ),
            FetchError::Network(d) => format!(
                "无法连接 101 数据站（{d}）。当前仍使用旧数据，请检查网络连接后重试。"
            ),
            FetchError::Api(d) => format!("101 数据站返回异常：{d}。当前仍使用旧数据。"),
            FetchError::Data(d) => format!("数据格式与预期不符：{d}。当前仍使用旧数据。"),
        }
    }

    fn kind(&self) -> &'static str {
        match self {
            FetchError::Waf(_) => "network",
            FetchError::Network(_) => "network",
            FetchError::Api(_) => "api",
            FetchError::Data(_) => "data",
        }
    }
}

pub struct UpdateFailure {
    pub kind: &'static str,
    pub message: String,
    pub can_resume: bool,
}

impl UpdateFailure {
    fn simple(kind: &'static str, message: impl Into<String>, can_resume: bool) -> Self {
        Self {
            kind,
            message: message.into(),
            can_resume,
        }
    }

    fn from_fetch(err: FetchError, can_resume: bool) -> Self {
        let kind = err.kind();
        let mut message = err.human();
        if can_resume {
            message.push_str(" 已完成的抓取进度已保存，可稍后点击「继续更新」。");
        }
        Self {
            kind,
            message,
            can_resume,
        }
    }

    fn from_build(err: BuildError) -> Self {
        Self::simple(
            "validation",
            format!(
                "新数据校验未通过：{}。已保留原数据，未做任何替换。",
                err.message
            ),
            false,
        )
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn api_base() -> String {
    #[cfg(debug_assertions)]
    {
        if let Ok(v) = std::env::var("HEXTECH_API_BASE") {
            if !v.is_empty() {
                return v;
            }
        }
    }
    API_BASE.to_string()
}

#[cfg(debug_assertions)]
fn test_cooldown_override() -> Option<u64> {
    std::env::var("HEXTECH_TEST_COOLDOWN")
        .ok()
        .and_then(|v| v.parse::<u64>().ok())
}

#[cfg(not(debug_assertions))]
fn test_cooldown_override() -> Option<u64> {
    None
}

#[cfg(debug_assertions)]
fn simulated_error() -> Option<Result<Vec<u8>, FetchError>> {
    use std::sync::atomic::{AtomicBool, AtomicU32};
    static WAF_ONCE_DONE: AtomicBool = AtomicBool::new(false);
    static ATTEMPTS: AtomicU32 = AtomicU32::new(0);
    let attempt = ATTEMPTS.fetch_add(1, Ordering::SeqCst) + 1;
    if std::env::var("HEXTECH_OFFLINE").ok().as_deref() == Some("1") {
        return Some(Err(FetchError::Network("模拟断网：无法连接数据源".into())));
    }
    // 模拟更新途中网络中断：第 N 次请求起持续失败（用于验证断点保留与旧数据回滚）
    if let Some(limit) = std::env::var("HEXTECH_OFFLINE_AFTER")
        .ok()
        .and_then(|v| v.parse::<u32>().ok())
    {
        if attempt >= limit {
            return Some(Err(FetchError::Network("模拟断网：更新途中网络中断".into())));
        }
    }
    if std::env::var("HEXTECH_TEST_WAF_ONCE").ok().as_deref() == Some("1")
        && !WAF_ONCE_DONE.swap(true, Ordering::SeqCst)
    {
        return Some(Err(FetchError::Waf("模拟 HTTP 501 访问限制".into())));
    }
    None
}

/// 仅调试：强制把 101 最新数据当作比当前新（用于在已是最新时验证更新/失败流程）
fn forced_newer() -> bool {
    #[cfg(debug_assertions)]
    {
        std::env::var("HEXTECH_FORCE_NEWER").ok().as_deref() == Some("1")
    }
    #[cfg(not(debug_assertions))]
    {
        false
    }
}

#[cfg(not(debug_assertions))]
fn simulated_error() -> Option<Result<Vec<u8>, FetchError>> {
    None
}

pub struct Fetcher {
    agent: ureq::Agent,
    last: Option<Instant>,
    gap_ms: u64,
    pub requests: u32,
    pub retries: u32,
    pub cooldowns: u32,
}

impl Fetcher {
    pub fn new() -> Self {
        let mut builder = ureq::AgentBuilder::new()
            .timeout_connect(Duration::from_secs(10))
            .timeout_read(Duration::from_secs(25))
            .timeout_write(Duration::from_secs(15));
        // ureq 2 默认使用 rustls；这里改用系统 TLS（Windows SChannel），需要显式注入连接器
        if let Ok(tls) = ureq::native_tls::TlsConnector::new() {
            builder = builder.tls_connector(std::sync::Arc::new(tls));
        }
        let agent = builder.build();
        let mut gap_ms = 700 + (now_ms() % 160);
        #[cfg(debug_assertions)]
        {
            if let Ok(v) = std::env::var("HEXTECH_MIN_GAP_MS") {
                if let Ok(n) = v.parse::<u64>() {
                    gap_ms = n;
                }
            }
        }
        Self {
            agent,
            last: None,
            gap_ms,
            requests: 0,
            retries: 0,
            cooldowns: 0,
        }
    }

    fn pace(&mut self) {
        if let Some(last) = self.last {
            let gap = Duration::from_millis(self.gap_ms);
            if last.elapsed() < gap {
                std::thread::sleep(gap - last.elapsed());
            }
        }
        self.last = Some(Instant::now());
    }

    fn do_get(&self, url: &str) -> Result<Vec<u8>, FetchError> {
        let req = self
            .agent
            .get(url)
            .set("User-Agent", USER_AGENT)
            .set("Referer", "https://101.qq.com/")
            .set("Accept", "application/json,text/plain,*/*");
        match req.call() {
            Ok(resp) => {
                let mut buf = Vec::new();
                resp.into_reader()
                    .read_to_end(&mut buf)
                    .map_err(|e| FetchError::Network(e.to_string()))?;
                let head = &buf[..buf.len().min(64)];
                let head_text = String::from_utf8_lossy(head).trim_start().to_lowercase();
                if head_text.starts_with("<!doctype") || head_text.starts_with("<html") {
                    return Err(FetchError::Waf("返回了网页而不是数据".into()));
                }
                Ok(buf)
            }
            Err(ureq::Error::Status(code, resp)) => {
                let mut body = String::new();
                let _ = resp.into_reader().read_to_string(&mut body);
                let short: String = body.chars().take(100).collect();
                if matches!(code, 403 | 429 | 501 | 502 | 503) {
                    Err(FetchError::Waf(format!("HTTP {code}")))
                } else if code >= 500 {
                    Err(FetchError::Network(format!("HTTP {code}")))
                } else {
                    Err(FetchError::Api(format!("HTTP {code} {short}")))
                }
            }
            Err(ureq::Error::Transport(t)) => Err(FetchError::Network(t.to_string())),
        }
    }

    fn attempt(&mut self, url: &str) -> Result<Vec<u8>, FetchError> {
        self.pace();
        self.requests += 1;
        self.do_get(url)
    }

    /// 单线程限速请求：请求间隔约 0.7–0.85s（约一秒）；遇到限流（501/502/503/429/防护页）
    /// 按 45s → 2min → 5min → 10min → 20min 冷却后再试；网络错误按 2/5/10/20s 重试。
    pub fn get_bytes(
        &mut self,
        url: &str,
        on_wait: &mut dyn FnMut(u64, &str),
    ) -> Result<Vec<u8>, FetchError> {
        let mut net_i = 0usize;
        let mut waf_i = 0usize;
        loop {
            let timed_out = simulated_error();
            let result = match timed_out {
                Some(r) => r,
                None => self.attempt(url),
            };
            match result {
                Ok(bytes) => return Ok(bytes),
                Err(FetchError::Waf(msg)) => {
                    if waf_i >= WAF_SCHEDULE_SECS.len() {
                        return Err(FetchError::Waf(msg));
                    }
                    let secs =
                        test_cooldown_override().unwrap_or(WAF_SCHEDULE_SECS[waf_i]);
                    waf_i += 1;
                    self.cooldowns += 1;
                    on_wait(
                        secs,
                        &format!("101 访问受限（{msg}），等待 {secs} 秒后自动重试"),
                    );
                    std::thread::sleep(Duration::from_secs(secs));
                }
                Err(FetchError::Network(msg)) => {
                    if net_i >= NET_SCHEDULE_SECS.len() {
                        return Err(FetchError::Network(msg));
                    }
                    let secs = if cfg!(debug_assertions)
                        && std::env::var("HEXTECH_FAST_RETRY").ok().as_deref() == Some("1")
                    {
                        1
                    } else {
                        NET_SCHEDULE_SECS[net_i]
                    };
                    net_i += 1;
                    self.retries += 1;
                    on_wait(secs, &format!("网络请求失败（{msg}），{secs} 秒后重试"));
                    std::thread::sleep(Duration::from_secs(secs));
                }
                Err(e) => return Err(e),
            }
        }
    }

    pub fn get_text(
        &mut self,
        url: &str,
        on_wait: &mut dyn FnMut(u64, &str),
    ) -> Result<String, FetchError> {
        let bytes = self.get_bytes(url, on_wait)?;
        String::from_utf8(bytes).map_err(|_| FetchError::Data("响应不是 UTF-8 文本".into()))
    }
}

fn parse_api_response(text: &str) -> Result<Value, FetchError> {
    let trimmed = text.trim_start();
    if trimmed.starts_with('<') {
        return Err(FetchError::Waf("返回了网页而不是 JSON".into()));
    }
    let body: Value = serde_json::from_str(text)
        .map_err(|e| FetchError::Waf(format!("响应不是合法 JSON（{e}）")))?;
    let code = body.get("code").and_then(|v| v.as_i64()).unwrap_or(-1);
    if code != 0 {
        let msg = body
            .get("msg")
            .and_then(|v| v.as_str())
            .or_else(|| body.get("message").and_then(|v| v.as_str()))
            .or_else(|| body.get("errMsg").and_then(|v| v.as_str()))
            .unwrap_or("未知错误");
        return Err(FetchError::Api(msg.to_string()));
    }
    let data = body.get("data").cloned().unwrap_or(Value::Null);
    if data.is_null() {
        let msg = body
            .get("msg")
            .and_then(|v| v.as_str())
            .or_else(|| body.get("message").and_then(|v| v.as_str()))
            .unwrap_or("接口未返回数据");
        return Err(FetchError::Api(msg.to_string()));
    }
    let raw: Option<String> = match data.get("result") {
        Some(Value::String(s)) if !s.is_empty() => Some(s.clone()),
        Some(Value::Object(_)) | Some(Value::Array(_)) => {
            return Ok(data.get("result").cloned().unwrap_or(Value::Null))
        }
        _ => data
            .get("_fieldValues")
            .and_then(|f| f.as_object())
            .and_then(|m| m.values().next())
            .and_then(|v| v.as_str())
            .map(|s| s.to_string()),
    };
    match raw {
        Some(s) => serde_json::from_str::<Value>(&s)
            .map_err(|e| FetchError::Data(format!("嵌套 JSON 解析失败：{e}"))),
        None => Ok(Value::Null),
    }
}

fn api_get(
    fetcher: &mut Fetcher,
    ep: &str,
    params: &[(&str, &str)],
    version: &str,
    on_wait: &mut dyn FnMut(u64, &str),
) -> Result<Value, FetchError> {
    let mut url = format!("{}{}?", api_base(), ep);
    for (k, v) in params {
        url.push_str(k);
        url.push('=');
        url.push_str(v);
        url.push('&');
    }
    url.push_str("version_id=");
    url.push_str(version);
    let bytes = fetcher.get_bytes(&url, on_wait)?;
    let text = String::from_utf8(bytes).map_err(|_| FetchError::Data("响应不是 UTF-8".into()))?;
    parse_api_response(&text)
}

fn expect_date(v: &Value, target_digits: &str) -> Result<(), FetchError> {
    let d = v.get("dtstatdate").and_then(|x| x.as_str()).unwrap_or("");
    if d != target_digits {
        return Err(FetchError::Data(format!(
            "统计日期与目标不一致（期望 {target_digits}，返回 {})",
            if d.is_empty() { "空" } else { d }
        )));
    }
    Ok(())
}

fn digits_from_date(s: &str) -> String {
    s.chars().filter(|c| c.is_ascii_digit()).collect()
}

fn format_date_digits(d: &str) -> String {
    if d.len() == 8 {
        format!("{}-{}-{}", &d[0..4], &d[4..6], &d[6..8])
    } else {
        d.to_string()
    }
}

#[derive(Clone)]
struct MetaSummary {
    patch: String,
    date: String,
    date_digits: String,
    hero_count: u64,
    augment_count: u64,
}

impl MetaSummary {
    fn from_value(v: &Value) -> Self {
        let date = v
            .get("date")
            .and_then(|x| x.as_str())
            .unwrap_or("")
            .to_string();
        Self {
            patch: v
                .get("patch")
                .and_then(|x| x.as_str())
                .unwrap_or("")
                .to_string(),
            date_digits: digits_from_date(&date),
            date,
            hero_count: v.get("heroCount").and_then(|x| x.as_u64()).unwrap_or(0),
            augment_count: v
                .get("augmentCount")
                .and_then(|x| x.as_u64())
                .unwrap_or(0),
        }
    }

    fn to_json(&self) -> Value {
        json!({
            "patch": self.patch,
            "date": self.date,
            "heroCount": self.hero_count,
            "augmentCount": self.augment_count,
        })
    }
}

pub struct LatestSnapshot {
    pub patch: String,
    pub date_digits: String,
    pub date_fmt: String,
    pub hero_count: usize,
    pub augment_count: usize,
    pub hero_rank_raw: String,
    pub augment_rank_raw: String,
    pub top_hero: Value,
    pub top_aug: Value,
}

fn compare_patch(a: &str, b: &str) -> i32 {
    let pa: Vec<i32> = a
        .split('.')
        .map(|s| s.trim().parse::<i32>().unwrap_or(0))
        .collect();
    let pb: Vec<i32> = b
        .split('.')
        .map(|s| s.trim().parse::<i32>().unwrap_or(0))
        .collect();
    let n = pa.len().max(pb.len());
    for i in 0..n {
        let x = *pa.get(i).unwrap_or(&0);
        let y = *pb.get(i).unwrap_or(&0);
        if x != y {
            return if x > y { 1 } else { -1 };
        }
    }
    0
}

fn is_newer(latest: &LatestSnapshot, current: &MetaSummary) -> bool {
    let pc = compare_patch(&latest.patch, &current.patch);
    if pc != 0 {
        return pc > 0;
    }
    if current.date_digits.is_empty() {
        return true;
    }
    latest.date_digits > current.date_digits
}

fn fetch_latest(
    app: &AppHandle,
    fetcher: &mut Fetcher,
    on_wait: &mut dyn FnMut(u64, &str),
) -> Result<LatestSnapshot, FetchError> {
    let vbytes = fetcher.get_bytes(VERSION_URL, on_wait)?;
    let vtext = String::from_utf8(vbytes).map_err(|_| FetchError::Data("版本列表不是 UTF-8".into()))?;
    let vbody: Value = serde_json::from_str(&vtext)
        .map_err(|e| FetchError::Data(format!("版本列表解析失败：{e}")))?;
    if vbody.get("code").and_then(|v| v.as_i64()) != Some(0) {
        return Err(FetchError::Api("版本列表接口返回异常".into()));
    }
    let mut patch = String::new();
    if let Some(arr) = vbody.get("data").and_then(|v| v.as_array()) {
        for item in arr {
            let name = item.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let ok = !name.is_empty()
                && name.chars().all(|c| c.is_ascii_digit() || c == '.')
                && name.contains('.');
            if ok {
                patch = name.to_string();
                break;
            }
        }
    }
    if patch.is_empty() {
        return Err(FetchError::Data("版本列表里没有可用版本号".into()));
    }

    let hero_rank = api_get(
        fetcher,
        "hex_station_hero_rank",
        &[("sort_metric", "1"), ("sort_order", "2")],
        &patch,
        on_wait,
    )?;
    let hero_date = hero_rank
        .get("dtstatdate")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let hero_raw = hero_rank
        .get("datadetails")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    if hero_date.is_empty() {
        return Err(FetchError::Data("英雄排行缺少统计日期".into()));
    }

    let aug_rank = api_get(
        fetcher,
        "hex_station_augment_rank",
        &[("rarity", "0"), ("sort_metric", "1"), ("sort_order", "2")],
        &patch,
        on_wait,
    )?;
    let aug_date = aug_rank
        .get("dtstatdate")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    if aug_date != hero_date {
        return Err(FetchError::Data(format!(
            "英雄排行与海克斯排行的统计日期不一致（{hero_date} / {aug_date}）"
        )));
    }
    let aug_raw = aug_rank
        .get("datadetails")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();

    let mut hero_count = 0usize;
    let mut top_hero = Value::Null;
    for line in hero_raw.split('#').map(str::trim).filter(|s| !s.is_empty()) {
        let f: Vec<&str> = line.split('_').collect();
        if f.len() < 7 {
            continue;
        }
        let id = f[1].parse::<u32>().unwrap_or(0);
        if id == 0 {
            continue;
        }
        hero_count += 1;
        if top_hero.is_null() {
            top_hero = json!({
                "id": id,
                "tier": f[2],
                "wr": f[3].parse::<f64>().unwrap_or(0.0),
                "pick": f[5].parse::<f64>().unwrap_or(0.0),
            });
        }
    }
    let mut aug_ids: HashSet<u32> = HashSet::new();
    let mut top_aug: Option<(f64, Value)> = None;
    for line in aug_raw.split('#').map(str::trim).filter(|s| !s.is_empty()) {
        let f: Vec<&str> = line.split('_').collect();
        if f.len() < 8 {
            continue;
        }
        let id = f[1].parse::<u32>().unwrap_or(0);
        if id == 0 {
            continue;
        }
        aug_ids.insert(id);
        let delta = f[5].parse::<f64>().unwrap_or(0.0);
        let candidate = json!({
            "id": id,
            "wr": f[4].parse::<f64>().unwrap_or(0.0),
            "delta": delta,
        });
        match &top_aug {
            Some((best, _)) if *best >= delta => {}
            _ => top_aug = Some((delta, candidate)),
        }
    }
    let augment_count = aug_ids.len();
    if hero_count == 0 || augment_count == 0 {
        return Err(FetchError::Data("排行数据为空".into()));
    }

    let date_fmt = format_date_digits(&hero_date);
    let snap = LatestSnapshot {
        patch: patch.clone(),
        date_digits: hero_date.clone(),
        date_fmt: date_fmt.clone(),
        hero_count,
        augment_count,
        hero_rank_raw: hero_raw.clone(),
        augment_rank_raw: aug_raw.clone(),
        top_hero,
        top_aug: top_aug.map(|(_, v)| v).unwrap_or(Value::Null),
    };

    // 抓回的原始排行先落快照文件，再和当前数据比对
    let snapshot_file = snapshots_dir(app).join(format!("{patch}-{hero_date}.json"));
    let snapshot_value = json!({
        "patch": patch,
        "date": date_fmt,
        "dateDigits": hero_date,
        "fetchedAt": now_ms(),
        "heroCount": snap.hero_count,
        "augmentCount": snap.augment_count,
        "heroRankRaw": hero_raw,
        "augmentRankRaw": aug_raw,
    });
    write_json_atomic(&snapshot_file, &snapshot_value)
        .map_err(|e| FetchError::Data(format!("保存快照失败：{e}")))?;
    Ok(snap)
}

fn build_changes(old: &MetaSummary, latest: &LatestSnapshot) -> Vec<Value> {
    vec![
        json!({
            "key": "patch", "label": "数据版本",
            "from": old.patch, "to": latest.patch,
            "changed": old.patch != latest.patch
        }),
        json!({
            "key": "date", "label": "统计日期",
            "from": old.date, "to": latest.date_fmt,
            "changed": old.date_digits != latest.date_digits
        }),
        json!({
            "key": "heroCount", "label": "英雄数量",
            "from": old.hero_count, "to": latest.hero_count,
            "changed": old.hero_count != latest.hero_count as u64
        }),
        json!({
            "key": "augmentCount", "label": "海克斯数量",
            "from": old.augment_count, "to": latest.augment_count,
            "changed": old.augment_count != latest.augment_count as u64
        }),
    ]
}

fn count_json_files(dir: &Path) -> usize {
    fs::read_dir(dir)
        .map(|rd| {
            rd.flatten()
                .filter(|e| {
                    e.path()
                        .extension()
                        .map(|x| x == "json")
                        .unwrap_or(false)
                })
                .count()
        })
        .unwrap_or(0)
}

fn staging_summary(app: &AppHandle) -> Option<Value> {
    let staging = staging_dir(app);
    let state = read_json(&staging.join("state.json"))?;
    let patch = state.get("patch").and_then(|v| v.as_str()).unwrap_or("");
    let date = state.get("date").and_then(|v| v.as_str()).unwrap_or("");
    let date_digits = state
        .get("dateDigits")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    let hero_total = state.get("heroTotal").and_then(|v| v.as_u64()).unwrap_or(0);
    let aug_total = state.get("augTotal").and_then(|v| v.as_u64()).unwrap_or(0);
    let hero_done = count_json_files(&staging.join("heroes")) as u64;
    let aug_done = count_json_files(&staging.join("augments")) as u64;
    Some(json!({
        "patch": patch,
        "date": date,
        "dateDigits": date_digits,
        "heroDone": hero_done,
        "heroTotal": hero_total,
        "augDone": aug_done,
        "augTotal": aug_total,
        "done": hero_done + aug_done,
        "total": hero_total + aug_total,
    }))
}

pub fn check_update(app: &AppHandle, current_meta: &Value) -> Result<Value, String> {
    if FETCH_PAUSED {
        return Err(FETCH_PAUSED_MESSAGE.to_string());
    }
    let mut fetcher = Fetcher::new();
    let mut noop = |_: u64, _: &str| {};
    let latest = fetch_latest(app, &mut fetcher, &mut noop).map_err(|e| e.human())?;
    let current = MetaSummary::from_value(current_meta);
    let newer = is_newer(&latest, &current) || forced_newer();
    let staging = staging_summary(app).filter(|s| {
        s["patch"].as_str() == Some(latest.patch.as_str())
            && s["dateDigits"].as_str() == Some(latest.date_digits.as_str())
    });
    Ok(json!({
        "upToDate": !newer,
        "current": current.to_json(),
        "latest": {
            "patch": latest.patch,
            "date": latest.date_fmt,
            "heroCount": latest.hero_count,
            "augmentCount": latest.augment_count,
            "topHero": latest.top_hero,
            "topAug": latest.top_aug,
        },
        "changes": build_changes(&current, &latest),
        "staging": staging,
        "requests": fetcher.requests,
    }))
}

fn emit_progress(app: &AppHandle, stage: &str, message: &str, done: usize, total: usize, extra: Value) {
    let percent = if total > 0 {
        ((done as f64 / total as f64) * 100.0).round().min(100.0) as u32
    } else {
        0
    };
    let mut payload = json!({
        "stage": stage,
        "message": message,
        "done": done,
        "total": total,
        "percent": percent,
        "waiting": false,
    });
    if let (Some(obj), Some(ex)) = (payload.as_object_mut(), extra.as_object()) {
        for (k, v) in ex {
            obj.insert(k.clone(), v.clone());
        }
    }
    if let Some(mgr) = app.try_state::<UpdateManager>() {
        if let Ok(mut guard) = mgr.progress.lock() {
            *guard = Some(payload.clone());
        }
    }
    let _ = app.emit("data-update-progress", payload);
}

fn emit_wait(app: &AppHandle, stage: &str, message: &str, seconds: u64, done: usize, total: usize) {
    let percent = if total > 0 {
        ((done as f64 / total as f64) * 100.0).round().min(100.0) as u32
    } else {
        0
    };
    // 区分等待原因：限流冷却（101 返回 501/429 等）还是普通网络波动，前端提示文案不同
    let wait_kind = if message.contains("访问受限") { "waf" } else { "network" };
    let payload = json!({
        "stage": stage,
        "message": message,
        "done": done,
        "total": total,
        "percent": percent,
        "waiting": true,
        "waitSeconds": seconds,
        "waitKind": wait_kind,
    });
    if let Some(mgr) = app.try_state::<UpdateManager>() {
        if let Ok(mut guard) = mgr.progress.lock() {
            *guard = Some(payload.clone());
        }
    }
    let _ = app.emit("data-update-progress", payload);
}

fn copy_dir_files(src: &Path, dest: &Path) {
    let Ok(entries) = fs::read_dir(src) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            let sub = dest.join(entry.file_name());
            copy_dir_files(&path, &sub);
        } else if path.is_file() {
            if let Some(parent) = dest.parent() {
                let _ = fs::create_dir_all(parent);
            }
            let _ = fs::copy(&path, dest.join(entry.file_name()));
        }
    }
}

fn strip_markup(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut in_tag = false;
    for ch in input.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => in_tag = false,
            _ if !in_tag => out.push(ch),
            _ => {}
        }
    }
    let replaced = out
        .replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace('\r', " ")
        .replace('\n', " ");
    let mut cleaned = String::with_capacity(replaced.len());
    let mut last_space = false;
    for ch in replaced.chars() {
        if ch.is_whitespace() {
            if !last_space {
                cleaned.push(' ');
            }
            last_space = true;
        } else {
            cleaned.push(ch);
            last_space = false;
        }
    }
    cleaned.trim().to_string()
}

fn role_cn(role: &str) -> &str {
    match role {
        "fighter" => "战士",
        "assassin" => "刺客",
        "mage" => "法师",
        "marksman" => "射手",
        "tank" => "坦克",
        "support" => "辅助",
        other => other,
    }
}

fn spell_alias_for(id: &str, icon_url: &str) -> String {
    // 与打包内置的旧别名保持一致；新技能从官方图标文件名推导
    match id {
        "1" => return "SummonerBoost".to_string(),
        "3" => return "SummonerExhaust".to_string(),
        "4" => return "SummonerFlash".to_string(),
        "6" => return "SummonerHaste".to_string(),
        "7" => return "SummonerHeal".to_string(),
        "13" => return "SummonerMana".to_string(),
        "14" => return "SummonerDot".to_string(),
        "21" => return "SummonerBarrier".to_string(),
        "32" => return "SummonerSnowball".to_string(),
        _ => {}
    }
    let stem = icon_url
        .rsplit('/')
        .next()
        .unwrap_or("")
        .trim_end_matches(".png");
    if stem.contains('_') {
        let parts: Vec<&str> = stem.split('_').filter(|s| !s.is_empty()).collect();
        let mut out = String::new();
        for (i, p) in parts.iter().enumerate() {
            if i == 0 {
                out.push_str(p);
            } else {
                let mut chars = p.chars();
                if let Some(first) = chars.next() {
                    out.extend(first.to_uppercase());
                    out.push_str(chars.as_str());
                }
            }
        }
        out
    } else {
        stem.to_string()
    }
}

fn fetch_masters(
    fetcher: &mut Fetcher,
    on_wait: &mut dyn FnMut(u64, &str),
) -> Result<Value, FetchError> {
    // 英雄清单
    let hero_text = fetcher.get_text(HERO_LIST_URL, on_wait)?;
    let hero_val: Value = serde_json::from_str(&hero_text)
        .map_err(|e| FetchError::Data(format!("英雄清单解析失败：{e}")))?;
    let mut heroes = Map::new();
    if let Some(arr) = hero_val.get("hero").and_then(|v| v.as_array()) {
        for h in arr {
            let id = h.get("heroId").and_then(|v| v.as_str()).unwrap_or("");
            if id.is_empty() {
                continue;
            }
            let roles: Vec<Value> = h
                .get("roles")
                .and_then(|v| v.as_array())
                .map(|a| {
                    a.iter()
                        .filter_map(|r| r.as_str())
                        .map(|r| json!(role_cn(r)))
                        .collect()
                })
                .unwrap_or_default();
            let num = |key: &str| -> u64 {
                h.get(key)
                    .and_then(|v| v.as_str())
                    .and_then(|s| s.parse::<u64>().ok())
                    .unwrap_or(0)
            };
            // 官方 hero_list 里 name 是称号、title 是英雄名，与旧数据字段相反
            heroes.insert(
                id.to_string(),
                json!({
                    "name": h.get("title").and_then(|v| v.as_str()).unwrap_or(""),
                    "title": h.get("name").and_then(|v| v.as_str()).unwrap_or(""),
                    "alias": h.get("alias").and_then(|v| v.as_str()).unwrap_or(""),
                    "roles": roles,
                    "magic": num("magic"),
                    "attack": num("attack"),
                    "defense": num("defense"),
                    "difficulty": num("difficulty"),
                }),
            );
        }
    }
    if heroes.is_empty() {
        return Err(FetchError::Data("官方英雄清单为空".into()));
    }

    // 海克斯清单
    let kiwi_text = fetcher.get_text(KIWI_AUGMENTS_URL, on_wait)?;
    let kiwi_val: Value = serde_json::from_str(&kiwi_text)
        .map_err(|e| FetchError::Data(format!("kiwi_augments.json 解析失败：{e}")))?;
    let mut augments = Map::new();
    let kiwi_arr = kiwi_val
        .as_array()
        .cloned()
        .or_else(|| kiwi_val.get("data").and_then(|v| v.as_array()).cloned())
        .unwrap_or_default();
    for a in kiwi_arr {
        let id = a
            .get("augmentID")
            .and_then(|v| {
                v.as_str()
                    .map(|s| s.to_string())
                    .or_else(|| v.as_u64().map(|n| n.to_string()))
            })
            .unwrap_or_default();
        if id.is_empty() || id == "0" {
            continue;
        }
        let name = a.get("name_cn").and_then(|v| v.as_str()).unwrap_or("");
        let tooltip = a.get("tooltip").and_then(|v| v.as_str()).unwrap_or("");
        let desc = a.get("desc").and_then(|v| v.as_str()).unwrap_or("");
        let desc_clean = if !tooltip.trim().is_empty() {
            strip_markup(tooltip)
        } else {
            strip_markup(desc)
        };
        let icon = a.get("large_Icon").and_then(|v| v.as_str()).unwrap_or("");
        augments.insert(
            id,
            json!({
                "name": name,
                "desc": desc_clean,
                "icon": icon,
            }),
        );
    }
    if augments.is_empty() {
        return Err(FetchError::Data("官方海克斯清单为空".into()));
    }

    // 装备清单
    let items_text = fetcher.get_text(ITEMS_URL, on_wait)?;
    let items_val: Value = serde_json::from_str(&items_text)
        .map_err(|e| FetchError::Data(format!("items.js 解析失败：{e}")))?;
    let mut items = Map::new();
    if let Some(arr) = items_val.get("items").and_then(|v| v.as_array()) {
        for it in arr {
            let id = it
                .get("itemId")
                .and_then(|v| {
                    v.as_str()
                        .map(|s| s.to_string())
                        .or_else(|| v.as_u64().map(|n| n.to_string()))
                })
                .unwrap_or_default();
            if id.is_empty() || id == "0" || !id.chars().all(|c| c.is_ascii_digit()) {
                continue;
            }
            items.insert(
                id,
                json!({
                    "name": it.get("name").and_then(|v| v.as_str()).unwrap_or(""),
                    "icon": it.get("iconPath").and_then(|v| v.as_str()).unwrap_or(""),
                }),
            );
        }
    }
    if items.is_empty() {
        return Err(FetchError::Data("官方装备清单为空".into()));
    }

    // 召唤师技能清单
    let spells_text = fetcher.get_text(SPELLS_URL, on_wait)?;
    let spells_val: Value = serde_json::from_str(&spells_text)
        .map_err(|e| FetchError::Data(format!("summonerskill_list.js 解析失败：{e}")))?;
    let mut spells = Map::new();
    if let Some(map) = spells_val.get("summonerskill").and_then(|v| v.as_object()) {
        for (sid, sp) in map {
            let name = sp.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let icon = sp.get("icon").and_then(|v| v.as_str()).unwrap_or("");
            let alias = spell_alias_for(sid, icon);
            spells.insert(
                sid.clone(),
                json!({
                    "name": name,
                    "alias": alias,
                    "icon": icon,
                }),
            );
        }
    }
    if spells.is_empty() {
        return Err(FetchError::Data("官方召唤师技能清单为空".into()));
    }

    Ok(json!({
        "fetchedAt": now_ms(),
        "heroes": heroes,
        "augments": augments,
        "items": items,
        "spells": spells,
    }))
}

fn fetch_hero_bundle(
    fetcher: &mut Fetcher,
    hid: u32,
    version: &str,
    date_digits: &str,
    on_wait: &mut dyn FnMut(u64, &str),
) -> Result<Value, FetchError> {
    let id = hid.to_string();
    let overview = api_get(
        fetcher,
        "hex_station_hero_overview",
        &[("championid", id.as_str())],
        version,
        on_wait,
    )?;
    expect_date(&overview, date_digits)?;

    let fuwen = api_get(
        fetcher,
        "fuwen_hero_rank",
        &[("championid", id.as_str())],
        version,
        on_wait,
    )?;
    expect_date(&fuwen, date_digits)?;

    let shoes_core = api_get(
        fetcher,
        "hex_station_hero_shoes_core",
        &[("championid", id.as_str())],
        version,
        on_wait,
    )?;
    expect_date(&shoes_core, date_digits)?;

    let equip = api_get(
        fetcher,
        "hex_station_hero_equip_perf",
        &[
            ("championid", id.as_str()),
            ("augmentid", "255"),
            ("item_type", "0"),
            ("hide_low_sample", "1"),
            ("sort_metric", "1"),
            ("sort_order", "2"),
        ],
        version,
        on_wait,
    )?;
    expect_date(&equip, date_digits)?;

    let summoner = api_get(
        fetcher,
        "hex_station_hero_summoner_skill",
        &[("championid", id.as_str())],
        version,
        on_wait,
    )?;
    expect_date(&summoner, date_digits)?;

    let aug_perf = api_get(
        fetcher,
        "hex_hero_augment_performance",
        &[
            ("championid", id.as_str()),
            ("city_id", "255"),
            ("stage", "255"),
            ("rarity", "255"),
            ("gain_filter", "255"),
            ("sort_metric", "1"),
            ("sort_order", "2"),
        ],
        version,
        on_wait,
    )?;
    expect_date(&aug_perf, date_digits)?;

    Ok(json!({
        "id": hid,
        "date": date_digits,
        "overview": overview,
        "fuwen": fuwen,
        "shoesCore": shoes_core,
        "equip": equip,
        "summoner": summoner,
        "augPerf": aug_perf,
    }))
}

fn run_update(app: &AppHandle, current_meta: &Value) -> Result<Value, UpdateFailure> {
    let started = Instant::now();
    let root = data_root(app);
    let staging = staging_dir(app);
    let build = build_dir(app);
    let _ = fs::create_dir_all(&root);
    let _ = fs::create_dir_all(snapshots_dir(app));

    let mut fetcher = Fetcher::new();

    emit_progress(app, "check", "正在确认 101 最新数据版本…", 0, 3, json!({}));
    let mut check_wait = |secs: u64, msg: &str| emit_wait(app, "check", msg, secs, 0, 3);
    let latest = fetch_latest(app, &mut fetcher, &mut check_wait)
        .map_err(|e| UpdateFailure::from_fetch(e, false))?;
    emit_progress(app, "check", "已获取最新数据快照", 3, 3, json!({}));

    let current = MetaSummary::from_value(current_meta);
    if !(is_newer(&latest, &current) || forced_newer()) {
        return Ok(json!({
            "upToDate": true,
            "report": Value::Null,
            "current": current.to_json(),
            "latest": {
                "patch": latest.patch,
                "date": latest.date_fmt,
                "heroCount": latest.hero_count,
                "augmentCount": latest.augment_count,
            }
        }));
    }

    // ---- 准备 staging（同一目标续采；新目标重置）----
    let existing_state = read_json(&staging.join("state.json"));
    let same_target = existing_state
        .as_ref()
        .map(|s| {
            s.get("patch").and_then(|v| v.as_str()) == Some(latest.patch.as_str())
                && s.get("dateDigits").and_then(|v| v.as_str())
                    == Some(latest.date_digits.as_str())
        })
        .unwrap_or(false);
    let resumed = same_target && count_json_files(&staging.join("heroes")) > 0;
    if !same_target {
        if staging.exists() {
            let _ = fs::remove_dir_all(&staging);
        }
        fs::create_dir_all(staging.join("heroes"))
            .map_err(|e| UpdateFailure::simple("storage", format!("创建更新缓存目录失败：{e}"), false))?;
        let _ = fs::create_dir_all(staging.join("augments"));
    }
    let _ = fs::create_dir_all(staging.join("heroes"));
    let _ = fs::create_dir_all(staging.join("augments"));

    let hero_ids = crate::builder::parse_hero_ids(&latest.hero_rank_raw);
    let aug_ids = crate::builder::parse_augment_ids(&latest.augment_rank_raw);
    let total_items = hero_ids.len() + aug_ids.len();

    // 状态文件（用于断点续采与前端恢复进度显示）
    let state_value = json!({
        "patch": latest.patch,
        "date": latest.date_fmt,
        "dateDigits": latest.date_digits,
        "heroTotal": hero_ids.len(),
        "augTotal": aug_ids.len(),
        "startedAt": existing_state
            .as_ref()
            .and_then(|s| s.get("startedAt").cloned())
            .unwrap_or_else(|| json!(now_ms())),
        "updatedAt": now_ms(),
        "currentMeta": current.to_json(),
    });
    write_json_atomic(&staging.join("state.json"), &state_value)
        .map_err(|e| UpdateFailure::simple("storage", format!("写入更新状态失败：{e}"), false))?;
    let snapshot_value = json!({
        "patch": latest.patch,
        "date": latest.date_fmt,
        "dateDigits": latest.date_digits,
        "heroCount": latest.hero_count,
        "augmentCount": latest.augment_count,
        "heroRankRaw": latest.hero_rank_raw,
        "augmentRankRaw": latest.augment_rank_raw,
    });
    write_json_atomic(&staging.join("snapshot.json"), &snapshot_value)
        .map_err(|e| UpdateFailure::simple("storage", format!("写入快照失败：{e}"), false))?;

    // ---- 官方清单（英雄/海克斯/装备/召唤师技能）----
    let masters_path = staging.join("masters.json");
    let masters = if let Some(m) = read_json(&masters_path) {
        m
    } else {
        emit_progress(app, "masters", "正在获取官方英雄、海克斯与装备清单…", 0, 4, json!({}));
        let mut master_wait = |secs: u64, msg: &str| emit_wait(app, "masters", msg, secs, 0, 4);
        let m = fetch_masters(&mut fetcher, &mut master_wait)
            .map_err(|e| UpdateFailure::from_fetch(e, true))?;
        write_json_atomic(&masters_path, &m)
            .map_err(|e| UpdateFailure::simple("storage", format!("保存官方清单失败：{e}"), true))?;
        m
    };

    let hero_name = |hid: u32| -> String {
        masters
            .get("heroes")
            .and_then(|v| v.get(hid.to_string()))
            .and_then(|v| v.get("name"))
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string())
            .unwrap_or_else(|| format!("英雄 {hid}"))
    };
    let aug_name = |aid: u32| -> String {
        masters
            .get("augments")
            .and_then(|v| v.get(aid.to_string()))
            .and_then(|v| v.get("name"))
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string())
            .unwrap_or_else(|| format!("海克斯 {aid}"))
    };

    let mut done_items = count_json_files(&staging.join("heroes")) + count_json_files(&staging.join("augments"));

    // ---- 英雄详情（每个英雄 6 个接口）----
    for &hid in &hero_ids {
        let file = staging.join("heroes").join(format!("{hid}.json"));
        if file.exists() {
            continue;
        }
        let name = hero_name(hid);
        let msg = format!("同步英雄详情：{name}（{}/{}）", done_items + 1, total_items);
        emit_progress(app, "heroes", &msg, done_items, total_items, json!({"item": name, "kind": "hero"}));
        let wait_done = done_items;
        let mut hero_wait = |secs: u64, wmsg: &str| {
            emit_wait(app, "heroes", wmsg, secs, wait_done, total_items)
        };
        let bundle = fetch_hero_bundle(
            &mut fetcher,
            hid,
            &latest.patch,
            &latest.date_digits,
            &mut hero_wait,
        )
        .map_err(|e| UpdateFailure::from_fetch(e, true))?;
        write_json_atomic(&file, &bundle)
            .map_err(|e| UpdateFailure::simple("storage", format!("保存英雄 {hid} 快照失败：{e}"), true))?;
        done_items += 1;
        emit_progress(
            app,
            "heroes",
            &format!("已同步 {name}（{done_items}/{total_items}）"),
            done_items,
            total_items,
            json!({"item": name, "kind": "hero"}),
        );
    }

    // ---- 海克斯适配英雄 ----
    for &aid in &aug_ids {
        let file = staging.join("augments").join(format!("{aid}.json"));
        if file.exists() {
            continue;
        }
        let name = aug_name(aid);
        let msg = format!("同步海克斯适配：{name}（{}/{}）", done_items + 1, total_items);
        emit_progress(app, "augments", &msg, done_items, total_items, json!({"item": name, "kind": "augment"}));
        let wait_done = done_items;
        let mut aug_wait = |secs: u64, wmsg: &str| {
            emit_wait(app, "augments", wmsg, secs, wait_done, total_items)
        };
        let id_str = aid.to_string();
        let fit = api_get(
            &mut fetcher,
            "hex_station_augment_hero_perf",
            &[
                ("augmentid", id_str.as_str()),
                ("gain_filter", "0"),
                ("sort_metric", "1"),
                ("sort_order", "2"),
            ],
            &latest.patch,
            &mut aug_wait,
        )
        .map_err(|e| UpdateFailure::from_fetch(e, true))?;
        expect_date(&fit, &latest.date_digits)
            .map_err(|e| UpdateFailure::from_fetch(e, true))?;
        let payload = json!({
            "augmentId": aid,
            "date": latest.date_digits,
            "fit": fit,
        });
        write_json_atomic(&file, &payload)
            .map_err(|e| UpdateFailure::simple("storage", format!("保存海克斯 {aid} 快照失败：{e}"), true))?;
        done_items += 1;
        emit_progress(
            app,
            "augments",
            &format!("已同步 {name}（{done_items}/{total_items}）"),
            done_items,
            total_items,
            json!({"item": name, "kind": "augment"}),
        );
    }

    // ---- 组装数据集到 build 目录（先清理旧的半成品）----
    emit_progress(app, "build", "正在整理排行、详情与攻略数据…", total_items, total_items, json!({}));
    if build.exists() {
        let _ = fs::remove_dir_all(&build);
    }
    fs::create_dir_all(build.join("icons"))
        .map_err(|e| UpdateFailure::simple("storage", format!("创建构建目录失败：{e}"), false))?;
    // 继承已有更新图标，避免再次更新丢掉上次补齐的图标
    let active = active_dir(app);
    if active.join("icons").exists() {
        copy_dir_files(&active.join("icons"), &build.join("icons"));
    }

    let mut prepared = build_prepared(
        &latest,
        &masters,
        &hero_ids,
        &aug_ids,
        &staging,
        &build.join("icons"),
    )
    .map_err(UpdateFailure::from_build)?;

    // ---- 补齐缺失图标 ----
    let icon_jobs = prepared.icon_jobs.len();
    let mut downloaded_files: Vec<String> = Vec::new();
    if icon_jobs > 0 {
        emit_progress(app, "icons", &format!("正在补齐缺失图标（0/{icon_jobs}）…"), 0, icon_jobs, json!({}));
    }
    for i in 0..icon_jobs {
        let kind = prepared.icon_jobs[i].kind;
        let file_name = prepared.icon_jobs[i].file.clone();
        let label = prepared.icon_jobs[i].label.clone();
        let url = prepared.icon_jobs[i].url.clone();
        let Some(url) = url else {
            continue;
        };
        let mut icon_wait = |secs: u64, wmsg: &str| emit_wait(app, "icons", wmsg, secs, i, icon_jobs);
        match fetcher.get_bytes(&url, &mut icon_wait) {
            Ok(bytes)
                if bytes.len() >= 300 && bytes.starts_with(&[0x89, b'P', b'N', b'G']) =>
            {
                let dest = build.join("icons").join(kind).join(format!("{file_name}.png"));
                if write_bytes_atomic(&dest, &bytes).is_ok() {
                    downloaded_files.push(format!("{kind}/{file_name}"));
                }
            }
            _ => {
                // 单个图标失败不中断更新，最后在缺失清单里报告
            }
        }
        emit_progress(
            app,
            "icons",
            &format!(
                "正在补齐缺失图标：{label}（{}/{icon_jobs}）",
                i + 1
            ),
            i + 1,
            icon_jobs,
            json!({"item": label}),
        );
    }

    // 根据最终缺失情况回写 hasIcon 标记
    let mut missing_pre: Vec<Value> = Vec::new();
    for job in &prepared.icon_jobs {
        let path = build.join("icons").join(job.kind).join(format!("{}.png", job.file));
        if !crate::builder::is_valid_icon_file(&path) {
            missing_pre.push(json!({"kind": job.kind, "id": job.file, "name": job.label}));
        }
    }
    apply_missing_icons(&mut prepared, &missing_pre);

    emit_progress(app, "write", "正在写入新数据快照…", total_items, total_items, json!({}));
    write_dataset_files(&build, &prepared)
        .map_err(|e| UpdateFailure::simple("storage", format!("写入新数据失败：{e}"), false))?;

    // ---- 校验（读回独立校验）----
    emit_progress(app, "validate", "正在校验英雄/海克斯数量、字段与交叉引用…", total_items, total_items, json!({}));
    let validation = validate_dataset(&build, &build.join("icons"));
    if !validation.errors.is_empty() {
        let summary = validation
            .errors
            .iter()
            .take(4)
            .cloned()
            .collect::<Vec<_>>()
            .join("；");
        let more = if validation.errors.len() > 4 {
            format!(" 等共 {} 项", validation.errors.len())
        } else {
            String::new()
        };
        let _ = fs::remove_dir_all(&build);
        // 校验不通过：清理 staging，避免反复拿同一份坏数据重试；旧 active 从未动过
        let _ = fs::remove_dir_all(&staging);
        let _ = app.emit(
            "data-update-validation-failed",
            json!({"errors": validation.errors, "stats": validation.stats}),
        );
        return Err(UpdateFailure::simple(
            "validation",
            format!("新数据校验未通过：{summary}{more}。已回滚，原数据保持不变。"),
            false,
        ));
    }

    // ---- 原子替换 active（失败则恢复旧目录）----
    emit_progress(app, "swap", "校验通过，正在切换到新数据…", total_items, total_items, json!({}));
    let backup = backup_dir(app);
    if backup.exists() {
        let _ = fs::remove_dir_all(&backup);
    }
    let had_active = active.exists();
    if had_active {
        fs::rename(&active, &backup).map_err(|e| {
            let _ = fs::remove_dir_all(&build);
            UpdateFailure::simple("storage", format!("切换数据目录失败（备份旧数据）：{e}"), true)
        })?;
    }
    if let Err(e) = fs::rename(&build, &active) {
        if had_active && backup.exists() {
            let _ = fs::rename(&backup, &active);
        }
        let _ = fs::remove_dir_all(&build);
        return Err(UpdateFailure::simple(
            "storage",
            format!("切换数据目录失败，已恢复旧数据：{e}"),
            true,
        ));
    }
    let _ = fs::remove_dir_all(&backup);

    // ---- 更新报告（更新日志）----
    let new_meta = prepared.rankings.get("meta").cloned().unwrap_or(Value::Null);
    let new_summary = MetaSummary::from_value(&new_meta);
    let mut changes = build_changes(&current, &latest);
    for ch in changes.iter_mut() {
        if let Some(obj) = ch.as_object_mut() {
            if obj.get("key").and_then(|v| v.as_str()) == Some("heroCount") {
                obj.insert("to".into(), json!(new_summary.hero_count));
                obj.insert(
                    "changed".into(),
                    json!(current.hero_count != new_summary.hero_count),
                );
            }
            if obj.get("key").and_then(|v| v.as_str()) == Some("augmentCount") {
                obj.insert("to".into(), json!(new_summary.augment_count));
                obj.insert(
                    "changed".into(),
                    json!(current.augment_count != new_summary.augment_count),
                );
            }
        }
    }
    let report = json!({
        "ok": true,
        "updatedAt": now_ms(),
        "from": current.to_json(),
        "to": new_meta,
        "changes": changes,
        "topHero": prepared.top_hero,
        "topAug": prepared.top_aug,
        "validation": {
            "ok": true,
            "stats": validation.stats,
            "missingIcons": validation.missing_icons,
        },
        "icons": {
            "downloaded": downloaded_files.len(),
            "downloadedFiles": downloaded_files,
            "missing": validation.missing_icons,
        },
        "requests": fetcher.requests,
        "retries": fetcher.retries,
        "cooldowns": fetcher.cooldowns,
        "durationSecs": started.elapsed().as_secs(),
        "resumed": resumed,
    });
    write_json_atomic(&report_path(app), &report)
        .map_err(|e| UpdateFailure::simple("storage", format!("保存更新日志失败：{e}"), false))?;
    let _ = fs::remove_dir_all(&staging);

    emit_progress(app, "done", "更新完成，正在刷新界面…", total_items, total_items, json!({}));
    let _ = app.emit("data-updated", json!({"meta": new_meta}));
    Ok(json!({ "upToDate": false, "report": report }))
}

pub fn start_update(app: AppHandle, current_meta: Value) -> Result<Value, String> {
    if FETCH_PAUSED {
        return Err(FETCH_PAUSED_MESSAGE.to_string());
    }
    let mgr = app.state::<UpdateManager>();
    if mgr.running.swap(true, Ordering::SeqCst) {
        return Err("已有更新任务正在进行中，请稍候。".to_string());
    }
    {
        let mut guard = mgr
            .progress
            .lock()
            .map_err(|_| "更新状态锁异常".to_string())?;
        *guard = None;
    }
    let app2 = app.clone();
    std::thread::spawn(move || {
        let result = run_update(&app2, &current_meta);
        if let Some(state) = app2.try_state::<UpdateManager>() {
            state.running.store(false, Ordering::SeqCst);
            if let Ok(mut guard) = state.progress.lock() {
                *guard = None;
            }
        }
        match result {
            Ok(done) => {
                let _ = app2.emit("data-update-done", done);
            }
            Err(fail) => {
                let _ = app2.emit(
                    "data-update-error",
                    json!({
                        "kind": fail.kind,
                        "message": fail.message,
                        "canResume": fail.can_resume,
                    }),
                );
            }
        }
    });
    Ok(json!({"started": true}))
}

pub fn get_update_status(app: &AppHandle) -> Value {
    let mgr = app.state::<UpdateManager>();
    let running = mgr.running.load(Ordering::SeqCst);
    let progress = mgr.progress.lock().ok().and_then(|g| g.clone());
    json!({
        "running": running,
        "progress": progress,
        "staging": staging_summary(app),
        "active": crate::dataset::active_status_value(app),
    })
}

// ---------------- 应用自身更新检查（GitHub Releases） ----------------

const RELEASES_URL: &str =
    "https://api.github.com/repos/piwrit04/hextech-aram-assistant/releases/latest";

/// 检查应用本体是否有新版本（GitHub Releases）。仓库私有或未发布版本时优雅降级。
pub fn check_app_update() -> Result<Value, String> {
    let mut builder = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(8))
        .timeout_read(Duration::from_secs(12));
    if let Ok(tls) = ureq::native_tls::TlsConnector::new() {
        builder = builder.tls_connector(std::sync::Arc::new(tls));
    }
    let resp = builder
        .build()
        .get(RELEASES_URL)
        .set("User-Agent", USER_AGENT)
        .set("Accept", "application/vnd.github+json")
        .call();
    let resp = match resp {
        Ok(r) => r,
        Err(ureq::Error::Status(code, _)) => {
            if code == 404 {
                return Ok(json!({
                    "hasUpdate": false,
                    "available": false,
                    "message": "仓库还没有发布过安装包版本，暂时无可检查的更新。",
                }));
            }
            return Err(format!("GitHub 返回了异常状态（HTTP {code}）"));
        }
        Err(_) => return Err("无法连接 GitHub，请检查网络后重试。".into()),
    };
    let body: Value = {
        let text = resp
            .into_string()
            .map_err(|e| format!("读取 GitHub 响应失败：{e}"))?;
        serde_json::from_str(&text).map_err(|e| format!("解析 GitHub 响应失败：{e}"))?
    };
    let tag = body
        .get("tag_name")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .trim_start_matches('v')
        .to_string();
    if tag.is_empty() {
        return Ok(json!({
            "hasUpdate": false,
            "available": false,
            "message": "仓库还没有发布过安装包版本，暂时无可检查的更新。",
        }));
    }
    let current = env!("CARGO_PKG_VERSION");
    let newer = compare_patch(&tag, current) > 0;
    Ok(json!({
        "hasUpdate": newer,
        "available": true,
        "current": current,
        "latest": tag,
        "url": body.get("html_url").and_then(|v| v.as_str()).unwrap_or(""),
        "notes": body.get("body").and_then(|v| v.as_str()).unwrap_or(""),
        "publishedAt": body.get("published_at").and_then(|v| v.as_str()).unwrap_or(""),
    }))
}
