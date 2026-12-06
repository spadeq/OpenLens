#!/usr/bin/env node
/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */
import { FileHandle, readFile, stat, chmod } from "fs/promises";
import type { WriteStream } from "fs";
import { constants, createReadStream } from "fs";
import { open, mkdir, unlink } from "fs/promises";
import path from "path";
import { promisify } from "util";
import { pipeline as _pipeline, Transform, Writable } from "stream";
import { createHash } from "crypto";
import type { SingleBar } from "cli-progress";
import { MultiBar } from "cli-progress";
import { extract } from "tar-stream";
import gunzip from "gunzip-maybe";
import fetch from "node-fetch"
import z from "zod";
import arg from "arg";
import { arch } from "process";

const options = arg({
  "--package": String,
  "--base-dir": String,
});

type Options = typeof options;

const assertOption = <Key extends keyof Options>(key: Key): NonNullable<Options[Key]> => {
  const raw = options[key];

  if (raw === undefined) {
    console.error(`missing ${key} option`);
    process.exit(1);
  }

  return raw;
};

const joinWithInitCwd = (relativePath: string): string => {
  const { INIT_CWD } = process.env;

  if (!INIT_CWD) {
    return relativePath;
  }

  return path.join(INIT_CWD, relativePath);
};

const pathToPackage = joinWithInitCwd(assertOption("--package"));
const pathToBaseDir = joinWithInitCwd(assertOption("--base-dir"));

function setTimeoutFor(controller: AbortController, timeout: number): void {
  const handle = setTimeout(() => controller.abort(), timeout);

  controller.signal.addEventListener("abort", () => clearTimeout(handle));
}

const pipeline = promisify(_pipeline);

const getBinaryName = (binaryName: string, { forPlatform }: { forPlatform : string }) => {
  if (forPlatform === "windows") {
    return `${binaryName}.exe`;
  }

  return binaryName;
};

interface BinaryDownloaderArgs {
  readonly version: string;
  readonly platform: SupportedPlatform;
  readonly downloadArch: string;
  readonly fileArch: string;
  readonly binaryName: string;
  readonly baseDir: string;
}

abstract class BinaryDownloader {
  protected abstract readonly url: string;
  protected abstract readonly checksumUrl: string;
  protected readonly bar: SingleBar;
  protected readonly target: string;

  protected getTransformStreams(file: Writable): (NodeJS.ReadWriteStream | NodeJS.WritableStream)[] {
    return [file];
  }

  constructor(public readonly args: BinaryDownloaderArgs, multiBar: MultiBar) {
    this.bar = multiBar.create(1, 0, args);
    this.target = path.join(args.baseDir, args.platform, args.fileArch, args.binaryName);
  }

  protected async fetchExpectedChecksum(signal: AbortSignal): Promise<string> {
    const response = await fetch(this.checksumUrl, { signal });

    if (!response.ok) {
      throw new Error(`failed to fetch checksum file ${this.checksumUrl}: ${response.status} ${response.statusText}`);
    }

    const text = await response.text();
    // Checksum files are either a bare digest or "<digest>  <filename>".
    const digest = text.trim().split(/\s+/)[0]?.toLowerCase() ?? "";

    if (!/^[0-9a-f]{64}$/.test(digest)) {
      throw new Error(`checksum file ${this.checksumUrl} did not contain a sha256 digest: "${text.slice(0, 80)}"`);
    }

    return digest;
  }

