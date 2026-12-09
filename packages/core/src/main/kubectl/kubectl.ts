/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import fs from "fs";
import { ensureDir, pathExists } from "fs-extra";
import type { JoinPaths } from "../../common/path/join-paths.injectable";
import type { GetDirnameOfPath } from "../../common/path/get-dirname.injectable";
import type { Logger } from "@openlens/logger";
import type { ExecFile } from "../../common/fs/exec-file.injectable";
import { hasTypedProperty, isObject, isString, json } from "@openlens/utilities";

const initScriptVersionString = "# lens-initscript v3";

export interface KubectlDependencies {
  readonly directoryForKubectlBinaries: string;
  readonly kubectlBinaryName: string;
  readonly state: {
    readonly kubectlBinariesPath?: string;
  };
  readonly logger: Logger;
  joinPaths: JoinPaths;
  getDirnameOfPath: GetDirnameOfPath;
  execFile: ExecFile;
}

export class Kubectl {
  constructor(
    protected readonly dependencies: KubectlDependencies,
    /**
     * The version of the cluster that this kubectl instance is being created
     * for. kubectl itself is resolved from the operating system (PATH or the
     * path configured in preferences), so this is only used for diagnostics.
     */
    protected readonly clusterVersion: string,
  ) {}

  public getPath = async (): Promise<string> => {
    const pathFromPreferences = this.dependencies.state.kubectlBinariesPath;

    if (pathFromPreferences) {
      if (await this.checkBinary(pathFromPreferences)) {
        this.dependencies.logger.debug(`Using kubectl from preferences: ${pathFromPreferences}`);

        return pathFromPreferences;
      }

      /**
       * Deliberately do NOT silently fall back to a bare binary name here:
       * the user explicitly configured this location, so they should be told
       * that it does not work instead of the app silently using something
       * else (which may be a different or malicious binary).
       */
      throw new Error(`The kubectl binary configured in Preferences (${pathFromPreferences}) was not found or is not functional`);
    }

    // resolve kubectl through PATH
    if (!await this.checkBinary(this.dependencies.kubectlBinaryName)) {
      this.dependencies.logger.info(`kubectl was not found on this computer (looked up "${this.dependencies.kubectlBinaryName}" through PATH)`);

      throw new Error("kubectl was not found on this computer. Please install kubectl and make it available in PATH, or set its location in Preferences.");
    }

    // Resolve to an absolute path (via which/where) so that later consumers
    // (spawn, shell PATH manipulation) do not silently depend on PATH lookups.
    const resolvedPath = await this.resolveCommandPath(this.dependencies.kubectlBinaryName);

    return resolvedPath ?? this.dependencies.kubectlBinaryName;
  };

  /**
   * A bare command name (e.g. "kubectl", "kubectl.exe") is resolved by the OS
   * through PATH, unlike an absolute or relative path.
   */
  private isBareCommandName(path: string): boolean {
    return !path.includes("/") && !path.includes("\\");
  }

  private async resolveCommandPath(name: string): Promise<string | undefined> {
    const locator = process.platform === "win32" ? "where" : "which";
    const result = await this.dependencies.execFile(locator, [name]);

    if (!result.callWasSuccessful) {
      return undefined;
    }

    const firstLine = result.response.split("\n")[0]?.trim();

    return firstLine || undefined;
  }

  public async binDir() {    try {
      await this.writeInitScripts();

      return this.dependencies.directoryForKubectlBinaries;
    } catch (err) {
      this.dependencies.logger.error("Failed to get biniary directory", err);

      return "";
    }
  }

  /**
   * Checks that the given kubectl binary can be executed and answers with a
   * correctly shaped `kubectl version --client --output json` response.
   *
   * Note: when `path` is a bare binary name, execution goes through PATH and
   * existence is verified by actually executing it — a relative `pathExists()`
   * check would wrongly report PATH-installed commands as missing.
   */
  public async checkBinary(path: string) {
    if (!this.isBareCommandName(path)) {
      const exists = await pathExists(path).catch(() => false);

      if (!exists) {
        return false;
      }
    }

    const args = [
      "version",
      "--client",
      "--output", "json",
    ];
    const execResult = await this.dependencies.execFile(path, args);

    if (!execResult.callWasSuccessful) {
      const code = (execResult.error as { code?: string })?.code;

      if (code === "ENOENT") {
        this.dependencies.logger.info(`kubectl binary was not found at "${path}" (or is not available through PATH)`);
      } else if (code === "EACCES") {
        this.dependencies.logger.error(`kubectl binary at "${path}" is not executable (permission denied)`);
      } else {
        this.dependencies.logger.error(`Local kubectl failed to run properly (${execResult.error})`);
      }

      return false;
    }

    const parseResult = json.parse(execResult.response);

    if (!parseResult.callWasSuccessful) {
      this.dependencies.logger.error(`Local kubectl failed to run properly (${parseResult.error})`);

      return false;
    }

    const { response: output } = parseResult;

    if (
      !isObject(output)
      || !hasTypedProperty(output, "clientVersion", isObject)
      || !hasTypedProperty(output.clientVersion, "gitVersion", isString)
    ) {
      this.dependencies.logger.error(`Local kubectl failed to return correct shaped response`);

      return false;
    }

    this.dependencies.logger.debug(`Local kubectl is version ${output.clientVersion.gitVersion}`);

    return true;
  }

