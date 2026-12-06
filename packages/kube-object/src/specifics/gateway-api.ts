/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import type {
  ClusterScopedMetadata,
  KubeJsonApiData,
  KubeObjectMetadata,
  KubeObjectScope,
  NamespaceScopedMetadata,
} from "../api-types";
import { KubeObject } from "../kube-object";

// Shared Gateway API (gateway.networking.k8s.io) types

export type KubeCondition = {
  type: string;
  status: "True" | "False" | "Unknown";
  reason?: string;
  message?: string;
  observedGeneration?: number;
  lastTransitionTime?: string;
};

export type ParentReference = {
  group?: string;
  kind?: string;
  name: string;
  namespace?: string;
  sectionName?: string;
  port?: number;
};

export type BackendObjectReference = {
  group?: string;
  kind?: string;
  name: string;
  namespace?: string;
  port?: number;
  weight?: number;
};

export type BackendRef = BackendObjectReference & {
  filters?: unknown[];
};

export type HTTPPathMatch = {
  type?: string;
  value?: string;
};

export type HTTPHeaderMatch = {
  type?: string;
  name: string;
  value: string;
};

export type HTTPQueryParamMatch = {
  type?: string;
  name: string;
  value: string;
};

export type HTTPRouteMatch = {
  path?: HTTPPathMatch;
  headers?: HTTPHeaderMatch[];
  queryParams?: HTTPQueryParamMatch[];
  method?: string;
};

export type HTTPRouteFilter = {
  type?: string;
  [key: string]: unknown;
};

export type HTTPRouteRule = {
  matches?: HTTPRouteMatch[];
  filters?: HTTPRouteFilter[];
  backendRefs?: BackendRef[];
  timeouts?: unknown;
};

export type HTTPRouteSpec = {
  hostnames?: string[];
  parentRefs?: ParentReference[];
  rules?: HTTPRouteRule[];
};

export type GRPCMethodMatch = {
  type?: string;
  service?: string;
  method?: string;
};

export type GRPCRouteMatch = {
  method?: GRPCMethodMatch;
  headers?: HTTPHeaderMatch[];
};

export type GRPCRouteRule = {
  matches?: GRPCRouteMatch[];
  filters?: HTTPRouteFilter[];
  backendRefs?: BackendRef[];
  timeouts?: unknown;
};

export type GRPCRouteSpec = {
  hostnames?: string[];
  parentRefs?: ParentReference[];
  rules?: GRPCRouteRule[];
};

export type L4RouteSpec = {
  parentRefs?: ParentReference[];
};

export type GatewayAllowedRoutes = {
  kinds?: { group?: string; kind: string }[];
  namespaces?: { from: string; selector?: unknown }[];
};

export type GatewayListener = {
  name: string;
  hostname?: string;
  port: number;
  protocol: string;
  tls?: unknown;
  allowedRoutes?: GatewayAllowedRoutes;
  conditions?: KubeCondition[];
};

export type GatewayAddress = {
  type?: string;
  value: string;
};

export type GatewaySpec = {
  gatewayClassName: string;
  listeners?: GatewayListener[];
  addresses?: GatewayAddress[];
};

export type GatewayStatus = {
  addresses?: GatewayAddress[];
  conditions?: KubeCondition[];
};

export type ReferenceGrantFrom = {
  group: string;
  kind: string;
  namespace: string;
};

export type ReferenceGrantTo = {
  group: string;
  kind: string;
  name?: string;
};

export type ReferenceGrantSpec = {
  from: ReferenceGrantFrom[];
  to: ReferenceGrantTo[];
};

export type BackendTLSTargetRef = {
  group?: string;
  kind: string;
  name: string;
  namespace?: string;
  sectionName?: string;
};

export type BackendTLSPolicyValidation = {
  hostname?: string;
  wellKnownCACertificates?: string;
  caCertificateRefs?: BackendTLSTargetRef[];
};

