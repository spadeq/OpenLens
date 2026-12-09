/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import {
  isCliNameArg,
  isDns1123Label,
  isDns1123Subdomain,
  isHelmChartReference,
  isResourceType,
} from "../name-validators";

describe("name validators", () => {
  describe("isDns1123Label", () => {
    it.each(["default", "kube-system", "a", "a0"])("accepts %s", (value) => {
      expect(isDns1123Label(value)).toBe(true);
    });

    it.each(["", "-foo", "foo-", "Foo", "foo_bar", "a".repeat(64), "foo/bar"])("rejects %s", (value) => {
      expect(isDns1123Label(value)).toBe(false);
    });
  });

  describe("isDns1123Subdomain", () => {
    it("accepts dotted names", () => {
      expect(isDns1123Subdomain("some.release.name")).toBe(true);
    });

    it("rejects slashes and uppercase", () => {
      expect(isDns1123Subdomain("bitnami/nginx")).toBe(false);
      expect(isDns1123Subdomain("Nginx")).toBe(false);
    });
  });

  describe("isResourceType", () => {
    it("accepts kinds and plural resources", () => {
      expect(isResourceType("Pod")).toBe(true);
      expect(isResourceType("deployments.apps")).toBe(true);
    });

    it("rejects leading digits and dashes", () => {
      expect(isResourceType("1pod")).toBe(false);
      expect(isResourceType("-pod")).toBe(false);
    });
  });

  describe("isCliNameArg", () => {
    it("accepts normal names and paths", () => {
      expect(isCliNameArg("some-release")).toBe(true);
      expect(isCliNameArg("1.2.3")).toBe(true);
      expect(isCliNameArg("path/to/chart")).toBe(true);
    });

    it("rejects option-looking arguments", () => {
      expect(isCliNameArg("-f")).toBe(false);
      expect(isCliNameArg("--kubeconfig=/tmp/x")).toBe(false);
    });
  });

  describe("isHelmChartReference", () => {
    it.each([
      "bitnami/nginx",
      "ingress-nginx/ingress-nginx",
      "nginx",
      "some-chart-1.0.0.tgz",
      "/tmp/chart.tgz",
    ])("accepts %s", (value) => {
      expect(isHelmChartReference(value)).toBe(true);
    });

    it.each([
      "-evil",
      "--",
      "repo/chart/extra",
      "Repo/nginx",
      "repo/Chart",
      "../../etc/passwd",
      "repo/",
      "/",
    ])("rejects %s", (value) => {
      expect(isHelmChartReference(value)).toBe(false);
    });
  });
});
