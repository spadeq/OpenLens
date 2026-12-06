/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import { formatDuration } from "@openlens/utilities";
import moment from "moment";
import { parseExpression } from "cron-parser";
import type { ObjectReference, NamespaceScopedMetadata } from "../api-types";
import { KubeObject } from "../kube-object";
import type { JobTemplateSpec } from "../types/job-template-spec";

export interface CronJobSpec {
  concurrencyPolicy?: string;
  failedJobsHistoryLimit?: number;
  jobTemplate?: JobTemplateSpec;
  schedule: string;
  startingDeadlineSeconds?: number;
  successfulJobsHistoryLimit?: number;
  suspend?: boolean;
}

export interface CronJobStatus {
  lastScheduleTime?: string;
  lastSuccessfulTime?: string;
  active?: ObjectReference[];
}

export class CronJob extends KubeObject<NamespaceScopedMetadata, CronJobStatus, CronJobSpec> {
  static readonly kind = "CronJob";

  static readonly namespaced = true;

  static readonly apiBase = "/apis/batch/v1/cronjobs";

  getSuspendFlag() {
    return (this.spec.suspend ?? false).toString();
  }

  getLastScheduleTime() {
    if (!this.status?.lastScheduleTime) {
      return "-";
    }
    const diff = moment().diff(this.status.lastScheduleTime);

    return formatDuration(diff, true);
  }

  getSchedule() {
    return this.spec.schedule;
  }

  isNeverRun() {
    const schedule = this.getSchedule();
    const daysInMonth = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    const stamps = schedule.split(" ");
    const day = Number(stamps[stamps.length - 3]); // 1-31
    const month = Number(stamps[stamps.length - 2]); // 1-12

    if (schedule.startsWith("@")) {
      return false;
    }

    return day > daysInMonth[month - 1];
  }

  isSuspend() {
    return this.spec.suspend;
  }

  /**
   * Returns the next time the cron schedule triggers a new job (in local time),
   * or undefined when it cannot be determined (suspended, invalid or
   * unsupported schedule such as "@every 5m").
   */
  getNextScheduleTime(): Date | undefined {
    if (this.isSuspend()) {
      return undefined;
    }

    const schedule = this.getSchedule();

    if (!schedule) {
      return undefined;
    }

    try {
      return parseExpression(parseCronSchedule(schedule)).next().toDate();
    } catch {
      return undefined;
    }
  }

  getNextScheduleTimeText(): string {
    const next = this.getNextScheduleTime();

    return next ? moment(next).format("YYYY-MM-DD HH:mm") : "-";
  }
}

const cronDescriptors: Record<string, string> = {
  "@yearly": "0 0 1 1 *",
  "@annually": "0 0 1 1 *",
  "@monthly": "0 0 1 * *",
  "@weekly": "0 0 * * 0",
  "@daily": "0 0 * * *",
  "@midnight": "0 0 * * *",
  "@hourly": "0 * * * *",
};

function parseCronSchedule(schedule: string): string {
  const descriptor = cronDescriptors[schedule.trim().toLowerCase()];

  if (descriptor) {
    return descriptor;
  }

  // Kubernetes (robfig/cron) allows "?" in day-of-month / day-of-week, meaning the same as "*"
  return schedule.replace(/\?/g, "*");
}