export type BackendTLSPolicySpec = {
  targetRefs: BackendTLSTargetRef[];

  // `validation` is a single object in the Gateway API spec, NOT an array.
  // See https://gateway-api.sigs.k8s.io/reference/gateway.networking.k8s.io/v1beta1/#BackendTLSPolicySpec
  validation?: BackendTLSPolicyValidation;
};

export type ListenerSetListener = {
  name: string;
  hostname?: string;
  port?: number;
  protocol?: string;
  tls?: unknown;
  allowedRoutes?: GatewayAllowedRoutes;
};

export type ListenerSetSpec = {
  parentRef?: ParentReference;
  listeners?: ListenerSetListener[];
};

export type GatewayApiRouteStatus = {
  parents?: {
    parentRef?: ParentReference;
    controllerName?: string;
    conditions?: KubeCondition[];
  }[];
};

const parentRefText = (ref: ParentReference): string => {
  const group = ref.group ?? "";
  const kind = ref.kind ?? "Gateway";
  const namespace = ref.namespace ? `.${ref.namespace}` : "";
  const sectionName = ref.sectionName ? `/${ref.sectionName}` : "";

  return `${group ? `${group}/` : ""}${kind}${namespace}/${ref.name}${sectionName}`;
};

const conditionListText = (conditions: KubeCondition[] | undefined): string =>
  (conditions ?? []).map(({ type, status }) => `${type}=${status}`).join(", ");

const backendRefText = (ref: BackendRef): string => {
  const group = ref.group ?? "";
  const kind = ref.kind ?? "Service";
  const namespace = ref.namespace ? `.${ref.namespace}` : "";

  return `${group ? `${group}/` : ""}${kind}${namespace}/${ref.name}${ref.port ? `:${ref.port}` : ""} (w=${ref.weight ?? 1})`;
};

// GatewayClass is cluster-scoped.

export interface GatewayClassSpec {
  controllerName?: string;
  description?: string;
}

export interface GatewayClassStatus {
  conditions?: KubeCondition[];
  supportedFeatures?: { name: string }[];
}

export interface GatewayClassData extends KubeJsonApiData<KubeObjectMetadata<KubeObjectScope.Cluster>, GatewayClassStatus, GatewayClassSpec> {
}

export class GatewayClass extends KubeObject<ClusterScopedMetadata, GatewayClassStatus, GatewayClassSpec> {
  static kind = "GatewayClass";

  static namespaced = false;

  static apiBase = "/apis/gateway.networking.k8s.io/v1/gatewayclasses";

  constructor(data: GatewayClassData) {
    super(data);
  }

  getControllerName(): string {
    return this.spec?.controllerName ?? "";
  }

  getDescription(): string {
    return this.spec?.description ?? "";
  }

  getConditions(): KubeCondition[] {
    return this.status?.conditions ?? [];
  }

  getConditionsText(): string {
    return conditionListText(this.getConditions());
  }

  getAccepted(): string {
    return this.getConditions().find(({ type }) => type === "Accepted")?.status ?? "";
  }
}

// Gateway is namespaced.

export interface GatewayData extends KubeJsonApiData<KubeObjectMetadata<KubeObjectScope.Namespace>, GatewayStatus, GatewaySpec> {
}

export class Gateway extends KubeObject<NamespaceScopedMetadata, GatewayStatus, GatewaySpec> {
  static kind = "Gateway";

  static namespaced = true;

  static apiBase = "/apis/gateway.networking.k8s.io/v1/gateways";



  constructor(data: GatewayData) {
    super(data);
  }

  getClassName(): string {
    return this.spec?.gatewayClassName ?? "";
  }

  getListeners(): GatewayListener[] {
    return this.spec?.listeners ?? [];
  }

  getListenerText(): string {
    return this.getListeners()
      .map(({ name, port, protocol }) => `${name} (${port}/${protocol})`)
      .join(", ");
  }

  getAddresses(): string {
    return (this.status?.addresses ?? (this.spec?.addresses ?? []))
      .map(({ value }) => value)
      .join(", ");
  }

