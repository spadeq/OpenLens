/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import { getClusterIdFromHost } from "../cluster-id-url-parsing";

describe("getClusterIdFromHost", () => {
  const clusterFakeId = "fe540901-0bd6-4f6c-b472-bce1559d7c4a";

  it("should return undefined for non cluster frame hosts", () => {
    expect(getClusterIdFromHost("lens.app:45345")).toBeUndefined();
  });

  it("should return ClusterId for exact cluster frame hosts", () => {
    expect(getClusterIdFromHost(`${clusterFakeId}.lens.app:59110`)).toBe(clusterFakeId);
    expect(getClusterIdFromHost(`${clusterFakeId}.lens.app`)).toBe(clusterFakeId);
  });

  it("should return undefined for hosts with additional subdomains", () => {
    expect(getClusterIdFromHost(`abc.${clusterFakeId}.lens.app:59110`)).toBeUndefined();
    expect(getClusterIdFromHost(`abc.def.${clusterFakeId}.lens.app:59110`)).toBeUndefined();
    expect(getClusterIdFromHost(`${clusterFakeId}.lens.app.evil.com:59110`)).toBeUndefined();
  });

  it("should return undefined for non lens.app suffixes", () => {
    expect(getClusterIdFromHost(`${clusterFakeId}.localhost:45345`)).toBeUndefined();
    expect(getClusterIdFromHost(`${clusterFakeId}.evil.com:45345`)).toBeUndefined();
    expect(getClusterIdFromHost(`lens.app:45345`)).toBeUndefined();
  });
});