  async ensureBinary(): Promise<void> {
    if (process.env.LENS_SKIP_DOWNLOAD_BINARIES === "true") {
      return;
    }

    const controller = new AbortController();

    setTimeoutFor(controller, 15 * 60 * 1000);

    // Verify integrity of an already present binary before keeping it: this
    // both protects against tampered files and makes re-installs skip the
    // download when the binary is intact.
    try {
      const existingDigest = await hashFile(this.target);
      const expectedDigest = await this.fetchExpectedChecksum(controller.signal);

      if (existingDigest === expectedDigest) {
        await chmod(this.target, 0o755);
        this.bar.setTotal(1);
        this.bar.increment(1); // mark as finished

        return;
      }

      console.error(`checksum mismatch for ${this.target}: removing and re-downloading`);
      await unlink(this.target);
    } catch (error) {
      const code = (error as { code?: string })?.code;

      if (code !== "ENOENT") {
        // Any other problem while checking the existing file (unreadable
        // file, checksum fetch failure, ...) is non-fatal here: the download
        // path below re-raises real failures after re-downloading.
        console.error(`could not verify existing binary ${this.target}: ${String(error)}`);
      }
    }

    const expectedDigest = await this.fetchExpectedChecksum(controller.signal);
    const stream = await fetch(this.url, {
      signal: controller.signal,
    });
    const total = Number(stream.headers.get("content-length"));
    const bar = this.bar;
    const hash = createHash("sha256");
    let fileHandle: FileHandle | undefined = undefined;

    if (isNaN(total)) {
      throw new Error("no content-length header was present");
    }

    bar.setTotal(total);

    await mkdir(path.dirname(this.target), {
      mode: 0o755,
      recursive: true,
    });

    try {
      /**
       * This is necessary because for some reason `createWriteStream({ flags: "wx" })`
       * was throwing someplace else and not here
       */
      const handle = fileHandle = await open(this.target, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL);

      if (!stream.body) {
        throw new Error("no body on stream");
      }

      await pipeline(
        stream.body,
        new Transform({
          transform(chunk, encoding, callback) {
            bar.increment(chunk.length);
            hash.update(chunk);
            this.push(chunk);
            callback();
          },
        }),
        ...this.getTransformStreams(new Writable({
          write(chunk, encoding, cb) {
            handle.write(chunk)
              .then(() => cb())
              .catch(cb);
          },
        })),
      );
      await fileHandle.chmod(0o755);
      await fileHandle.close();
      fileHandle = undefined;

      // For archives (helm) the hash covers the downloaded archive itself,
      // which is what the published checksum describes.
      const actualDigest = hash.digest("hex");

      if (actualDigest !== expectedDigest) {
        await unlink(this.target);
        throw new Error(`checksum mismatch for ${this.target}: expected ${expectedDigest}, got ${actualDigest}`);
      }
    } catch (error) {
      await fileHandle?.close();

      if ((error as any)?.code === "EEXIST") {
        bar.increment(total); // mark as finished
        controller.abort(); // stop trying to download
      } else {
        await unlink(this.target);
        throw error;
      }
    }
  }
}

const hashFile = async (filePath: string): Promise<string> => {
  await stat(filePath); // surface ENOENT cleanly
  const hash = createHash("sha256");

  await pipeline(createReadStream(filePath), hash);

  return hash.digest("hex");
};

class LensK8sProxyDownloader extends BinaryDownloader {
  protected readonly url: string;
  protected readonly checksumUrl: string;

  constructor(args: Omit<BinaryDownloaderArgs, "binaryName">, bar: MultiBar) {
    const binaryName = getBinaryName("lens-k8s-proxy", { forPlatform: args.platform });

    super({ ...args, binaryName }, bar);
    this.url = `https://github.com/Open-Lens/lens-k8s-proxy/releases/download/v${args.version}/lens-k8s-proxy-${args.platform}-${args.downloadArch}`;
    this.checksumUrl = `${this.url}.sha256`;
  }
}

class KubectlDownloader extends BinaryDownloader {
  protected readonly url: string;
  protected readonly checksumUrl: string;

  constructor(args: Omit<BinaryDownloaderArgs, "binaryName">, bar: MultiBar) {
    const binaryName = getBinaryName("kubectl", { forPlatform: args.platform });

    super({ ...args, binaryName }, bar);
    this.url = `https://storage.googleapis.com/kubernetes-release/release/v${args.version}/bin/${args.platform}/${args.downloadArch}/${binaryName}`;
    this.checksumUrl = `${this.url}.sha256`;
  }
}

class HelmDownloader extends BinaryDownloader {
  protected readonly url: string;
  protected readonly checksumUrl: string;

