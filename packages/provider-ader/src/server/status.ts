import type { CustomModelSetting } from "@t3tools/contracts/model";
import type { ServerProviderModel } from "@t3tools/contracts/server";
import { tokenizeCliArgs } from "@t3tools/shared/cliArgs";
import { createModelCapabilities } from "@t3tools/shared/model";
import { resolveSpawnCommand } from "@t3tools/shared/shell";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import * as ChildProcess from "effect/process/ChildProcess";
import type * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import {
  buildServerProvider,
  isCommandMissingCause,
  parseGenericCliVersion,
  providerModelsFromSettings,
  spawnAndCollect,
  type ServerProviderDraft,
} from "@t3tools/provider-core/server/snapshotProbe";
import type { AderSettings } from "../settings.ts";

const ADER_PRESENTATION = {
  displayName: "ader",
  showInteractionModeToggle: false,
  // ader applies its own `ader.toml` limits and never asks, so T3 has no mode to offer but this.
  supportedRuntimeModes: ["full-access"],
  reportsContextWindow: false,
  requiresNewThreadForModelChange: true,
} as const;

const VERSION_PROBE_TIMEOUT_MS = 4_000;

/** Runs ader with no `--model`: its configured `model.use`, or a role from `.draht/router.json`. */
export const ADER_DEFAULT_MODEL = "default";

const NO_OPTIONS = createModelCapabilities({ optionDescriptors: [] });

const builtInModel = (slug: string, name: string): ServerProviderModel => ({
  slug,
  name,
  isCustom: false,
  capabilities: NO_OPTIONS,
});

const ADER_BUILT_IN_MODELS: ReadonlyArray<ServerProviderModel> = [
  builtInModel(ADER_DEFAULT_MODEL, "ader default"),
  builtInModel("anthropic/claude-haiku-5-5", "Claude Haiku 5.5"),
  builtInModel("anthropic/claude-sonnet-5-6", "Claude Sonnet 5.6"),
  builtInModel("anthropic/claude-opus-5-6", "Claude Opus 5.6"),
  builtInModel("anthropic/claude-fable-5-2", "Claude Fable 5.2"),
];

export function aderModelsFromSettings(
  customModels: ReadonlyArray<CustomModelSetting> | undefined,
): ReadonlyArray<ServerProviderModel> {
  return providerModelsFromSettings(ADER_BUILT_IN_MODELS, customModels ?? [], NO_OPTIONS);
}

/** Flags T3 sets itself, or that would make ader leave rpc mode. */
const RESERVED_ARGS = new Set(["--mode", "-p", "--prompt", "-C", "--model", "--pick-model"]);

export type AderLaunchArgs =
  | { readonly ok: true; readonly args: ReadonlyArray<string> }
  | { readonly ok: false; readonly message: string };

export function resolveAderLaunchArgs(launchArgs: string): AderLaunchArgs {
  const args = tokenizeCliArgs(launchArgs);
  for (const arg of args) {
    const flag = arg.split("=", 1)[0] ?? arg;
    if (RESERVED_ARGS.has(flag)) {
      return {
        ok: false,
        message: `ader launch argument '${flag}' is controlled by T3 Code and cannot be overridden.`,
      };
    }
  }
  return { ok: true, args };
}

/** The arguments of one rpc process. `default` leaves the model to ader's own configuration. */
export function aderRpcArgs(input: {
  readonly cwd: string;
  readonly model: string;
  readonly launchArgs: ReadonlyArray<string>;
}): ReadonlyArray<string> {
  return [
    "--mode",
    "rpc",
    "-C",
    input.cwd,
    ...(input.model === ADER_DEFAULT_MODEL ? [] : ["--model", input.model]),
    ...input.launchArgs,
  ];
}

const disabledProbe = {
  installed: false,
  version: null,
  status: "warning",
  auth: { status: "unknown" },
  message: "ader is disabled in T3 Code settings.",
} as const;

export const buildInitialAderProviderSnapshot = Effect.fn(
  "AderProviderStatus.buildInitialAderProviderSnapshot",
)(function* (settings: AderSettings): Effect.fn.Return<ServerProviderDraft> {
  const checkedAt = DateTime.formatIso(yield* DateTime.now);
  return buildServerProvider({
    presentation: ADER_PRESENTATION,
    enabled: settings.enabled,
    checkedAt,
    models: aderModelsFromSettings(settings.customModels),
    probe: settings.enabled
      ? {
          installed: true,
          version: null,
          status: "warning",
          auth: { status: "unknown" },
          message: "Checking ader availability...",
        }
      : disabledProbe,
  });
});

export const checkAderProviderStatus = Effect.fn("checkAderProviderStatus")(function* (
  settings: AderSettings,
  environment: NodeJS.ProcessEnv,
): Effect.fn.Return<ServerProviderDraft, never, ChildProcessSpawner.ChildProcessSpawner> {
  const checkedAt = DateTime.formatIso(yield* DateTime.now);
  const models = aderModelsFromSettings(settings.customModels);
  const snapshot = (probe: Parameters<typeof buildServerProvider>[0]["probe"]) =>
    buildServerProvider({
      presentation: ADER_PRESENTATION,
      enabled: settings.enabled,
      checkedAt,
      models,
      probe,
    });
  if (!settings.enabled) return snapshot(disabledProbe);

  const command = settings.binaryPath || "ader";
  const versionResult = yield* Effect.gen(function* () {
    const spawnCommand = yield* resolveSpawnCommand(command, ["--version"], { env: environment });
    return yield* spawnAndCollect(
      command,
      ChildProcess.make(spawnCommand.command, spawnCommand.args, {
        env: environment,
        shell: spawnCommand.shell,
      }),
    );
  }).pipe(Effect.timeoutOption(VERSION_PROBE_TIMEOUT_MS), Effect.result);

  if (Result.isFailure(versionResult)) {
    const missing = isCommandMissingCause(versionResult.failure);
    yield* Effect.logWarning("ader health check failed.", {
      errorTag: versionResult.failure._tag,
    });
    return snapshot({
      installed: !missing,
      version: null,
      status: "error",
      auth: { status: "unknown" },
      message: missing
        ? "ader is not installed or not on PATH. Install it with `curl -fsSL https://ader.draht.dev/install.sh | sh`."
        : "Failed to run `ader --version`.",
    });
  }
  if (Option.isNone(versionResult.success)) {
    return snapshot({
      installed: true,
      version: null,
      status: "error",
      auth: { status: "unknown" },
      message: "ader is installed but timed out while running `ader --version`.",
    });
  }
  const output = versionResult.success.value;
  const version = parseGenericCliVersion(`${output.stdout}\n${output.stderr}`);
  if (output.code !== 0) {
    return snapshot({
      installed: true,
      version,
      status: "error",
      auth: { status: "unknown" },
      message: "ader is installed but failed to run.",
    });
  }
  const launchArgs = resolveAderLaunchArgs(settings.launchArgs);
  if (!launchArgs.ok) {
    return snapshot({
      installed: true,
      version,
      status: "error",
      auth: { status: "unknown" },
      message: launchArgs.message,
    });
  }
  // Credentials live in the environment ader starts with; a passive probe cannot test them.
  return snapshot({ installed: true, version, status: "ready", auth: { status: "unknown" } });
});
