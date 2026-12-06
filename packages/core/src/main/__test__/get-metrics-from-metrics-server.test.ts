/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import {
  buildMetric,
  compilePrometheusFilter,
  emptyMetricData,
  getSelectorLabels,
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

describe("compilePrometheusFilter", () => {
  test("an empty filter matches everything", () => {
    const matches = compilePrometheusFilter(undefined);

    expect(matches("any-pod-name")).toBe(true);
    expect(matches("")).toBe(true);
  });

  test("the Prometheus match-all regex matches everything", () => {
    const matches = compilePrometheusFilter(".*");

    expect(matches("any-pod-name")).toBe(true);
    expect(matches("")).toBe(true);
  });

  test("plain names joined by pipe are matched exactly", () => {
    const matches = compilePrometheusFilter("pod-a|pod-b");

    expect(matches("pod-a")).toBe(true);
    expect(matches("pod-b")).toBe(true);
    expect(matches("pod-ab")).toBe(false);
    expect(matches("pod-c")).toBe(false);
  });

  test("POSIX character classes used by deployment pod filters are translated", () => {
    // This is the filter shape built by request-pod-metrics-for-deployments.
    const matches = compilePrometheusFilter("my-app-[[:alnum:]]{9,}-[[:alnum:]]{5}");

    expect(matches("my-app-123456789-12345")).toBe(true);
    expect(matches("my-app-abcdefghi-12345")).toBe(true);
    expect(matches("my-app-123-12345")).toBe(false);
    expect(matches("my-app-123456789-1234")).toBe(false);
  });

  test("filters longer than the safety cap match nothing", () => {
    const matches = compilePrometheusFilter("a".repeat(300));

    expect(matches("a")).toBe(false);
  });

  test("unparseable filters match nothing instead of throwing", () => {
    const matches = compilePrometheusFilter("[invalid");

    expect(matches("invalid")).toBe(false);
  });
});

describe("getSelectorLabels", () => {
  test("parses a comma separated selector, keeping only known labels", () => {
    expect(getSelectorLabels("pod, namespace")).toEqual(["pod", "namespace"]);
    expect(getSelectorLabels("container, namespace")).toEqual(["container", "namespace"]);
  });

  test("falls back to the pod label for empty or unknown selectors", () => {
    expect(getSelectorLabels(undefined)).toEqual(["pod", "namespace"]);
    expect(getSelectorLabels("component")).toEqual(["pod"]);
    expect(getSelectorLabels("")).toEqual(["pod"]);
  });
});

describe("buildMetric", () => {
  test("emits labels in selector order so the first value is the compared name", () => {
    // Mirrors what getItemMetrics relies on: Object.values(metric)[0].
    const containerMetric = buildMetric(
      getSelectorLabels("container, namespace"),
      { pod: "my-pod", namespace: "default", container: "nginx" },
    );

    expect(Object.values(containerMetric)[0]).toBe("nginx");
    expect(containerMetric).toEqual({ container: "nginx", namespace: "default" });

    const podMetric = buildMetric(
      getSelectorLabels("pod, namespace"),
      { pod: "my-pod", namespace: "default" },
    );

    expect(Object.values(podMetric)[0]).toBe("my-pod");
    expect(podMetric).toEqual({ pod: "my-pod", namespace: "default" });
  });

  test("a missing container value degrades to an empty string", () => {
    const metric = buildMetric(
      getSelectorLabels("container"),
      { pod: "my-pod", namespace: "default" },
    );

    expect(metric).toEqual({ container: "" });
  });
});
