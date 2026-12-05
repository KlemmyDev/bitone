//! Local time for labels ("Today 09:14") and daily snapshots. The offset is read once at start-up, before any threads
//! exist (reading it later isn't safe on Unix); in Docker it follows TZ / the host's time zone.

use std::sync::OnceLock;

use time::{Duration, OffsetDateTime, UtcOffset, macros::format_description};

static OFFSET: OnceLock<UtcOffset> = OnceLock::new();

/// Call first thing in main, single-threaded.
pub fn init() {
    let off = UtcOffset::current_local_offset().unwrap_or(UtcOffset::UTC);
    let _ = OFFSET.set(off);
}

fn local(ts: i64) -> OffsetDateTime {
    let off = *OFFSET.get().unwrap_or(&UtcOffset::UTC);
    OffsetDateTime::from_unix_timestamp(ts).unwrap_or(OffsetDateTime::UNIX_EPOCH).to_offset(off)
}

/// YYYY-MM-DD in local time.
pub fn day(ts: i64) -> String {
    local(ts).format(format_description!("[year]-[month]-[day]")).unwrap_or_default()
}

pub fn hm(ts: i64) -> String {
    local(ts).format(format_description!("[hour]:[minute]")).unwrap_or_default()
}

/// "Today", "Yesterday", "Thursday", or "28 Nov" for anything over a week old.
pub fn day_label(ts: i64, now: i64) -> String {
    let (d, today) = (local(ts).date(), local(now).date());
    let ago = (today - d).whole_days();
    match ago {
        0 => "Today".into(),
        1 => "Yesterday".into(),
        2..=6 => d.weekday().to_string(),
        _ => local(ts).format(format_description!("[day padding:none] [month repr:short]")).unwrap_or_default(),
    }
}

/// "Today 09:14", "Thu 22:03", "28 Nov 07:12".
pub fn stamp(ts: i64, now: i64) -> String {
    let (d, today) = (local(ts).date(), local(now).date());
    let ago = (today - d).whole_days();
    let when = match ago {
        0 => "Today".to_string(),
        1 => "Yesterday".to_string(),
        2..=6 => d.weekday().to_string()[..3].to_string(),
        _ => local(ts).format(format_description!("[day padding:none] [month repr:short]")).unwrap_or_default(),
    };
    format!("{when} {}", hm(ts))
}

/// "2 min ago", "3 h ago", "5 d ago".
pub fn ago(ts: i64, now: i64) -> String {
    let d = Duration::seconds(now - ts);
    if d.whole_minutes() < 2 {
        "just now".into()
    } else if d.whole_hours() < 1 {
        format!("{} min ago", d.whole_minutes())
    } else if d.whole_days() < 1 {
        format!("{} h ago", d.whole_hours())
    } else {
        format!("{} d ago", d.whole_days())
    }
}

/// Noon local time on a YYYY-MM-DD day, as a Unix time (for stepping through days).
pub fn parse_day(d: &str) -> Option<i64> {
    let date = time::Date::parse(d, format_description!("[year]-[month]-[day]")).ok()?;
    let off = *OFFSET.get().unwrap_or(&UtcOffset::UTC);
    Some(date.with_hms(12, 0, 0).ok()?.assume_offset(off).unix_timestamp())
}
