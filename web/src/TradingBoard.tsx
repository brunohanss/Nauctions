import { useRef, useState, type ReactNode } from "react";
import {
  Layers,
  Search,
  ArrowDownRight,
  ChevronRight,
  ScanLine,
  TriangleAlert,
} from "lucide-react";
import type { Price } from "./api";
import { WowMoney } from "./WowMoney";
import { useMarketTime } from "./marketClock";
import "./Trading.css";

type Gap = {
  previous: Price;
  floor: Price;
  median: Price;
  next: Price;
  support: number;
  units: number;
  stacks: number;
  cost: string;
  target: string;
};
type Entry = { name: string; key: string; icon?: string; gap: Gap };
export type Review = {
  observed?: number;
  prior?: number;
  quality?: string;
  previous_quality?: string;
  count: number;
  listings: number;
  declared?: number;
  house?: string;
  realm?: string;
  items: Entry[];
};
const price = (p: Price) => Number(p.numerator) / Number(p.denominator);
const money = (n: bigint | string) => (
  <WowMoney value={{ numerator: String(n), denominator: 1 }} />
);
const stamp = (n: number) =>
  new Date(n * 1000).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Paris",
  });
const count = (n: number) => n.toLocaleString("en-GB");
export function scenario(g: Gap, fee: number) {
  const gross = BigInt(g.target) * BigInt(g.units),
    cut = (gross * BigInt(fee) + 99n) / 100n;
  const profit = gross - cut - BigInt(g.cost);
  return {
    gross,
    cut,
    profit,
    discount: Math.round((1 - price(g.floor) / price(g.previous)) * 100),
    roi: Number((profit * 1000n) / BigInt(g.cost)) / 10,
  };
}

