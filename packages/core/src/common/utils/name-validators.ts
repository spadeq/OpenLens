/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

/**
 * DNS-1123 label: alphanumeric with `-` inside, max 63 chars.
 * Valid for kubernetes resource names and namespaces.
 */
const dns1123LabelPattern = /^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/;

/**
 * DNS-1123 subdomain: dot separated labels, max 253 chars.
 * Valid for helm release / chart names.
 */
const dns1123SubdomainPattern = /^[a-z0-9]([-a-z0-9]*[a-z0-9])?(\.[a-z0-9]([-a-z0-9]*[a-z0-9])?)*$/;

/**
 * A resource type (kind name or plural resource), e.g. `Pod`, `deployments.apps`.
 */
const resourceTypePattern = /^[a-zA-Z][a-zA-Z0-9.]{0,62}$/;

/**
 * Guard for external CLI positional arguments (helm release names, chart
 * references, kubectl resource names...). Rejects anything that a shell would
 * interpret as an option (leading `-`) and characters outside the set that
 * real names use.
 */
const cliNameArgPattern = /^[A-Za-z0-9][A-Za-z0-9._+~/-]{0,252}$/;
const cliFilePathPattern = /^\/[A-Za-z0-9._+~/-]{1,400}$/;

export const isDns1123Label = (value: unknown): value is string =>
  typeof value === "string" && dns1123LabelPattern.test(value);

export const isDns1123Subdomain = (value: unknown): value is string =>
  typeof value === "string" && value.length <= 253 && dns1123SubdomainPattern.test(value);

export const isResourceType = (value: unknown): value is string =>
  typeof value === "string" && resourceTypePattern.test(value);

export const isCliNameArg = (value: unknown): value is string =>
  typeof value === "string" && cliNameArgPattern.test(value);

/**
 * A helm chart reference as passed to `helm install`:
 * - "<chart>" (in a configured repo context),
 * - "<repo>/<chart>" (both DNS-1123 labels),
 * - a local path reference (no leading "-", no "..", no control characters).
 */
export const isHelmChartReference = (value: unknown): value is string => {
  if (typeof value !== "string" || value.length === 0 || value.length > 400) {
    return false;
  }

  // local chart file paths (e.g. /tmp/chart.tgz) are validated as CLI
  // arguments: no leading "-", no traversal
  if (value.startsWith("/")) {
    return cliFilePathPattern.test(value) && !value.includes("..");
  }

  const [repo, chart, ...rest] = value.split("/");

  // more than one "/" is not a valid repo/chart reference
  if (rest.length > 0) {
    return false;
  }

  if (chart !== undefined) {
    return isDns1123Label(repo) && isDns1123Label(chart);
  }

  // single-segment reference: either a bare chart name or a local file name
  const isChartName = isDns1123Subdomain(value);
  const isLocalFileName = cliNameArgPattern.test(value) && !value.startsWith("..");

  return isChartName || isLocalFileName;
};