  getConditions(): KubeCondition[] {
    return this.status?.conditions ?? [];
  }

  getConditionsText(): string {
    return conditionListText(this.getConditions());
  }

  getProgrammed(): string {
    return this.getConditions().find(({ type }) => type === "Programmed")?.status ?? "";
  }

  getListenerCount(): number {
    return this.getListeners().length;
  }
}

// HTTPRoute is namespaced (v1).

export interface HTTPRouteData extends KubeJsonApiData<KubeObjectMetadata<KubeObjectScope.Namespace>, GatewayApiRouteStatus, HTTPRouteSpec> {
}

export class HTTPRoute extends KubeObject<NamespaceScopedMetadata, GatewayApiRouteStatus, HTTPRouteSpec> {
  static kind = "HTTPRoute";

  static namespaced = true;

  static apiBase = "/apis/gateway.networking.k8s.io/v1/httproutes";



  constructor(data: HTTPRouteData) {
    super(data);
  }

  getHostnames(): string {
    return (this.spec?.hostnames ?? []).join(", ");
  }

  getParentRefs(): string {
    return (this.spec?.parentRefs ?? []).map(parentRefText).join(", ");
  }

  getRules(): HTTPRouteRule[] {
    return this.spec?.rules ?? [];
  }

  getRulesCount(): number {
    return this.getRules().length;
  }

  getParentNames(): string {
    return (this.spec?.parentRefs ?? [])
      .filter(ref => (ref.group ?? "gateway.networking.k8s.io") === "gateway.networking.k8s.io" && (ref.kind ?? "Gateway") === "Gateway")
      .map(ref => ref.name)
      .join(", ");
  }
}

// GRPCRoute is namespaced (v1).

export interface GRPCRouteData extends KubeJsonApiData<KubeObjectMetadata<KubeObjectScope.Namespace>, GatewayApiRouteStatus, GRPCRouteSpec> {
}

export class GRPCRoute extends KubeObject<NamespaceScopedMetadata, GatewayApiRouteStatus, GRPCRouteSpec> {
  static kind = "GRPCRoute";

  static namespaced = true;

  static apiBase = "/apis/gateway.networking.k8s.io/v1/grpcroutes";



  constructor(data: GRPCRouteData) {
    super(data);
  }

  getHostnames(): string {
    return (this.spec?.hostnames ?? []).join(", ");
  }

  getParentRefs(): string {
    return (this.spec?.parentRefs ?? []).map(parentRefText).join(", ");
  }

  getRules(): GRPCRouteRule[] {
    return this.spec?.rules ?? [];
  }

  getRulesCount(): number {
    return this.getRules().length;
  }

  getParentNames(): string {
    return (this.spec?.parentRefs ?? [])
      .filter(ref => (ref.group ?? "gateway.networking.k8s.io") === "gateway.networking.k8s.io" && (ref.kind ?? "Gateway") === "Gateway")
      .map(ref => ref.name)
      .join(", ");
  }
}

// TCPRoute / UDPRoute / TLSRoute are namespaced (v1alpha2, experimental channel).

export interface L4RouteData extends KubeJsonApiData<KubeObjectMetadata<KubeObjectScope.Namespace>, GatewayApiRouteStatus, L4RouteSpec> {
}

export class TCPRoute extends KubeObject<NamespaceScopedMetadata, GatewayApiRouteStatus, L4RouteSpec> {
  static kind = "TCPRoute";

  static namespaced = true;

  static apiBase = "/apis/gateway.networking.k8s.io/v1alpha2/tcproutes";



  constructor(data: L4RouteData) {
    super(data);
  }

  getParentRefs(): string {
    return (this.spec?.parentRefs ?? []).map(parentRefText).join(", ");
  }
}

export class UDPRoute extends KubeObject<NamespaceScopedMetadata, GatewayApiRouteStatus, L4RouteSpec> {
  static kind = "UDPRoute";

