import { describe, expect, it } from "vitest"

import { ALL_SEGMENTS, fitsSegment, isPathInSegment } from "./segmentFeatures"

describe("segmentFeatures", () => {
  it("gives the supermarket every existing screen", () => {
    for (const path of ["/app", "/app/pos/sell", "/app/pos/coins", "/app/pos/posters", "/app/allocation", "/app/stock", "/app/settings"]) {
      expect(isPathInSegment("supermarket", path)).toBe(true)
    }
  })

  it("keeps the shared base for every segment", () => {
    for (const segment of ALL_SEGMENTS) {
      for (const path of ["/app", "/app/profile", "/app/billing", "/app/settings", "/app/branches", "/app/employees", "/app/users"]) {
        expect(isPathInSegment(segment, path)).toBe(true)
      }
    }
  })

  it("opens the adapted screens to the restaurant", () => {
    for (const path of [
      "/app/dashboard", "/app/allocation", "/app/checklists", "/app/forms", "/app/pos/sell", "/app/pos/cash",
      "/app/pos/products", "/app/pos/production", "/app/pos/orders", "/app/deliveries", "/app/stock",
      "/app/purchases", "/app/finance", "/app/reports", "/app/imo", "/app/imo/avaliacoes/x",
    ]) {
      expect(isPathInSegment("restaurant", path), path).toBe(true)
    }
  })

  it("keeps tables and kitchen for the restaurant only", () => {
    expect(isPathInSegment("restaurant", "/app/pos/tables")).toBe(true)
    expect(isPathInSegment("restaurant", "/app/pos/kitchen")).toBe(true)
    expect(isPathInSegment("supermarket", "/app/pos/tables")).toBe(false)
    expect(isPathInSegment("supermarket", "/app/pos/kitchen")).toBe(false)
  })

  it("keeps supermarket-only screens away from the other segments", () => {
    expect(isPathInSegment("restaurant", "/app/pos/coins")).toBe(false)
    expect(isPathInSegment("restaurant", "/app/pos/posters")).toBe(false)
    expect(isPathInSegment("restaurant", "/app/unknown")).toBe(false)
    expect(isPathInSegment("pharmacy", "/app/allocation")).toBe(false)
    expect(isPathInSegment("other", "/app/pos/sell")).toBe(false)
    expect(isPathInSegment("retail_store", "/app/appx")).toBe(false)
  })

  it("opens the store screens to Atacado/Varejo, with IMO, without food, restaurant or team-ops screens", () => {
    for (const path of [
      "/app/checklists", "/app/customers", "/app/pos/sell", "/app/pos/cash", "/app/pos/products",
      "/app/pos/orders", "/app/pos/sales", "/app/pos/fiscal", "/app/deliveries", "/app/stock",
      "/app/purchases", "/app/suppliers/x", "/app/commercial", "/app/finance", "/app/reports", "/app/imo", "/app/dashboard",
    ]) {
      expect(isPathInSegment("retail_store", path), path).toBe(true)
    }
    for (const path of ["/app/recipes", "/app/pos/production", "/app/pos/tables", "/app/pos/kitchen", "/app/pos/delivery", "/app/pos/coins",
      "/app/allocation", "/app/operations", "/app/break-room", "/app/schedules",
      "/app/pos/discounts", "/app/pos/posters", "/app/comms", "/app/game", "/app/academy", "/app/ai"]) {
      expect(isPathInSegment("retail_store", path), path).toBe(false)
    }
  })

  it("does not block while the segment is unknown", () => {
    expect(isPathInSegment(null, "/app/pos/coins")).toBe(true)
  })

  it("filters segment-tagged lists", () => {
    expect(fitsSegment("restaurant", undefined)).toBe(true)
    expect(fitsSegment("restaurant", ["supermarket"])).toBe(false)
    expect(fitsSegment("restaurant", ["supermarket", "restaurant"])).toBe(true)
    expect(fitsSegment(null, ["supermarket"])).toBe(true)
  })
})
