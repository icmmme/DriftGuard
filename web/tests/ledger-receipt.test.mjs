import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

test("a hundred categories have a bounded receipt with all minutes accounted for", async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false } });
  try {
    const { LedgerReceipt } = await server.ssrLoadModule("/src/components/ledger/LedgerReceipt.tsx");
    const plans = Array.from({ length: 50 }, (_, i) => ({
      id: String(i), name: `计划${i}`, today_ms: 60_000,
    }));
    const categories = [...plans.map(p => p.name), ...plans.map(p => `活动${p.id}`)];
    const summary = {
      total_ms: 6_000_000, by_category: Object.fromEntries(categories.map(k => [k, 60_000])),
      tentative_ms: 0, unidentified_ms: 0, blacklisted_ms: 0, possible_idle_ms: 0,
    };
    const html = renderToStaticMarkup(createElement(LedgerReceipt, { plans, summary }));
    assert.equal((html.match(/<li\b/g) ?? []).length, 4);
    const minutes = [...html.matchAll(/class="dg-row-val">(\d+) 分/g)].map(match => Number(match[1]));
    assert.deepEqual(minutes, [1, 1, 48, 50]);
    assert.match(html, /查看全部分类/);
  } finally {
    await server.close();
  }
});