  constructor(args: Omit<BinaryDownloaderArgs, "binaryName">, bar: MultiBar) {
    const binaryName = getBinaryName("helm", { forPlatform: args.platform });

    super({ ...args, binaryName }, bar);
    this.url = `https://get.helm.sh/helm-v${args.version}-${args.platform}-${args.downloadArch}.tar.gz`;
    // The published checksum describes the downloaded archive itself.
    this.checksumUrl = `${this.url}.sha256`;
  }

  protected getTransformStreams(file: WriteStream) {
    const extracting = extract({
      allowUnknownFormat: false,
    });

    extracting.on("entry", (headers, stream, next) => {
      if (headers.name.endsWith(this.args.binaryName)) {
        stream
          .pipe(file)
          .once("finish", () => next())
          .once("error", next);
      } else {
        stream.resume();
        next();
      }
    });

    return [gunzip(3), extracting];
  }
}

type SupportedPlatform = "darwin" | "linux" | "windows";

const PackageInfo = z.object({
  config: z.object({
    k8sProxyVersion: z.string().min(1),
    bundledKubectlVersion: z.string().min(1),
    bundledHelmVersion: z.string().min(1),
  })
})

const packageInfoRaw = await readFile(pathToPackage, "utf-8");
const packageInfo = PackageInfo.parse(JSON.parse(packageInfoRaw));

const normalizedPlatform = (() => {
  switch (process.platform) {
    case "darwin":
      return "darwin";
    case "linux":
      return "linux";
    case "win32":
      return "windows";
    default:
      throw new Error(`platform=${process.platform} is unsupported`);
  }
})();
const multiBar = new MultiBar({
  align: "left",
  clearOnComplete: false,
  hideCursor: true,
  autopadding: true,
  noTTYOutput: true,
  format: "[{bar}] {percentage}% | {downloadArch} {binaryName}",
});

const downloaders: BinaryDownloader[] = [];

const downloadX64Binaries = () => {
  downloaders.push(
    new LensK8sProxyDownloader({
      version: packageInfo.config.k8sProxyVersion,
      platform: normalizedPlatform,
      downloadArch: "amd64",
      fileArch: "x64",
      baseDir: pathToBaseDir,
    }, multiBar),
    new KubectlDownloader({
      version: packageInfo.config.bundledKubectlVersion,
      platform: normalizedPlatform,
      downloadArch: "amd64",
      fileArch: "x64",
      baseDir: pathToBaseDir,
    }, multiBar),
    new HelmDownloader({
      version: packageInfo.config.bundledHelmVersion,
      platform: normalizedPlatform,
      downloadArch: "amd64",
      fileArch: "x64",
      baseDir: pathToBaseDir,
    }, multiBar),
  );
}

const downloadArm64Binaries = () => {
  downloaders.push(
    new LensK8sProxyDownloader({
      version: packageInfo.config.k8sProxyVersion,
      platform: normalizedPlatform,
      downloadArch: "arm64",
      fileArch: "arm64",
      baseDir: pathToBaseDir,
    }, multiBar),
    new KubectlDownloader({
      version: packageInfo.config.bundledKubectlVersion,
      platform: normalizedPlatform,
      downloadArch: "arm64",
      fileArch: "arm64",
      baseDir: pathToBaseDir,
    }, multiBar),
    new HelmDownloader({
      version: packageInfo.config.bundledHelmVersion,
      platform: normalizedPlatform,
      downloadArch: "arm64",
      fileArch: "arm64",
      baseDir: pathToBaseDir,
    }, multiBar),
  );
}

if (process.env.DOWNLOAD_ALL_ARCHITECTURES === "true") {
  downloadX64Binaries();
  downloadArm64Binaries();
} else if (arch === "x64") {
  downloadX64Binaries();
} else if (arch === "arm64") {
  downloadArm64Binaries();
}

const settledResults = await Promise.allSettled(downloaders.map(downloader => (
  downloader.ensureBinary()
    .catch(error => {
      throw new Error(`Failed to download ${downloader.args.binaryName} for ${downloader.args.platform}/${downloader.args.downloadArch}: ${error}`);
    })
)));

multiBar.stop();
const errorResult = settledResults.find(res => res.status === "rejected") as PromiseRejectedResult | undefined;

if (errorResult) {
  console.error("234", String(errorResult.reason));
  process.exit(1);
}

process.exit(0);
