/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import autoBind from "auto-bind";
import type {
  KubeJsonApiData,
  KubeObjectMetadata,
  KubeObjectScope,
  NamespaceScopedMetadata,
  ObjectReference,
} from "../api-types";
import { KubeObject } from "../kube-object";
import type { EndpointConditions, EndpointHints, EndpointPort } from "./endpoint";

export interface EndpointSliceEndpoint {
  addresses: string[];
  conditions?: EndpointConditions;
  hints?: EndpointHints;
  hostname?: string;
  nodeName?: string;
  targetRef?: ObjectReference;
  zone?: string;
}

export interface EndpointSliceData extends KubeJsonApiData<KubeObjectMetadata<KubeObjectScope.Namespace>, void, void> {
  addressType?: string;
  endpoints?: EndpointSliceEndpoint[];
  ports?: EndpointPort[];
}

export class EndpointSlice extends KubeObject<NamespaceScopedMetadata, void, void> {
  static kind = "EndpointSlice";

  static namespaced = true;

  static apiBase = "/apis/discovery.k8s.io/v1/endpointslices";

  addressType?: string;

  endpoints?: EndpointSliceEndpoint[];

  ports?: EndpointPort[];

  constructor({ addressType, endpoints, ports, ...rest }: EndpointSliceData) {
    super(rest);
    autoBind(this);
    this.addressType = addressType;
    this.endpoints = endpoints;
    this.ports = ports;
  }

  getAddressType(): string {
    return this.addressType ?? "";
  }

  getEndpointAddresses(): string {
    return (
      this.endpoints
        ?.flatMap(({ addresses = [] }) => addresses)
        .join(", ") ?? ""
    );
  }

  getPorts(): string {
    return (
      this.ports
        ?.map(({ name, port, protocol }) => [port, name, protocol].filter(Boolean).join("/"))
        .join(", ") ?? ""
    );
  }
}
