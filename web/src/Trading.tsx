import { useEffect, useState } from "react";
import { api } from "./api";
import { TradingBoard, type Review } from "./TradingBoard";
import { RefreshCw } from "lucide-react";

export function Trading({
  market,
  onItem,
}: {
  market: string;
  onItem: (key: string) => void;
}) {
  const [data, setData] = useState<Review>(),
    [error, setError] = useState(false),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setData(undefined);
    setError(false);
    if (market)
      api<Review>("/trading?" + new URLSearchParams({ market_id: market }))
        .then((r) => {
          if (active) setData(r);
        })
        .catch(() => {
          if (active) setError(true);
        });
    return () => {
      active = false;
    };
  }, [market, retry]);
  if (!market) return <p>Select a market to compare auction scans.</p>;
  const refresh = (
    <button className="tr-refresh" onClick={() => setRetry((n) => n + 1)}>
      <RefreshCw size={15} /> Refresh
    </button>
  );
  return data ? (
    <TradingBoard data={data} onItem={onItem} refresh={refresh} />
  ) : error ? (
    <div className="error-state" role="alert">
      Could not load the trading comparison. Check the API version and
      connection. {refresh}
    </div>
  ) : (
    <p role="status">Comparing auction listings…</p>
  );
}
