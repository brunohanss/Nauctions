use super::*;
use market_analysis::trading::{gap, stable_drop};

pub async fn trading(
    State(a): State<App>,
    h: HeaderMap,
    Query(f): Query<Filters>,
) -> Result<Json<Value>> {
    auth::member(&a, &h, false).await?;
    f.validate()?;
    let market = scope(&a, f.market_id).await?;
    let scans = sqlx::query(
        "SELECT id,source_time,quality FROM scans
        WHERE market_id=$1 AND source_kind=$2 AND source_time <= $3
        ORDER BY source_time DESC,id DESC LIMIT 2",
    )
    .bind(market)
    .bind(if a.config.is_demo() {
        "demo"
    } else {
        "full_scan"
    })
    .bind(a.config.read_now())
    .fetch_all(&a.db)
    .await?;
    let Some(scan) = scans.first() else {
        return Ok(Json(json!({"items":[],"count":0,"listings":0})));
    };
    let id = scan.get::<Uuid, _>("id");
    let observed = scan.get::<DateTime<Utc>, _>("source_time").timestamp();
    let counts = sqlx::query(
        "SELECT (SELECT count(*) FROM item_observations WHERE scan_id=$1) AS keys,
        (SELECT count(*) FROM listings WHERE scan_id=$1) AS lots",
    )
    .bind(id)
    .fetch_one(&a.db)
    .await?;
    let listings = counts.get::<i64, _>("lots");
    let mut result = json!({"observed":observed,"quality":scan.get::<String,_>("quality"),
        "count":counts.get::<i64,_>("keys"),"listings":listings,"items":[]});
    let Some(prev) = scans.get(1) else {
        return Ok(Json(result));
    };
    let prior = prev.get::<DateTime<Utc>, _>("source_time").timestamp();
    if prior == observed || listings == 0 {
        return Ok(Json(result));
    }
    result["prior"] = json!(prior);
    result["previous_quality"] = json!(prev.get::<String, _>("quality"));
    // Restrict the depth read to keys with a new low. Keep variant keys intact.
    let rows = sqlx::query(
        "SELECT c.item_key,c.min_buyout,c.median_buyout,p.min_buyout AS previous,
        p.median_buyout AS before_median,i.name,i.base_item_id
        FROM item_observations c JOIN item_observations p USING(item_key)
        JOIN items i USING(item_key)
        WHERE c.scan_id=$1 AND p.scan_id=$2 AND
        (c.min_buyout->>'numerator')::numeric * (p.min_buyout->>'denominator')::numeric * 5 <=
        (p.min_buyout->>'numerator')::numeric * (c.min_buyout->>'denominator')::numeric * 4",
    )
    .bind(id)
    .bind(prev.get::<Uuid, _>("id"))
    .fetch_all(&a.db)
    .await?;
    let mut selected = BTreeMap::new();
    for r in rows {
        let (Some(previous), Some(floor), Some(before), Some(median)) = (
            parse_price(r.get("previous"))?,
            parse_price(r.get("min_buyout"))?,
            parse_price(r.get("before_median"))?,
            parse_price(r.get("median_buyout"))?,
        ) else {
            continue;
        };
        if stable_drop(previous, floor, before, median) {
            selected.insert(
                r.get::<String, _>("item_key"),
                (r, previous, median, Vec::new()),
            );
        }
    }
    let keys = selected.keys().cloned().collect::<Vec<_>>();
    if keys.is_empty() {
        return Ok(Json(result));
    }
    let lots=sqlx::query("SELECT item_key,buyout_total_copper,stack_count FROM listings WHERE scan_id=$1 AND item_key=ANY($2) AND buyout_total_copper IS NOT NULL LIMIT 500001")
        .bind(id).bind(keys).fetch_all(&a.db).await?;
    if lots.len() > 500000 {
        return Err(bad("trading_depth_limit"));
    }
    for l in lots {
        if let Some(p) = UnitPrice::new(
            l.get::<i64, _>("buyout_total_copper") as u64,
            l.get::<i64, _>("stack_count") as u64,
        ) {
            if let Some(row) = selected.get_mut(l.get::<&str, _>("item_key")) {
                row.3.push(p);
            }
        }
    }
    let mut items = Vec::new();
    for (key, (r, previous, median, lots)) in selected {
        if let Some(g) = gap(previous, median, lots) {
            let icon = crate::catalog::lookup(r.get("base_item_id")).map(|entry| &entry.icon);
            items.push(json!({"key":key,"name":r.get::<String,_>("name"),"icon":icon,"gap":g}));
        }
    }
    result["items"] = json!(items);
    Ok(Json(result))
}
