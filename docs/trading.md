# Trading

Open **Trading** and select **Refresh** after an upload. The page compares the two latest recorded auction scans for the selected market. The authenticated endpoint is `GET /v1/trading?market_id=...`. It excludes imported price summaries. The comparison uses full item keys, including variants.

A candidate must pass all checks.

- The lowest buyout per unit decreased by at least 20%.
- The higher unit-weighted median is at most 105% of the lower median.
- At least three other buyout listings remain above the lowest price.
- The assumed resale covers the cost of all stacks at the lowest price and a 5% fee. Select 15% to check the higher fee.

The resale price is one copper below the lowest of the previous minimum, the current median and the next distinct price. Round down to whole copper. The budget applies separately to each row. Lost deposits and sale probabilities are unknown. A missing listing does not prove a sale.

The page shows **Review only** for offline data, incomplete or unverified scans, a latest scan older than 45 minutes, or scans more than 24 hours apart. No comparison triggers a purchase or alert. If the server has removed old listing detail, run a new scan.

## Local review

Run these commands from the repository root in PowerShell. Use one account file. The report stays local. It contains item names and price information.

```powershell
$save = Read-Host 'Enter the full path to AuctionDB.lua'
New-Item -ItemType Directory -Force artifacts | Out-Null
cargo run -p market-server --example trading-review -- $save | Set-Content -Encoding utf8 artifacts/trading-review.json
if ($LASTEXITCODE -ne 0) { throw 'Cannot read the auction scans' }
node web/scripts/trading-review.mjs artifacts/trading-review.json artifacts/Nauctions-Trading.html
```

Open `artifacts/Nauctions-Trading.html`. The reader compares the latest scan with the preceding scan that has the same stored realm and house. If both realm names are empty, the reader cannot verify that the markets match. For the configured Horde market, the server can infer a missing realm only if the same device and source previously supplied a full scan with that explicit realm. Inferred scans cannot establish completeness. The addon tries the player realm if the primary realm lookup returns no name. It does not change older records. Check the recorded count against the expected count before you use a scan.
