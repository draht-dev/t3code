import { assert, it } from "@effect/vitest";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as AdapterContract from "@t3tools/provider-testing/adapterContract";
import * as AdapterHarness from "@t3tools/provider-testing/adapterHarness";
import * as Cause from "effect/Cause";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Sink from "effect/Sink";
import * as Stream from "effect/Stream";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import { ADER_PROVIDER, makeAderAdapter } from "./adapter.ts";
import type { AderRpcRecord } from "./rpc.ts";

const decodeJsonLine = Schema.decodeSync(Schema.fromJsonString(Schema.Unknown));
const encodeJsonLine = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));

type Emit = (record: AderRpcRecord) => Effect.Effect<void>;

interface FakeAderOptions {
  /** Replaces the default answer of a `prompt`, after ader has accepted it. */
  readonly onPrompt?: (record: AderRpcRecord, emit: Emit) => Effect.Effect<void>;
  /** An ader from before rpc conversations. */
  readonly withoutNewSession?: boolean;
  readonly hangNewSession?: boolean;
}

const event = (type: string, fields: AderRpcRecord = {}): AderRpcRecord => ({
  v: 2,
  type,
  time: "2027-01-01T00:00:00.000Z",
  ...fields,
});
const taskEnd = (exit: string, error: string | null = null) =>
  event("task_end", { exit, exit_code: exit === "ok" ? 0 : 1, error });

/** `ader --mode rpc` as docs/events.md describes it, in process. */
const makeFakeAder = Effect.fn("FakeAder.make")(function* (options: FakeAderOptions = {}) {
  const stdout = yield* Queue.unbounded<Uint8Array, Cause.Done>();
  const exitCode = yield* Deferred.make<ChildProcessSpawner.ExitCode>();
  const requests: Array<AderRpcRecord> = [];
  let running = false;
  let stdinBuffer = "";

  const emit: Emit = (record) =>
    Queue.offer(stdout, new TextEncoder().encode(`${encodeJsonLine(record)}\n`)).pipe(
      Effect.asVoid,
    );
  const respond = (record: AderRpcRecord, data: unknown) =>
    emit({
      v: 2,
      id: record["id"],
      type: "response",
      command: record["type"],
      success: true,
      data,
    });
  const endTask = (record: AderRpcRecord) => {
    running = false;
    return emit(record);
  };
  const answer: Emit = (record) =>
    Effect.gen(function* () {
      yield* emit(event("task_start"));
      yield* emit(event("text_delta", { text: `Reply to: ${String(record["message"])}` }));
      yield* emit(event("turn", { turn: 1 }));
      yield* endTask(taskEnd("ok"));
    });

  const handle = Effect.fn("FakeAder.handle")(function* (record: AderRpcRecord) {
    requests.push(record);
    switch (record["type"]) {
      case "new_session":
        if (options.hangNewSession) return;
        if (options.withoutNewSession) {
          return yield* emit({
            v: 2,
            id: record["id"],
            type: "response",
            command: "new_session",
            success: false,
            error:
              "unsupported command `new_session`; supported: prompt, abort, get_state, shutdown",
            code: "unsupported",
          });
        }
        return yield* respond(record, { cancelled: false });
      case "prompt":
        running = true;
        yield* respond(record, { disposition: "started" });
        return yield* (options.onPrompt ?? ((r) => answer(r)))(record, emit);
      case "abort": {
        const aborted = running;
        if (aborted) yield* endTask(taskEnd("cancelled"));
        return yield* respond(record, { aborted });
      }
    }
  });

  const handleStdin = (chunk: Uint8Array) =>
    Effect.gen(function* () {
      stdinBuffer += new TextDecoder().decode(chunk);
      let newline = stdinBuffer.indexOf("\n");
      while (newline >= 0) {
        const line = stdinBuffer.slice(0, newline);
        stdinBuffer = stdinBuffer.slice(newline + 1);
        yield* handle(decodeJsonLine(line) as AderRpcRecord);
        newline = stdinBuffer.indexOf("\n");
      }
    });

  const exit = (code: number) =>
    Deferred.succeed(exitCode, ChildProcessSpawner.ExitCode(code)).pipe(
      Effect.andThen(Queue.end(stdout)),
      Effect.asVoid,
    );

  const spawner = ChildProcessSpawner.make(() =>
    Effect.succeed(
      ChildProcessSpawner.makeHandle({
        pid: ChildProcessSpawner.ProcessId(999_999_998),
        exitCode: Deferred.await(exitCode),
        exitStatus: Deferred.await(exitCode).pipe(
          Effect.map((code) => ({ _tag: "Exited" as const, code })),
        ),
        isRunning: Deferred.isDone(exitCode).pipe(Effect.map((done) => !done)),
        kill: () => exit(0),
        unref: Effect.succeed(Effect.void),
        stdin: Sink.forEach(handleStdin),
        stdout: Stream.fromQueue(stdout),
        stderr: Stream.empty,
        all: Stream.empty,
        getInputFd: () => Sink.drain,
        getOutputFd: () => Stream.empty,
      }),
    ),
  );

  const adapter = yield* makeAderAdapter({
    instanceId: ProviderInstanceId.make("ader-contract"),
    settings: { enabled: true, binaryPath: "ader", launchArgs: "", customModels: [] },
    environment: {},
  }).pipe(Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner));

  return {
    adapter,
    requestsOf: (type: string) => requests.filter((record) => record["type"] === type),
    crash: exit(137),
  };
});

