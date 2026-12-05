//! Deterministic two-year daily balance history (sample data).
//! Ported from the History design so the numbers match the canvas.

use serde::Serialize;

pub const DAYS: usize = 730;

/// Columnar daily series, oldest first. The last entry is `end_date`.
#[derive(Serialize)]
pub struct History {
    pub end_date: &'static str,
    pub self_sats: Vec<u64>,
    pub exchange_sats: Vec<u64>,
    pub dca_sats: Vec<u64>,
    pub buy_sats: Vec<u64>,
    pub received_sats: Vec<u64>,
    pub sent_sats: Vec<u64>,
    pub fee_sats: Vec<u64>,
    pub sweep_sats: Vec<u64>,
}

pub fn sample(total_now_sats: u64) -> History {
    let mut seed: u64 = 7;
    let mut rnd = move || {
        seed = (seed * 16807) % 2_147_483_647;
        seed as f64 / 2_147_483_647.0
    };
    let sats = |btc: f64| (btc * 1e8).round() as u64;

    let (mut self_btc, mut ex) = (0.0f64, 0.0f64);
    let mut self_raw = Vec::with_capacity(DAYS);
    let mut h = History {
        end_date: "2026-12-05",
        self_sats: vec![],
        exchange_sats: vec![],
        dca_sats: vec![],
        buy_sats: vec![],
        received_sats: vec![],
        sent_sats: vec![],
        fee_sats: vec![],
        sweep_sats: vec![],
    };
    for d in 0..DAYS {
        let (mut dca, mut buy, mut recv, mut sent, mut fee, mut sw) = (0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
        if d % 7 == 3 {
            dca = 0.0035 + rnd() * 0.003;
        }
        if rnd() < 0.025 {
            buy = 0.01 + rnd() * 0.03;
        }
        if rnd() < 0.01 {
            recv = 0.005 + rnd() * 0.02;
        }
        if rnd() < 0.012 {
            sent = 0.005 + rnd() * 0.025;
        }
        ex += dca + buy;
        self_btc += recv - sent;
        if ex > 0.06 && d < DAYS - 9 {
            fee = 0.00003;
            sw = ex - fee;
            self_btc += sw;
            ex = 0.0;
        }
        self_raw.push(self_btc);
        h.exchange_sats.push(sats(ex));
        h.dca_sats.push(sats(dca));
        h.buy_sats.push(sats(buy));
        h.received_sats.push(sats(recv));
        h.sent_sats.push(sats(sent));
        h.fee_sats.push(sats(fee));
        h.sweep_sats.push(sats(sw));
    }
    // Shift self-custody so today's total matches the vault.
    let off = total_now_sats as f64 / 1e8 - (self_btc + ex);
    h.self_sats = self_raw.into_iter().map(|v| sats(v + off)).collect();
    h
}