  static namespaced = true;

  static apiBase = "/apis/gateway.networking.k8s.io/v1alpha2/udproutes";



  constructor(data: L4RouteData) {
    super(data);
  }

  getParentRefs(): string {
    return (this.spec?.parentRefs ?? []).map(parentRefText).join(", ");
  }
}

export class TLSRoute extends KubeObject<NamespaceScopedMetadata, GatewayApiRouteStatus, L4RouteSpec> {
  static kind = "TLSRoute";

  static namespaced = true;

  static apiBase = "/apis/gateway.networking.k8s.io/v1alpha2/tlsroutes";



  constructor(data: L4RouteData) {
    super(data);
  }

  getParentRefs(): string {
    return (this.spec?.parentRefs ?? []).map(parentRefText).join(", ");
  }
}

// ReferenceGrant is namespaced (v1beta1 in standard channel, v1alpha2 fallback).

export interface ReferenceGrantData extends KubeJsonApiData<KubeObjectMetadata<KubeObjectScope.Namespace>, void, ReferenceGrantSpec> {
}

export class ReferenceGrant extends KubeObject<NamespaceScopedMetadata, void, ReferenceGrantSpec> {
  static kind = "ReferenceGrant";

  static namespaced = true;

  static apiBase = "/apis/gateway.networking.k8s.io/v1beta1/referencegrants";


  constructor(data: ReferenceGrantData) {
    super(data);
  }

  getFrom(): string {
    return (this.spec?.from ?? [])
      .map(({ group, kind, namespace }) => `${group ? `${group}/` : ""}${kind}.${namespace}`)
      .join(", ");
  }

  getTo(): string {
    return (this.spec?.to ?? [])
      .map(({ group, kind, name }) => `${group ? `${group}/` : ""}${kind}${name ? `/${name}` : ""}`)
      .join(", ");
  }
}

// BackendTLSPolicy is namespaced (v1beta1 in standard channel).

export interface BackendTLSPolicyData extends KubeJsonApiData<KubeObjectMetadata<KubeObjectScope.Namespace>, void, BackendTLSPolicySpec> {
}

export class BackendTLSPolicy extends KubeObject<NamespaceScopedMetadata, void, BackendTLSPolicySpec> {
  static kind = "BackendTLSPolicy";

  static namespaced = true;

  static apiBase = "/apis/gateway.networking.k8s.io/v1beta1/backendtlspolicies";


  constructor(data: BackendTLSPolicyData) {
    super(data);
  }

  getTargetRefs(): string {
    return (this.spec?.targetRefs ?? [])
      .map(({ kind, name }) => `${kind}/${name}`)
      .join(", ");
  }

  getValidationText(): string {
    const validation = this.spec?.validation;

    if (!validation) {
      return "-";
    }

    return validation.hostname ?? validation.wellKnownCACertificates ?? "-";
  }
}

// ListenerSet is namespaced (v1alpha2, experimental channel).

export interface ListenerSetData extends KubeJsonApiData<KubeObjectMetadata<KubeObjectScope.Namespace>, GatewayStatus, ListenerSetSpec> {
}

export class ListenerSet extends KubeObject<NamespaceScopedMetadata, GatewayStatus, ListenerSetSpec> {
  static kind = "ListenerSet";

  static namespaced = true;

  static apiBase = "/apis/gateway.networking.k8s.io/v1alpha2/listenersets";



  constructor(data: ListenerSetData) {
    super(data);
  }

  getParentRef(): string {
    return this.spec?.parentRef ? parentRefText(this.spec.parentRef) : "";
  }

  getListenerText(): string {
    return (this.spec?.listeners ?? [])
      .map(({ name, port, protocol }) => `${name} (${[port, protocol].filter(Boolean).join("/")})`)
      .join(", ");
  }

  getAddresses(): string {
    return (this.status?.addresses ?? []).map(({ value }) => value).join(", ");
  }
}

export { parentRefText, backendRefText };
