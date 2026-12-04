/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import {
  emptyMetricData,
  parseQuantity,
  singlePointMetricData,
} from "../get-metrics-from-metrics-server.injectable";

describe("parseQuantity", () => {
  test("parses plain numbers", () => {
    expect(parseQuantity("42")).toBe(42);
    expect(parseQuantity("0")).toBe(0);
    expect(parseQuantity("1.5")).toBe(1.5);
  });

  test("parses cpu fractional values", () => {
    expect(parseQuantity("250m")).toBe(0.25);
    expect(parseQuantity("1000001n")).toBeCloseTo(0.001000001);
    expect(parseQuantity("1u")).toBeCloseTo(0.000001);
  });

  test("parses binary-suffixed memory values", () => {
    expect(parseQuantity("1Ki")).toBe(1024);
    expect(parseQuantity("10Mi")).toBe(10 * 1024 ** 2);
    expect(parseQuantity("2Gi")).toBe(2 * 1024 ** 3);
    expect(parseQuantity("123456Ki")).toBe(123456 * 1024);
  });

  test("parses decimal-suffixed values", () => {
    expect(parseQuantity("5k")).toBe(5000);
    expect(parseQuantity("2M")).toBe(2 * 1e6);
    expect(parseQuantity("3G")).toBe(3 * 1e9);
  });

  test("treats unknown suffixes as raw values", () => {
    expect(parseQuantity("42x")).toBe(42);
  });

  test("handles empty and invalid values", () => {
    expect(parseQuantity(undefined)).toBe(0);
    expect(parseQuantity("")).toBe(0);
    expect(parseQuantity("garbage")).toBe(0);
  });
});

describe("metric data builders", () => {
  test("emptyMetricData has no result entries", () => {
    const data = emptyMetricData();

    expect(data.status).toBe("success");
    expect(data.data.resultType).toBe("matrix");
    expect(data.data.result).toEqual([]);
  });

  test("singlePointMetricData wraps one value at a timestamp", () => {
    const data = singlePointMetricData({ instance: "node-1" }, 0.25, 1700000000);

    expect(data.status).toBe("success");
    expect(data.data.result).toEqual([{
      metric: { instance: "node-1" },
      values: [[1700000000, "0.25"]],
    }]);
  });
});
