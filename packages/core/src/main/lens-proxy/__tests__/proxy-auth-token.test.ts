/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { extractProxyAuthTokens, isValidProxyAuthToken } from "../proxy-auth-token";

describe("isValidProxyAuthToken", () => {
  const expected = "ffGUUQOIc/F2CYB+KMt+NgUAiwsfBWN5mUSfAd1pFTQ=";

  it("accepts the correct token", () => {
    expect(isValidProxyAuthToken(expected, expected)).toBe(true);
  });

  it("accepts the token after query-parameter percent-decoding", () => {
    // terminal-api.ts sends the token as an "auth" query parameter, where
    // URL-encoding produces "%2F", "%2B" and "%3D" for "/", "+" and "=".
    // The verify injectable decodes it via URL.searchParams before comparing.
    const encoded = encodeURIComponent(expected);

    expect(encoded).toBe("ffGUUQOIc%2FF2CYB%2BKMt%2BNgUAiwsfBWN5mUSfAd1pFTQ%3D");
    expect(isValidProxyAuthToken(expected, decodeURIComponent(encoded))).toBe(true);
  });

  it("rejects a wrong token of the same length", () => {
    expect(isValidProxyAuthToken(expected, expected.slice(0, -1) + "A")).toBe(false);
  });

  it("rejects missing or wrongly sized tokens", () => {
    expect(isValidProxyAuthToken(expected, undefined)).toBe(false);
    expect(isValidProxyAuthToken(expected, null)).toBe(false);
    expect(isValidProxyAuthToken(expected, "")).toBe(false);
    expect(isValidProxyAuthToken(expected, "short")).toBe(false);
  });

  it("rejects when the expected token is empty", () => {
    expect(isValidProxyAuthToken("", "")).toBe(false);
  });
});

describe("extractProxyAuthTokens", () => {
  const token = "ffGUUQOIc/F2CYB+KMt+NgUAiwsfBWN5mUSfAd1pFTQ=";

  it("extracts the x-lens-auth-token header", () => {
    expect(extractProxyAuthTokens({ "x-lens-auth-token": token }, undefined)).toEqual([token]);
  });

  it("extracts the Authorization Bearer token (kubectl via proxy kubeconfig)", () => {
    expect(extractProxyAuthTokens({ authorization: `Bearer ${token}` }, undefined)).toEqual([token]);
  });

  it("ignores a non-Bearer authorization header", () => {
    expect(extractProxyAuthTokens({ authorization: "Basic bGVucypmYWtl" }, undefined)).toEqual([]);
  });

  it("is case-sensitive about the Bearer prefix", () => {
    expect(extractProxyAuthTokens({ authorization: `bearer ${token}` }, undefined)).toEqual([]);
  });

  it("extracts the auth query parameter (WebSocket upgrade)", () => {
    const url = `/api?id=some-tab&auth=${encodeURIComponent(token)}`;

    expect(extractProxyAuthTokens({}, url)).toEqual([token]);
  });

  it("returns the header first when several sources are present", () => {
    const url = `/api?auth=${encodeURIComponent(token)}`;

    expect(extractProxyAuthTokens({ "x-lens-auth-token": token, authorization: `Bearer ${token}` }, url)).toEqual([
      token,
      token,
      token,
    ]);
  });

  it("takes the first value of a repeated header", () => {
    expect(extractProxyAuthTokens({ "x-lens-auth-token": [token, "other"] }, undefined)).toEqual([token]);
  });

  it("returns an empty list when nothing is presented", () => {
    expect(extractProxyAuthTokens({}, undefined)).toEqual([]);
  });
});
