import { build } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const [input, output] = process.argv.slice(2);
if (!input || !output?.endsWith(".html"))
  throw Error("Provide the trading-review JSON and an HTML output path.");
const report = JSON.parse(readFileSync(input, "utf8").replace(/^\uFEFF/, ""));
const root = fileURLToPath(new URL("../", import.meta.url));
const entry = resolve(root, "src/offline-review.tsx").replaceAll("\\", "/");
const result = await build({
  configFile: false,
  root,
  publicDir: false,
  plugins: [
    react(),
    {
      name: "offline-review",
      resolveId(id) {
        if (id === entry) return id;
      },
      load(id) {
        if (id === entry)
          return `
 import {createRoot} from 'react-dom/client';
 import './style.css';
 import {TradingBoard} from './TradingBoard';
 createRoot(document.getElementById('root')).render(<TradingBoard data={JSON.parse(document.getElementById('data').textContent)}/>);
 `;
      },
    },
  ],
  build: {
    write: false,
    rollupOptions: {
      input: entry,
      output: { format: "iife", inlineDynamicImports: true },
    },
  },
});
const js = result.output.find((f) => f.type === "chunk").code;
const css = result.output
  .filter((f) => f.fileName.endsWith(".css"))
  .map((f) => f.source)
  .join("\n");
writeFileSync(
  output,
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Nauctions · Local trading review</title><style>${css}
body{max-width:1450px;margin:auto;padding:clamp(12px,3vw,40px)}.brand{margin-bottom:22px}button,input,select{font:inherit}button{color:inherit}strong{font-weight:600}
</style><div class="brand"><span class="brand-bars"><i></i><i></i><i></i></span>Nauctions</div><main id="root"></main>
<script type="application/json" id="data">${JSON.stringify(report).replaceAll("<", "\\u003c")}</script>
<script>${js.replace(/<\/script/gi, "<\\/script")}</script></html>`,
);
