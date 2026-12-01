const test = require("node:test");
const assert = require("node:assert/strict");
const { ApiCacheService } = require("../../../dist/modules/cache/api-cache.service");
const { AnalyticsService } = require("../../../dist/modules/analytics/analytics.service");

test("API cache deduplicates loaders until TTL, then expires and invalidates by prefix", async () => {
  const cache = new ApiCacheService();
  let loads = 0;
  const load = async () => ++loads;
  assert.equal(await cache.getOrSet("catalog:settings:app", 25, load), 1);
  assert.equal(await cache.getOrSet("catalog:settings:app", 25, load), 1);
  await new Promise((resolve) => setTimeout(resolve, 35));
  assert.equal(await cache.getOrSet("catalog:settings:app", 25, load), 2);
  cache.deletePrefix("catalog:");
  assert.equal(await cache.getOrSet("catalog:settings:app", 25, load), 3);
});

test("analytics cache is scoped by role and actor and rejects foreign seller filters", async () => {
  const cache = new ApiCacheService();
  let reads = 0;
  const prisma = { deal: { findMany: async () => { reads++; return []; } } };
  const analytics = new AnalyticsService(prisma, cache);
  const query = { from: "2026-11-01", to: "2026-11-30" };
  const admin = { sub: "admin-1", role: "ADMIN" };
  const seller1 = { sub: "seller-1", role: "VENDEDOR" };
  const seller2 = { sub: "seller-2", role: "VENDEDOR" };
  await analytics.summary(query, admin);
  await analytics.summary(query, admin);
  await analytics.summary(query, seller1);
  await analytics.summary(query, seller2);
  assert.equal(reads, 3);
  await assert.rejects(
    analytics.summary({ ...query, ownerId: "seller-2" }, seller1),
    (error) => error.status === 403,
  );
  assert.equal(reads, 3);
});