  /**
   * Returns true when a usable kubectl can be resolved on this computer.
   * Kept for compatibility with callers that only need a boolean answer.
   */
  public async ensureKubectl(): Promise<boolean> {
    try {
      await this.getPath();

      return true;
    } catch (error) {
      this.dependencies.logger.debug(`[KUBECTL]: could not ensure kubectl for cluster version ${this.clusterVersion}`, error);

      return false;
    }
  }

  protected async writeInitScripts() {
    const binariesDir = this.dependencies.directoryForKubectlBinaries;

    const pathFromPreferences = this.dependencies.state.kubectlBinariesPath;
    const kubectlPath = pathFromPreferences
      ? this.dependencies.getDirnameOfPath(pathFromPreferences)
      // kubectl is resolved through PATH, nothing extra to prepend
      : "";

    const bashScriptPath = this.dependencies.joinPaths(binariesDir, ".bash_set_path");
    const bashScript = [
      initScriptVersionString,
      "tempkubeconfig=\"$KUBECONFIG\"",
      "test -f \"/etc/profile\" && . \"/etc/profile\"",
      "if test -f \"$HOME/.bash_profile\"; then",
      "  . \"$HOME/.bash_profile\"",
      "elif test -f \"$HOME/.bash_login\"; then",
      "  . \"$HOME/.bash_login\"",
      "elif test -f \"$HOME/.profile\"; then",
      "  . \"$HOME/.profile\"",
      "fi",
      kubectlPath
        ? `export PATH="${kubectlPath}:${binariesDir}:$PATH"`
        : `export PATH="${binariesDir}:$PATH"`,
      'export KUBECONFIG="$tempkubeconfig"',
      `NO_PROXY=",\${NO_PROXY:-localhost},"`,
      `NO_PROXY="\${NO_PROXY//,localhost,/,}"`,
      `NO_PROXY="\${NO_PROXY//,127.0.0.1,/,}"`,
      `NO_PROXY="localhost,127.0.0.1\${NO_PROXY%,}"`,
      "export NO_PROXY",
      "unset tempkubeconfig",
    ].join("\n");

    const zshScriptPath = this.dependencies.joinPaths(binariesDir, ".zlogin");
    const zshScript = [
      initScriptVersionString,
      "tempkubeconfig=\"$KUBECONFIG\"",

      // restore previous ZDOTDIR
      "export ZDOTDIR=\"$OLD_ZDOTDIR\"",

      // source all the files
      "test -f \"$OLD_ZDOTDIR/.zshenv\" && . \"$OLD_ZDOTDIR/.zshenv\"",
      "test -f \"$OLD_ZDOTDIR/.zprofile\" && . \"$OLD_ZDOTDIR/.zprofile\"",
      "test -f \"$OLD_ZDOTDIR/.zlogin\" && . \"$OLD_ZDOTDIR/.zlogin\"",
      "test -f \"$OLD_ZDOTDIR/.zshrc\" && . \"$OLD_ZDOTDIR/.zshrc\"",

      // voodoo to replace any previous occurrences of kubectl path in the PATH
      `kubectlpath="${kubectlPath}"`,
      `binariesDir="${binariesDir}"`,
      kubectlPath
        ? `p=":$kubectlpath:"`
        : `p=":"`,
      "d=\":$PATH:\"",
      `d=\${d//$p/:}`,
      `d=\${d/#:/}`,
      kubectlPath
        ? `export PATH="$kubectlpath:$binariesDir:\${d/%:/}"`
        : `export PATH="$binariesDir:\${d/%:/}"`,
      "export KUBECONFIG=\"$tempkubeconfig\"",
      `NO_PROXY=",\${NO_PROXY:-localhost},"`,
      `NO_PROXY="\${NO_PROXY//,localhost,/,}"`,
      `NO_PROXY="\${NO_PROXY//,127.0.0.1,/,}"`,
      `NO_PROXY="localhost,127.0.0.1\${NO_PROXY%,}"`,
      "export NO_PROXY",
      "unset tempkubeconfig",
      "unset OLD_ZDOTDIR",
    ].join("\n");

    await ensureDir(binariesDir, 0o755);
    await Promise.all([
      fs.promises.writeFile(bashScriptPath, bashScript, { mode: 0o644 }),
      fs.promises.writeFile(zshScriptPath, zshScript, { mode: 0o644 }),
    ]);
  }
}
