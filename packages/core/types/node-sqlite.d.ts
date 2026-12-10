/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

/**
 * Minimal type surface of the built-in "node:sqlite" module (available from
 * Node >= 22.13 / >= 23.4; Electron 45 embeds Node 24). The installed
 * "@types/node" (v16) predates that module, so it is declared here.
 */

declare module "node:sqlite" {
  export type SQLiteValueType = null | number | bigint | string | Uint8Array;

  export interface StatementResult {
    changes: number | bigint;
    lastInsertRowid: number | bigint;
  }

  export class StatementSync {
    run(...params: SQLiteValueType[]): StatementResult;

    get(...params: SQLiteValueType[]): Record<string, SQLiteValueType> | undefined;

    all(...params: SQLiteValueType[]): Record<string, SQLiteValueType>[];
  }

  export class DatabaseSync {
    constructor(path: string, options?: { open?: boolean });

    exec(sql: string): void;

    prepare(sql: string): StatementSync;

    close(): void;
  }
}