export function TradingBoard({
  data: d,
  onItem,
  refresh,
}: {
  data: Review;
  onItem?: (key: string) => void;
  refresh?: ReactNode;
}) {
  const [query, search] = useState(""),
    [depth, setDepth] = useState(3),
    [fee, setFee] = useState(5),
    [sort, setSort] = useState("profit"),
    [budget, setBudget] = useState(""),
    [selected, select] = useState(""),
    [page, setPage] = useState(0);
  const detail = useRef<HTMLElement>(null);
  const now = useMarketTime();
  const reviewOnly =
    !onItem ||
    d.quality !== "complete" ||
    d.previous_quality !== "complete" ||
    !d.observed ||
    !d.prior ||
    now - d.observed * 1000 > 2700000 ||
    d.observed - d.prior > 86400;
  const limit = budget ? BigInt(budget) * 10000n : null;
  const matches = d.items
    .map((i) => ({ ...i, ...scenario(i.gap, fee) }))
    .filter(
      (i) =>
        i.name.toLowerCase().includes(query.trim().toLowerCase()) &&
        i.gap.support >= depth &&
        (limit === null || BigInt(i.gap.cost) <= limit) &&
        i.profit > 0n,
    )
    .sort((a, b) =>
      sort === "depth"
        ? b.gap.support - a.gap.support
        : sort === "discount"
          ? b.discount - a.discount
          : sort === "roi"
            ? b.roi - a.roi
            : a.profit === b.profit
              ? 0
              : a.profit > b.profit
                ? -1
                : 1,
    );
  const rows = matches.slice(page * 12, page * 12 + 12);
  const pick = rows.find((i) => i.key === selected) ?? rows[0],
    g = pick?.gap;
  const reset = () => {
    setPage(0);
    select("");
  };
  const missing = !d.observed
    ? "No auction scan received."
    : !d.listings
      ? "Listing detail is unavailable. The server keeps listings for 30 days."
      : !d.prior
        ? "A second scan is needed to compare prices."
        : "";
  return (
    <section className="tr-board">
      <header>
        <div>
          <small>Trading · Auction house</small>
          <h1>Temporary underpricing</h1>
        </div>
        {refresh}
      </header>
      <div className="tr-stats">
        <div>
          <small>Latest scan · Paris</small>
          <b>{d.observed ? stamp(d.observed) : "Waiting for data"}</b>
        </div>
        <div>
          <small>Listings recorded</small>
          <b>
            {count(d.listings)}
            {d.declared && <span> / {count(d.declared)}</span>}
          </b>
        </div>
        <div>
          <small>Item keys</small>
          <b>{count(d.count)}</b>
        </div>
        <div>
          <small>Price gaps</small>
          <b>{count(d.items.length)}</b>
        </div>
      </div>
      <div className={"tr-note" + (reviewOnly ? " caution" : "")} role="status">
        {reviewOnly ? <TriangleAlert size={18} /> : <ScanLine size={18} />}
        <div>
          <strong>{reviewOnly ? "Review only" : "Recent comparison"}</strong> ·{" "}
          {missing || (
            <>
              Compared with {stamp(d.prior!)} Paris time.{" "}
              {d.previous_quality === d.quality
                ? "Both scans are " + d.quality
                : "Previous scan " +
                  d.previous_quality +
                  " · Latest scan " +
                  d.quality}
              .{" "}
            </>
          )}
          {!onItem && (
            <>
              Local file · {d.realm || "Realm unknown"} · {d.house}.{" "}
            </>
          )}
          {reviewOnly
            ? "Missing or outdated listings can create false gaps."
            : "Check current listings in game before buying."}
        </div>
      </div>
      {missing ? (
        <div className="tr-empty">
          <Layers />
          <h2>Waiting for auction data</h2>
          <p>
            Enable Record full scans. Run a full auction scan, wait for the
            recording message, then use /reload. Check collector errors in
            Settings.
          </p>
        </div>
      ) : (
        <>
          <div className="tr-tools" onChange={reset}>
            <label className="tr-search">
              Find an item
              <div>
                <Search size={16} />
                <input
                  type="search"
                  value={query}
                  placeholder="Search price gaps"
                  onChange={(e) => search(e.target.value)}
                />
              </div>
            </label>
            <label>
              Other listings
              <select value={depth} onChange={(e) => setDepth(+e.target.value)}>
                {[3, 10, 25, 50].map((n) => (
                  <option key={n} value={n}>
                    {n}+ listings
                  </option>
                ))}
              </select>
            </label>
            <label>
              Budget (gold)
              <input
                inputMode="numeric"
                placeholder="Unlimited"
                value={budget}
                onChange={(e) => {
                  if (/^\d{0,12}$/.test(e.target.value))
                    setBudget(e.target.value);
                }}
              />
            </label>
            <label>
              AH fee
              <select value={fee} onChange={(e) => setFee(+e.target.value)}>
                {[5, 15].map((n) => (
                  <option key={n} value={n}>
                    {n}%
                  </option>
                ))}
              </select>
            </label>
            <label>
              Sort by
              <select value={sort} onChange={(e) => setSort(e.target.value)}>
                <option value="profit">Potential profit</option>
                <option value="roi">Return on cost</option>
                <option value="discount">Price drop</option>
                <option value="depth">Other listings</option>
              </select>
            </label>
          </div>
          {pick && g ? (
            <div className="tr-body">
              <div className="tr-list">
                <div className="tr-row tr-head">
                  <span>Item · {matches.length}</span>
                  <span>Drop</span>
                  <span>Stack cost</span>
                  <span>Potential profit</span>
                </div>
                {rows.map((i) => (
                  <button
                    key={i.key}
                    aria-pressed={i.key === pick.key}
                    className="tr-row"
                    onClick={() => {
                      select(i.key);
                      if (window.matchMedia?.("(max-width: 1050px)").matches)
                        detail.current?.focus();
                    }}
                  >
                    <span className="tr-product">
                      {i.icon ? (
                        <img src={i.icon} alt="" />
                      ) : (
                        <Layers size={17} />
                      )}
                      <span>
                        <strong>{i.name}</strong>
                        <span>
                          {count(i.gap.units)}{" "}
                          {i.gap.units === 1 ? "unit" : "units"} ·{" "}
                          {count(i.gap.support)} other listings
                        </span>
                      </span>
                    </span>
                    <span className="tr-drop">
                      <ArrowDownRight size={14} />
                      {i.discount === 100 ? ">99" : i.discount}%
                    </span>
                    <span>{money(i.gap.cost)}</span>
                    <strong>{money(i.profit)}</strong>
                  </button>
                ))}
                <footer>
                  <span>
                    {page * 12 + 1}–{page * 12 + rows.length} of{" "}
                    {matches.length}
                  </span>
                  <button disabled={!page} onClick={() => setPage(page - 1)}>
                    Previous
                  </button>
                  <button
                    disabled={(page + 1) * 12 >= matches.length}
                    onClick={() => setPage(page + 1)}
                  >
                    Next
                  </button>
                </footer>
              </div>
              <aside ref={detail} tabIndex={-1}>
                <small>Resale scenario</small>
                <h2>{pick.name}</h2>
                <p>
                  {g.stacks} {g.stacks === 1 ? "stack" : "stacks"} ·{" "}
                  {count(g.units)} {g.units === 1 ? "unit" : "units"} at the
                  lowest price
                </p>
                <div className="tr-bars">
                  {(
                    [
                      ["Current low", g.floor],
                      ["Next listing", g.next],
                      ["Previous low", g.previous],
                      ["Current median", g.median],
                    ] as const
                  ).map(([label, p]) => (
                    <div key={label}>
                      <div>
                        {label}
                        <WowMoney value={p} />
                      </div>
                      <i
                        style={{
                          width:
                            (100 * price(p)) /
                              Math.max(
                                ...[g.next, g.previous, g.median].map(price),
                              ) +
                            "%",
                        }}
                      />
                    </div>
                  ))}
                </div>
                <div className="tr-math">
                  <div>Resale per unit {money(g.target)}</div>
                  <div>Gross proceeds {money(pick.gross)}</div>
                  <div>Purchase cost {money(-BigInt(g.cost))}</div>
                  <div>
                    AH fee · {fee}% {money(-pick.cut)}
                  </div>
                  <strong>Potential profit {money(pick.profit)}</strong>
                  <div>
                    Return on cost <b>{pick.roi.toLocaleString("en-GB")}%</b>
                  </div>
                </div>
                <p>
                  Assumes every unit sells. Lost deposits are excluded.{" "}
                  {g.support} other listings were observed. Sales volume is
                  unknown.
                </p>
                {g.support < 10 && (
                  <p className="tr-thin">
                    Few competing listings. A high asking price may overstate
                    resale value.
                  </p>
                )}
                {onItem && (
                  <button onClick={() => onItem(pick.key)}>
                    View item history <ChevronRight size={16} />
                  </button>
                )}
              </aside>
            </div>
          ) : (
            <div className="tr-empty">
              <h2>
                {d.items.length
                  ? "No matches for these filters"
                  : "No qualifying price gaps"}
              </h2>
              <p>
                {d.items.length
                  ? "Check the budget, fee and listing count."
                  : "Check again after the next full scan."}
              </p>
            </div>
          )}
          <details>
            <summary>How the comparison works</summary>
            <p>
              The minimum unit price fell by at least 20% while the
              unit-weighted median stayed within 5%. The calculation includes
              all whole stacks at the lowest price and requires at least three
              other buyout listings. The resale price is one copper below the
              lowest of the next price, previous low and current median, rounded
              down. Results must cover the selected fee and purchase cost. A
              price drop does not confirm a recovery.
            </p>
          </details>
          {d.items.some((i) => i.icon) && (
            <p>Icons © Blizzard Entertainment · Item mapping by Wowhead</p>
          )}
        </>
      )}
    </section>
  );
}