const failingPrompt = (message: string) =>
  makeFakeAder({
    onPrompt: (_record, emit) =>
      Effect.gen(function* () {
        yield* emit(event("task_start"));
        yield* emit(event("error", { message, exit_code: 1 }));
        yield* emit(taskEnd("error", message));
      }),
  });

const startedPrompt = Effect.fn("FakeAder.startedPrompt")(function* () {
  const started = yield* Deferred.make<void>();
  const fake = yield* makeFakeAder({
    onPrompt: (_record, emit) =>
      emit(event("task_start")).pipe(Effect.andThen(Deferred.succeed(started, undefined))),
  });
  return { ...fake, awaitTurnStarted: Deferred.await(started) };
});

AdapterContract.suite("AderAdapter", {
  driver: ADER_PROVIDER,
  defaultModel: "default",
  idle: () => makeFakeAder(),
  basicTurn: () =>
    Effect.gen(function* () {
      const fake = yield* makeFakeAder({
        onPrompt: (_record, emit) =>
          Effect.gen(function* () {
            yield* emit(event("task_start"));
            yield* emit(event("turn", { turn: 1 }));
            yield* emit(event("script_start", { index: 1 }));
            yield* emit(event("host_call", { script: 1, function: "fs.read", outcome: "ok" }));
            yield* emit(event("script_end", { index: 1, ok: true, error: null }));
            yield* emit(event("text_delta", { text: "The file says hello." }));
            yield* emit(event("turn", { turn: 2 }));
            yield* emit(taskEnd("ok"));
          }),
      });
      return {
        adapter: fake.adapter,
        verify: (harness: AdapterHarness.AdapterHarness) =>
          Effect.sync(() => {
            const script = harness
              .turnItems()
              .find((item) => item.type === "dynamic_tool" && item.status === "completed");
            assert.equal(script?.title, "Script 1");
            assert.include(
              String(script?.type === "dynamic_tool" ? script.output : ""),
              "fs.read: ok",
            );
          }),
      };
    }),
  multiTurn: () =>
    Effect.gen(function* () {
      const fake = yield* makeFakeAder();
      return {
        adapter: fake.adapter,
        // Both prompts go to one conversation: only the thread's registration starts one.
        verify: () =>
          Effect.sync(() => {
            assert.equal(fake.requestsOf("new_session").length, 1);
            assert.equal(fake.requestsOf("prompt").length, 2);
          }),
      };
    }),
  interruptTurn: startedPrompt,
  runtimeRequest: { unsupported: "ader never asks for approval." },
  turnFailure: () => failingPrompt("authentication failed: invalid x-api-key"),
  usageLimitFailure: () =>
    failingPrompt("model call failed: rate limited (HTTP 429), try again later: slow down"),
  transportCrashMidTurn: () =>
    Effect.gen(function* () {
      const fake = yield* startedPrompt();
      return { ...fake, triggerCrash: fake.crash };
    }),
  hungOpen: () =>
    Effect.gen(function* () {
      const fake = yield* makeFakeAder({ hangNewSession: true });
      return {
        adapter: fake.adapter,
        phase: "ensureThread" as const,
        timeoutAdvance: "16 seconds",
      };
    }),
});

it.effect("tells the user to update an ader that starts every prompt fresh", () =>
  Effect.gen(function* () {
    const fake = yield* makeFakeAder({ withoutNewSession: true });
    const harness = yield* AdapterHarness.open(fake.adapter, {
      cwd: process.cwd(),
      model: "default",
    });
    const exit = yield* Effect.exit(harness.ensureThread());
    assert.isTrue(Exit.isFailure(exit));
    assert.include(Cause.pretty(Exit.isFailure(exit) ? exit.cause : Cause.empty), "Update ader");
  }).pipe(Effect.scoped, Effect.provide(AdapterHarness.testLayer())),
);
