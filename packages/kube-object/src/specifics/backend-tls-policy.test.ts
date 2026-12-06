/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import { BackendTLSPolicy } from "./gateway-api";

// Shape below mirrors a real BackendTLSPolicy object served by the
// gateway.networking.k8s.io/v1beta1 API (spec.validation is a single object).

const realShapedPolicy = {
  apiVersion: "gateway.networking.k8s.io/v1beta1",
  kind: "BackendTLSPolicy",
  metadata: {
    name: "example-backend-tls-policy",
    namespace: "default",
    resourceVersion: "1",
    selfLink: "/apis/gateway.networking.k8s.io/v1beta1/namespaces/default/backendtlspolicies/example-backend-tls-policy",
    uid: "b6a5fb6e-c68e-4d25-a561-4b2b1a2d1a2d",
  },
  spec: {
    targetRefs: [
      {
        group: "",
        kind: "Service",
        name: "example-backend",
      },
    ],
    validation: {
      hostname: "example.com",
      wellKnownCACertificates: "Local",
    },
  },
};

describe("BackendTLSPolicy tests", () => {
  describe("with a real CRD-shaped object", () => {
    let policy: BackendTLSPolicy;

    beforeEach(() => {
      policy = new BackendTLSPolicy(realShapedPolicy as never);
    });

    it("should not throw when reading validation", () => {
      expect(() => policy.getValidationText()).not.toThrow();
    });

    it("should prefer the hostname as validation text", () => {
      expect(policy.getValidationText()).toBe("example.com");
    });

    it("should expose the target refs", () => {
      expect(policy.getTargetRefs()).toBe("Service/example-backend");
    });
  });

  describe("when validation is missing", () => {
    it("should return a dash", () => {
      const policy = new BackendTLSPolicy({
        ...realShapedPolicy,
        spec: {
          targetRefs: realShapedPolicy.spec.targetRefs,
        },
      } as never);

      expect(policy.getValidationText()).toBe("-");
    });
  });

  describe("when validation only carries wellKnownCACertificates", () => {
    it("should fall back to the well known certificates value", () => {
      const policy = new BackendTLSPolicy({
        ...realShapedPolicy,
        spec: {
          targetRefs: realShapedPolicy.spec.targetRefs,
          validation: {
            wellKnownCACertificates: "Local",
          },
        },
      } as never);

      expect(policy.getValidationText()).toBe("Local");
    });
  });
});
