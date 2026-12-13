use market_domain::UnitPrice;
use serde::Serialize;

#[derive(Serialize)]
pub struct Gap {
    pub previous: UnitPrice,
    pub floor: UnitPrice,
    pub median: UnitPrice,
    pub next: UnitPrice,
    pub stacks: usize,
    pub units: u64,
    pub support: usize,
    pub cost: String,
    pub target: String,
}

// All price components come from positive PostgreSQL bigint values.
fn whole_copper(price: UnitPrice) -> u128 {
    u128::from(price.numerator()) / u128::from(price.denominator())
}

pub fn stable_drop(
    previous: UnitPrice,
    floor: UnitPrice,
    old: UnitPrice,
    median: UnitPrice,
) -> bool {
    // Compare fractions exactly without multiplying three large factors.
    let within = |a: UnitPrice, b: UnitPrice, n: u128, d: u128| {
        let lhs = a.numerator() as u128 * b.denominator() as u128;
        let rhs = b.numerator() as u128 * a.denominator() as u128;
        lhs <= rhs / d * n + rhs % d * n / d
    };
    floor.numerator() > 0
        && old.numerator() > 0
        && within(floor, previous, 4, 5)
        && within(median.max(old), median.min(old), 21, 20)
}

/// One price per auction, keeping its original total and stack size.
pub fn gap(previous: UnitPrice, median: UnitPrice, mut lots: Vec<UnitPrice>) -> Option<Gap> {
    lots.sort_unstable();
    let floor = *lots.first()?;
    let stacks = lots.partition_point(|p| *p == floor);
    let next = *lots.get(stacks)?;
    let support = lots.len() - stacks;
    let target = whole_copper(next.min(previous).min(median)).checked_sub(1)?;
    let units = lots[..stacks]
        .iter()
        .try_fold(0u64, |sum, p| sum.checked_add(p.denominator()))?;
    if units > 9_007_199_254_740_991 {
        return None;
    } // JSON safe integer
    let cost: u128 = lots[..stacks].iter().map(|p| p.numerator() as u128).sum();
    let gross = target.checked_mul(units as u128)?;
    if support < 3 || gross - gross.div_ceil(20) <= cost {
        return None;
    }
    Some(Gap {
        previous,
        floor,
        median,
        next,
        stacks,
        units,
        support,
        cost: cost.to_string(),
        target: target.to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    fn p(n: u64, d: u64) -> UnitPrice {
        UnitPrice::new(n, d).unwrap()
    }
    #[test]
    fn stable_and_discounted() {
        assert!(stable_drop(p(100, 1), p(80, 1), p(100, 1), p(105, 1)));
        assert!(!stable_drop(p(100, 1), p(81, 1), p(100, 1), p(100, 1)));
        assert!(!stable_drop(p(100, 1), p(60, 1), p(100, 1), p(106, 1)));
    }
    #[test]
    fn whole_stacks_and_exit_cap() {
        let g = gap(
            p(100, 1),
            p(110, 1),
            vec![p(121, 2), p(242, 4), p(105, 1), p(120, 1), p(111, 1)],
        )
        .unwrap();
        assert_eq!(
            (g.units, g.stacks, g.cost.as_str(), g.target.as_str()),
            (6, 2, "363", "99")
        );
        assert!(gap(
            p(100, 1),
            p(100, 1),
            vec![p(70, 1), p(72, 1), p(90, 1), p(100, 1)]
        )
        .is_none());
        assert!(gap(p(100, 1), p(100, 1), vec![p(70, 1), p(90, 1)]).is_none());
    }
}
