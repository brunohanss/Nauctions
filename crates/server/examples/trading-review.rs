use market_analysis::{
    snapshot,
    trading::{gap, stable_drop},
};
use serde_json::json;
use std::{collections::BTreeMap, io::Read};

fn main() -> anyhow::Result<()> {
    let path = std::env::args_os()
        .nth(1)
        .ok_or_else(|| anyhow::anyhow!("Pass the AuctionDB.lua path"))?;
    let mut bytes = Vec::new();
    std::fs::File::open(path)?
        .take(ahdb_format::Limits::default().max_bytes as u64 + 1)
        .read_to_end(&mut bytes)?;
    let (mut scans, meta) = ahdb_format::local_snapshots(&bytes)?;
    scans.sort_by_key(|s| s.observed_at);
    let current = scans
        .last()
        .ok_or_else(|| anyhow::anyhow!("No recorded scan"))?;
    let prior = scans
        .iter()
        .rev()
        .find(|s| s.market == current.market && s.observed_at < current.observed_at)
        .ok_or_else(|| anyhow::anyhow!("Need two scans from the same house"))?;
    let old = snapshot(&prior.listings)?;
    let now = snapshot(&current.listings)?;
    let names: BTreeMap<_, _> = meta
        .iter()
        .filter_map(|m| {
            Some((
                &m.item_key,
                m.link.split_once("|h[")?.1.split_once("]|h")?.0,
            ))
        })
        .collect();
    let mut lots = BTreeMap::new();
    for l in &current.listings {
        if let Some(p) = l.unit_buyout() {
            lots.entry(&l.item_key).or_insert_with(Vec::new).push(p);
        }
    }
    let mut items = Vec::new();
    for (key, m) in &now {
        let Some(o) = old.get(key) else { continue };
        let (Some(previous), Some(floor), Some(before), Some(median)) =
            (o.min_buyout, m.min_buyout, o.median_buyout, m.median_buyout)
        else {
            continue;
        };
        if stable_drop(previous, floor, before, median) {
            if let Some(g) = gap(previous, median, lots.remove(key).unwrap_or_default()) {
                items
                    .push(json!({"key":key,"name":names.get(key).copied().unwrap_or(key),"gap":g}));
            }
        }
    }
    println!(
        "{}",
        json!({"observed":current.observed_at,"prior":prior.observed_at,"quality":current.quality,"previous_quality":prior.quality,"house":current.market.house,"realm":current.market.realm,"count":now.len(),"listings":current.listings.len(),"declared":current.declared_count,"items":items})
    );
    Ok(())
}
