/**
 * One `ader --mode rpc` process per T3 session. ader keeps one conversation per process:
 * every `prompt` continues it, and `new_session` starts a fresh one. Its protocol is
 * docs/events.md in draht-dev/ader.
 */
import { AgentScope } from "@t3tools/shared/AgentScope";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { ProviderDriverKind, type ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ChatAttachment } from "@t3tools/contracts/chatAttachment";
import type {
  OrchestrationV2ExecutionNode,
  OrchestrationV2ProviderFailure,
  OrchestrationV2ProviderRef,
  OrchestrationV2ProviderSession,
  OrchestrationV2ProviderThread,
  OrchestrationV2ProviderTurn,
} from "@t3tools/contracts/orchestrationV2";
import * as Cause from "effect/Cause";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import * as ProviderHost from "@t3tools/provider-core/server/ProviderHost";
import * as IdAllocator from "@t3tools/provider-core/server/IdAllocator";
import * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";
import {
  ProviderAdapterDriverCreateError,
  type ProviderAdapterDriver,
  type ProviderAdapterDriverCreateInput,
} from "@t3tools/provider-core/server/adapterDriver";
import { makeProviderFailure } from "@t3tools/provider-core/server/failure";
import { mergeProviderInstanceEnvironment } from "@t3tools/provider-core/server/instanceEnvironment";
import { turnScopedSelectionTransition } from "@t3tools/provider-core/server/selectionTransition";
import type { AderSettings } from "../settings.ts";
import { AderProviderCapabilities } from "./capabilities.ts";
import {
  makeAderRpcConnection,
  type AderRpcError,
  aderRecordField as recordField,
  aderRecordNumber as recordNumber,
  aderRecordString as recordString,
  type AderRpcConnection,
  type AderRpcRecord,
} from "./rpc.ts";
import { aderRpcArgs, resolveAderLaunchArgs } from "./status.ts";

export const ADER_PROVIDER = ProviderDriverKind.make("ader");

const STREAM_FLUSH_MS = 50;
const REQUEST_TIMEOUT_MS = 15_000;
/** Host calls kept per script for display; ader itself reports up to 10,000. */
const MAX_SHOWN_HOST_CALLS = 50;

export interface AderAdapterOptions {
  readonly instanceId: ProviderInstanceId;
  readonly settings: AderSettings;
  readonly environment: NodeJS.ProcessEnv;
}

function providerRef(nativeId: string): OrchestrationV2ProviderRef {
  return { driver: ADER_PROVIDER, nativeId, strength: "weak" };
}

interface AderMessageItem {
  readonly nativeItemId: string;
  readonly startedAt: DateTime.Utc;
  text: string;
  flushScheduled: boolean;
  completed: boolean;
}

interface AderHostCall {
  readonly function: string;
  readonly outcome: string;
  readonly rule: string | null;
}

interface AderScriptItem {
  readonly nativeItemId: string;
  readonly index: number;
  readonly startedAt: DateTime.Utc;
  readonly calls: Array<AderHostCall>;
  droppedCalls: number;
}

interface ActiveAderTurn {
  readonly turnInput: ProviderAdapter.ProviderAdapterTurnInput;
  readonly providerTurn: OrchestrationV2ProviderTurn;
  readonly itemOrdinals: Map<string, number>;
  nextItemOrdinal: number;
  messageCount: number;
  message: AderMessageItem | null;
  sawAnswer: boolean;
  readonly scripts: Map<number, AderScriptItem>;
  interrupted: boolean;
  errorMessage: string | null;
}

interface AderThreadState {
  providerThread: OrchestrationV2ProviderThread;
  activeTurn: ActiveAderTurn | null;
}

function promptText(
  text: string,
  attachments: ReadonlyArray<ChatAttachment>,
  resolvePath: (attachment: ChatAttachment) => string | null,
): string {
  // ader's rpc `prompt` takes text only; name the saved files so its tools can be pointed at them.
  const lines = attachments.flatMap((attachment) => {
    const path = resolvePath(attachment);
    return path === null ? [] : [`[Attachment saved at ${path}]`];
  });
  return lines.length === 0 ? text : `${text}\n\n${lines.join("\n")}`;
}

/** ader's wording for a provider's HTTP 429 and for a spent account (crates/llm/src/error.rs). */
function isUsageLimit(message: string): boolean {
  return message.includes("rate limited (HTTP 429)") || message.includes("spend limit reached");
}

function hostCallSummary(script: AderScriptItem): string {
  const lines = script.calls.map(
    (call) => `${call.function}: ${call.outcome}${call.rule === null ? "" : ` (${call.rule})`}`,
  );
  if (script.droppedCalls > 0) lines.push(`… ${script.droppedCalls} more calls`);
  return lines.join("\n");
}

export const makeAderAdapter = Effect.fn("makeAderAdapter")(function* (
  options: AderAdapterOptions,
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const agentScope = yield* AgentScope;
  const idAllocator = yield* IdAllocator.IdAllocatorV2;
  const host = yield* ProviderHost.ProviderHost;

  const protocolError = (detail: string, payload?: unknown) =>
    new ProviderAdapter.ProviderAdapterProtocolError({
      driver: ADER_PROVIDER,
      detail,
      ...(payload === undefined ? {} : { payload }),
    });

  return ProviderAdapter.ProviderAdapter.of({
    instanceId: options.instanceId,
    driver: ADER_PROVIDER,
    getCapabilities: Effect.fn("AderAdapter.getCapabilities")(function () {
      return Effect.succeed(AderProviderCapabilities);
    }),
    planSelectionTransition: Effect.fn("AderAdapter.planSelectionTransition")(function () {
      return Effect.succeed(turnScopedSelectionTransition());
    }),
    openSession: Effect.fn("AderAdapter.openSession")(function* (
      input: ProviderAdapter.ProviderAdapterOpenSessionInput,
    ) {
      const scope = yield* Effect.scope;
      const cwd = input.runtimePolicy.cwd ?? host.paths.cwd;
      const openError = (cause: unknown) =>
        new ProviderAdapter.ProviderAdapterOpenSessionError({
          driver: ADER_PROVIDER,
          providerSessionId: input.providerSessionId,
          cause,
        });
      const launchArgs = resolveAderLaunchArgs(options.settings.launchArgs);
      if (!launchArgs.ok) return yield* protocolError(launchArgs.message);
      const args = aderRpcArgs({
        cwd,
        model: input.modelSelection.model,
        launchArgs: launchArgs.args,
      });
      const scopedLaunch = yield* agentScope.wrap({
        command: options.settings.binaryPath || "ader",
        args,
        name: "ader",
        threadId: input.threadId,
        env: options.environment,
      });
      // Finalizers run in reverse order: reap detached work after terminating ader.
      const scopeUnit = scopedLaunch.unit;
      const stopScope =
        scopeUnit === undefined ? Effect.void : yield* Effect.cached(agentScope.stop(scopeUnit));
      yield* Effect.addFinalizer(() => stopScope);
      const connection: AderRpcConnection = yield* makeAderRpcConnection({
        command: scopedLaunch.command,
        args: scopedLaunch.args,
        cwd,
        env: options.environment,
      }).pipe(
        Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
        Effect.mapError(openError),
      );
      if (scopeUnit !== undefined) {
        yield* connection.exited.pipe(
          Effect.ignore,
          Effect.andThen(stopScope),
          Effect.forkIn(scope),
        );
      }

      const now = yield* DateTime.now;
      let sessionEntity: OrchestrationV2ProviderSession = {
        id: input.providerSessionId,
        driver: ADER_PROVIDER,
        providerInstanceId: options.instanceId,
        status: "ready",
        cwd,
        model: input.modelSelection.model,
        capabilities: AderProviderCapabilities,
        createdAt: now,
        updatedAt: now,
        lastError: null,
      };
      const events = yield* Queue.unbounded<
        ProviderAdapter.ProviderAdapterEvent,
        ProviderAdapter.ProviderAdapterError | Cause.Done
      >();
      // Turn start and the event pump both publish lifecycle events; keep them in order.
      const permit = yield* Semaphore.make(1);
      let threadState: AderThreadState | null = null;
      let conversations = 0;
      let stopRequested = false;
      yield* Effect.addFinalizer(() => Effect.sync(() => (stopRequested = true)));

      const emit = (event: ProviderAdapter.ProviderAdapterEvent) =>
        Queue.offer(events, event).pipe(Effect.asVoid);

      const updateProviderSession = Effect.fnUntraced(function* (
        status: OrchestrationV2ProviderSession["status"],
        lastError: string | null,
      ) {
        sessionEntity = { ...sessionEntity, status, lastError, updatedAt: yield* DateTime.now };
        yield* emit({
          type: "provider_session.updated",
          driver: ADER_PROVIDER,
          providerSession: sessionEntity,
        });
      });

      const updateProviderThread = Effect.fnUntraced(function* (
        state: AderThreadState,
        patch: Partial<OrchestrationV2ProviderThread>,
      ) {
        state.providerThread = {
          ...state.providerThread,
          ...patch,
          updatedAt: yield* DateTime.now,
        };
        yield* emit({
          type: "provider_thread.updated",
          driver: ADER_PROVIDER,
          providerThread: state.providerThread,
        });
      });

      const itemOrdinal = (turn: ActiveAderTurn, nativeItemId: string): number => {
        const existing = turn.itemOrdinals.get(nativeItemId);
        if (existing !== undefined) return existing;
        const ordinal = turn.nextItemOrdinal++;
        turn.itemOrdinals.set(nativeItemId, ordinal);
        return ordinal;
      };

      const baseItemFields = (
        turn: ActiveAderTurn,
        nativeItemId: string,
        startedAt: DateTime.Utc,
        updatedAt: DateTime.Utc,
      ) => ({
        id: idAllocator.derive.turnItemFromProviderItem({ driver: ADER_PROVIDER, nativeItemId }),
        threadId: turn.turnInput.threadId,
        runId: turn.turnInput.runId,
        nodeId: idAllocator.derive.nodeFromProviderItem({ driver: ADER_PROVIDER, nativeItemId }),
        providerThreadId: turn.turnInput.providerThread.id,
        providerTurnId: turn.providerTurn.id,
        nativeItemRef: providerRef(nativeItemId),
        parentItemId: null,
        ordinal: itemOrdinal(turn, nativeItemId),
        startedAt,
        updatedAt,
      });

      const emitItemNode = (
        turn: ActiveAderTurn,
        nativeItemId: string,
        kind: OrchestrationV2ExecutionNode["kind"],
        status: OrchestrationV2ExecutionNode["status"],
        startedAt: DateTime.Utc,
        completedAt: DateTime.Utc | null,
      ) =>
        emit({
          type: "node.updated",
          driver: ADER_PROVIDER,
          node: {
            id: idAllocator.derive.nodeFromProviderItem({ driver: ADER_PROVIDER, nativeItemId }),
            threadId: turn.turnInput.threadId,
            runId: turn.turnInput.runId,
            parentNodeId: turn.turnInput.rootNodeId,
            rootNodeId: turn.turnInput.rootNodeId,
            kind,
            status,
            countsForRun: false,
            providerThreadId: turn.turnInput.providerThread.id,
            providerTurnId: turn.providerTurn.id,
            nativeItemRef: providerRef(nativeItemId),
            runtimeRequestId: null,
            checkpointScopeId: null,
            startedAt,
            completedAt,
          },
        });

      /* Called for streaming deltas; avoid a span for each update. */
      const emitMessage = Effect.fnUntraced(function* (
        turn: ActiveAderTurn,
        item: AderMessageItem,
        streaming: boolean,
      ) {
        const emittedAt = yield* DateTime.now;
        const completedAt = streaming ? null : emittedAt;
        const status = streaming ? "running" : "completed";
        const messageId = idAllocator.derive.messageFromProviderItem({
          driver: ADER_PROVIDER,
          nativeItemId: item.nativeItemId,
        });
        yield* emitItemNode(
          turn,
          item.nativeItemId,
          "assistant_message",
          status,
          item.startedAt,
          completedAt,
        );
        yield* emit({
          type: "turn_item.updated",
          driver: ADER_PROVIDER,
          turnItem: {
            ...baseItemFields(turn, item.nativeItemId, item.startedAt, emittedAt),
            status,
            title: null,
            completedAt,
            type: "assistant_message",
            messageId,
            text: item.text,
            streaming,
          },
        });
        yield* emit({
          type: "message.updated",
          driver: ADER_PROVIDER,
          message: {
            id: messageId,
            threadId: turn.turnInput.threadId,
            runId: turn.turnInput.runId,
            nodeId: idAllocator.derive.nodeFromProviderItem({
              driver: ADER_PROVIDER,
              nativeItemId: item.nativeItemId,
            }),
            role: "assistant",
            text: item.text,
            attachments: [],
            streaming,
            createdBy: "agent",
            creationSource: "provider",
            createdAt: item.startedAt,
            updatedAt: emittedAt,
          },
        });
      });

      const startMessage = Effect.fnUntraced(function* (turn: ActiveAderTurn) {
        const item: AderMessageItem = {
          nativeItemId: `${turn.providerTurn.id}:message:${turn.messageCount++}`,
          startedAt: yield* DateTime.now,
          text: "",
          flushScheduled: false,
          completed: false,
        };
        turn.message = item;
        return item;
      });

      /** Ends the streaming message, if any: the next text is a new response. */
      const completeMessage = Effect.fnUntraced(function* (turn: ActiveAderTurn) {
        const item = turn.message;
        turn.message = null;
        if (item === null || item.completed) return;
        item.completed = true;
        if (item.text.length === 0) return;
        turn.sawAnswer = true;
        yield* emitMessage(turn, item, false);
      });

      const appendText = Effect.fnUntraced(function* (turn: ActiveAderTurn, text: string) {
        const item = turn.message ?? (yield* startMessage(turn));
        item.text += text;
        if (item.flushScheduled) return;
        item.flushScheduled = true;
        yield* Effect.sleep(Duration.millis(STREAM_FLUSH_MS)).pipe(
          Effect.andThen(
            Effect.suspend(() => {
              item.flushScheduled = false;
              return item.completed ? Effect.void : emitMessage(turn, item, true);
            }).pipe(permit.withPermits(1)),
          ),
          Effect.forkIn(scope),
        );
      });

      const emitScript = Effect.fnUntraced(function* (
        turn: ActiveAderTurn,
        script: AderScriptItem,
        end: { readonly ok: boolean; readonly error: string | null } | null,
      ) {
        const emittedAt = yield* DateTime.now;
        const status =
          end === null
            ? "running"
            : end.ok
              ? "completed"
              : turn.interrupted
                ? "interrupted"
                : "failed";
        const completedAt = end === null ? null : emittedAt;
        yield* emitItemNode(
          turn,
          script.nativeItemId,
          "tool_call",
          status,
          script.startedAt,
          completedAt,
        );
        const summary = hostCallSummary(script);
        const output = [summary, end?.error ?? ""].filter((part) => part.length > 0).join("\n");
        yield* emit({
          type: "turn_item.updated",
          driver: ADER_PROVIDER,
          turnItem: {
            ...baseItemFields(turn, script.nativeItemId, script.startedAt, emittedAt),
            status,
            title: `Script ${script.index}`,
            completedAt,
            type: "dynamic_tool",
            toolName: "script",
            input: { calls: script.calls.length + script.droppedCalls },
            ...(end === null || output.length === 0 ? {} : { output }),
          },
        });
      });

      const finalizeTurn = Effect.fnUntraced(function* (
        state: AderThreadState,
        exit: string,
        taskError: string | null,
      ) {
        const turn = state.activeTurn;
        if (turn === null) return;
        yield* completeMessage(turn);
        state.activeTurn = null;
        const completedAt = yield* DateTime.now;
        const interrupted = exit === "cancelled" || (turn.interrupted && exit !== "ok");
        const failureMessage =
          interrupted || exit === "ok"
            ? null
            : (turn.errorMessage ?? taskError ?? `ader ended the task with exit '${exit}'.`);
        const failure: OrchestrationV2ProviderFailure | null =
          failureMessage === null
            ? null
            : makeProviderFailure({
                message: failureMessage,
                quotedFrom: "ader",
                class: isUsageLimit(failureMessage) ? "usage_limit" : "provider_error",
              });
        yield* emit({
          type: "provider_turn.updated",
          driver: ADER_PROVIDER,
          threadId: turn.turnInput.threadId,
          providerTurn: {
            ...turn.providerTurn,
            status: interrupted ? "interrupted" : failure !== null ? "failed" : "completed",
            completedAt,
          },
        });
        yield* updateProviderThread(state, { status: "idle" });
        yield* updateProviderSession(
          failure === null ? "ready" : "error",
          failure?.message ?? null,
        );
        if (failure === null) {
          yield* emit({
            type: "turn.terminal",
            driver: ADER_PROVIDER,
            providerThreadId: state.providerThread.id,
            providerTurnId: turn.providerTurn.id,
            runOrdinal: turn.turnInput.runOrdinal,
            status: interrupted ? "interrupted" : "completed",
            failure: null,
            threadDisposition: "reusable",
          });
          return;
        }
        const failureItemId = `terminal-failure:${turn.providerTurn.id}`;
        yield* emit({
          type: "turn_item.updated",
          driver: ADER_PROVIDER,
          turnItem: {
            ...baseItemFields(turn, failureItemId, completedAt, completedAt),
            status: "failed",
            title: null,
            completedAt,
            type: "error",
            failure,
          },
        });
        yield* emit({
          type: "turn.terminal",
          driver: ADER_PROVIDER,
          providerThreadId: state.providerThread.id,
          providerTurnId: turn.providerTurn.id,
          runOrdinal: turn.turnInput.runOrdinal,
          failureItemOrdinal: itemOrdinal(turn, failureItemId),
          status: "failed",
          failure,
          threadDisposition: "reusable",
        });
      });

      const handleEvent = Effect.fnUntraced(function* (record: AderRpcRecord) {
        const state = threadState;
        const turn = state?.activeTurn ?? null;
        if (state === null || turn === null) {
          yield* Effect.logDebug("Ignoring ader record outside a turn", { type: record["type"] });
          return;
        }
        switch (record["type"]) {
          case "text_delta": {
            const text = recordString(record, "text");
            if (text !== undefined && text.length > 0) yield* appendText(turn, text);
            return;
          }
          case "turn":
            // One model response ended. Text after it belongs to the next response.
            yield* completeMessage(turn);
            return;
          case "script_start": {
            yield* completeMessage(turn);
            const index = recordNumber(record, "index");
            if (index === undefined) return;
            const script: AderScriptItem = {
              nativeItemId: `${turn.providerTurn.id}:script:${index}`,
              index,
              startedAt: yield* DateTime.now,
              calls: [],
              droppedCalls: 0,
            };
            turn.scripts.set(index, script);
            yield* emitScript(turn, script, null);
            return;
          }
          case "host_call": {
            const script = turn.scripts.get(recordNumber(record, "script") ?? -1);
            if (script === undefined) return;
            if (script.calls.length >= MAX_SHOWN_HOST_CALLS) {
              script.droppedCalls += 1;
              return;
            }
            script.calls.push({
              function: recordString(record, "function") ?? "call",
              outcome: recordString(record, "outcome") ?? "ok",
              rule: recordString(record, "rule") ?? null,
            });
            return;
          }
          case "host_calls_dropped": {
            const script = turn.scripts.get(recordNumber(record, "script") ?? -1);
            if (script !== undefined) script.droppedCalls += recordNumber(record, "count") ?? 0;
            return;
          }
          case "script_end": {
            const script = turn.scripts.get(recordNumber(record, "index") ?? -1);
            if (script === undefined) return;
            yield* emitScript(turn, script, {
              ok: recordField(record, "ok") === true,
              error: recordString(record, "error") ?? null,
            });
            return;
          }
          case "final_answer": {
            // Streamed text already shows the answer; this covers a response that did not stream.
            const text = recordString(record, "text");
            if (turn.sawAnswer || turn.message !== null || text === undefined) return;
            const item = yield* startMessage(turn);
            item.text = text;
            yield* completeMessage(turn);
            return;
          }
          case "error":
            turn.errorMessage = recordString(record, "message") ?? turn.errorMessage;
            return;
          case "task_end":
            yield* finalizeTurn(
              state,
              recordString(record, "exit") ?? "error",
              recordString(record, "error") ?? null,
            );
            return;
          default:
            return;
        }
      });

      // The transport fails only when the process is gone.
      const transportClosed = Effect.fn("AderAdapter.transportClosed")(
        function* (cause: Cause.Cause<unknown>) {
          const state = threadState;
          if (state?.activeTurn != null) {
            const interrupted = state.activeTurn.interrupted;
            yield* finalizeTurn(
              state,
              interrupted ? "cancelled" : "error",
              "The ader process exited unexpectedly.",
            );
          }
          if (stopRequested) {
            yield* updateProviderSession("stopped", null);
            yield* Queue.end(events);
            return;
          }
          yield* updateProviderSession("error", "The ader process exited unexpectedly.");
          yield* Queue.fail(
            events,
            new ProviderAdapter.ProviderAdapterEventStreamError({
              driver: ADER_PROVIDER,
              providerSessionId: input.providerSessionId,
              cause,
            }),
          );
        },
        (effect) => effect.pipe(permit.withPermits(1)),
      );

      yield* Stream.fromQueue(connection.events).pipe(
        Stream.runForEach((record) => handleEvent(record).pipe(permit.withPermits(1))),
        Effect.catchCause(transportClosed),
        Effect.forkIn(scope),
      );

      const registerThread = Effect.fnUntraced(function* (
        threadInput: ProviderAdapter.ProviderAdapterEnsureThreadInput,
      ) {
        if (threadState?.activeTurn != null) {
          return yield* protocolError("Cannot register an ader thread while a turn is active");
        }
        // Also proves this ader keeps a conversation across prompts: older builds answer
        // `unsupported` and would start every prompt fresh.
        yield* connection.request({ type: "new_session" }, REQUEST_TIMEOUT_MS).pipe(
          Effect.catchTags({
            AderRpcError: (error) =>
              Effect.fail<AderRpcError | ProviderAdapter.ProviderAdapterProtocolError>(
                (error.detail ?? "").includes("unsupported")
                  ? protocolError(
                      "This ader version starts every rpc prompt without the earlier ones. Update ader to a build with rpc `new_session`.",
                    )
                  : error,
              ),
          }),
        );
        const nativeId = `${input.providerSessionId}:${conversations++}`;
        const createdAt = yield* DateTime.now;
        const existing = threadInput.existingProviderThread;
        const providerThread: OrchestrationV2ProviderThread =
          existing !== undefined
            ? {
                ...existing,
                providerSessionId: input.providerSessionId,
                nativeThreadRef: providerRef(nativeId),
                nativeConversationHeadRef: null,
                contextUsage: null,
                status: "idle",
                updatedAt: createdAt,
              }
            : {
                id: idAllocator.derive.providerThread({
                  driver: ADER_PROVIDER,
                  nativeThreadId: nativeId,
                }),
                driver: ADER_PROVIDER,
                providerInstanceId: options.instanceId,
                providerSessionId: input.providerSessionId,
                appThreadId: threadInput.threadId,
                ownerNodeId: null,
                nativeThreadRef: providerRef(nativeId),
                nativeConversationHeadRef: null,
                status: "idle",
                firstRunOrdinal: null,
                lastRunOrdinal: null,
                handoffIds: [],
                forkedFrom: null,
                pendingBackgroundTasks: [],
                createdAt,
                updatedAt: createdAt,
              };
        threadState = { providerThread, activeTurn: null };
        yield* emit({ type: "provider_thread.updated", driver: ADER_PROVIDER, providerThread });
        return providerThread;
      });

      const activeTurnFor = (providerTurnId: OrchestrationV2ProviderTurn["id"]) => {
        const turn = threadState?.activeTurn ?? null;
        return turn !== null && turn.providerTurn.id === providerTurnId ? turn : null;
      };

      const runtime: ProviderAdapter.ProviderAdapterSessionRuntime = {
        instanceId: options.instanceId,
        driver: ADER_PROVIDER,
        providerSessionId: input.providerSessionId,
        get providerSession() {
          return sessionEntity;
        },
        events: Stream.fromQueue(events),
        ensureThread: (threadInput) =>
          registerThread(threadInput).pipe(
            Effect.mapError(
              (cause) =>
                new ProviderAdapter.ProviderAdapterEnsureThreadError({
                  driver: ADER_PROVIDER,
                  threadId: threadInput.threadId,
                  cause,
                }),
            ),
          ),
        // A new process has an empty conversation; T3 hands the history over inline.
        resumeThread: (threadInput) =>
          registerThread({
            threadId:
              threadInput.threadId ?? threadInput.providerThread.appThreadId ?? input.threadId,
            modelSelection: threadInput.modelSelection ?? input.modelSelection,
            runtimePolicy: threadInput.runtimePolicy ?? input.runtimePolicy,
            existingProviderThread: threadInput.providerThread,
          }).pipe(
            Effect.mapError(
              (cause) =>
                new ProviderAdapter.ProviderAdapterResumeThreadError({
                  driver: ADER_PROVIDER,
                  providerSessionId: input.providerSessionId,
                  providerThreadId: threadInput.providerThread.id,
                  cause,
                }),
            ),
          ),
        startTurn: Effect.fn("AderAdapter.startTurn")(
          function* (turnInput) {
            const state = threadState;
            if (state === null)
              return yield* protocolError("ader session has no registered thread");
            if (state.activeTurn !== null) {
              return yield* new ProviderAdapter.ProviderAdapterProtocolError({
                driver: ADER_PROVIDER,
                detail: `ader provider thread ${turnInput.providerThread.id} already has an active turn`,
                reason: "previous_turn_active",
              });
            }
            if (turnInput.message.text.trim().length === 0) {
              return yield* protocolError("ader cannot start a turn without a message");
            }
            const message = promptText(
              turnInput.message.text,
              turnInput.message.attachments,
              host.resolveAttachmentPath,
            );
            const startedAt = yield* DateTime.now;
            const nativeTurnId = `${state.providerThread.id}:attempt:${turnInput.attemptId}`;
            const providerTurn: OrchestrationV2ProviderTurn = {
              id: idAllocator.derive.providerTurn({ driver: ADER_PROVIDER, nativeTurnId }),
              providerThreadId: turnInput.providerThread.id,
              nodeId: turnInput.rootNodeId,
              runAttemptId: turnInput.attemptId,
              nativeTurnRef: providerRef(nativeTurnId),
              ordinal: turnInput.providerTurnOrdinal,
              status: "running",
              startedAt,
              completedAt: null,
            };
            const turn: ActiveAderTurn = {
              turnInput,
              providerTurn,
              itemOrdinals: new Map(),
              nextItemOrdinal: turnInput.providerTurnOrdinal * 100 + 1,
              messageCount: 0,
              message: null,
              sawAnswer: false,
              scripts: new Map(),
              interrupted: false,
              errorMessage: null,
            };
            yield* Effect.gen(function* () {
              state.providerThread = turnInput.providerThread;
              state.activeTurn = turn;
              yield* turnInput.onPromptOffer ?? Effect.void;
              // ader answers `prompt` before it writes the task's first event.
              yield* connection.request({ type: "prompt", message }, REQUEST_TIMEOUT_MS);
              yield* emit({
                type: "provider_turn.updated",
                driver: ADER_PROVIDER,
                threadId: turnInput.threadId,
                providerTurn,
              });
              yield* updateProviderThread(state, {
                status: "active",
                firstRunOrdinal: state.providerThread.firstRunOrdinal ?? turnInput.runOrdinal,
                lastRunOrdinal: turnInput.runOrdinal,
              });
              yield* updateProviderSession("running", null);
            }).pipe(
              permit.withPermits(1),
              Effect.tapError(() =>
                Effect.sync(() => {
                  if (state.activeTurn === turn) state.activeTurn = null;
                }),
              ),
            );
          },
          (effect, turnInput) =>
            effect.pipe(
              Effect.mapError(
                (cause) =>
                  new ProviderAdapter.ProviderAdapterTurnStartError({
                    driver: ADER_PROVIDER,
                    threadId: turnInput.threadId,
                    providerThreadId: turnInput.providerThread.id,
                    runId: turnInput.runId,
                    cause,
                  }),
              ),
            ),
        ),
        steerTurn: (steerInput) =>
          Effect.fail(
            new ProviderAdapter.ProviderAdapterSteerRunUnsupportedError({
              driver: ADER_PROVIDER,
              providerThreadId: steerInput.providerThread.id,
            }),
          ),
        interruptTurn: Effect.fn("AderAdapter.interruptTurn")(
          function* (interruptInput) {
            const turn = activeTurnFor(interruptInput.providerTurnId);
            if (turn === null) {
              if (interruptInput.requestRuntimeRestart === true) return;
              return yield* protocolError(
                `ader turn ${interruptInput.providerTurnId} is not active`,
              );
            }
            turn.interrupted = true;
            if (interruptInput.requestRuntimeRestart === true) {
              stopRequested = true;
              yield* connection.terminate;
              return;
            }
            // ader answers after the task's `task_end`, which settles the turn.
            yield* connection.request({ type: "abort" }, REQUEST_TIMEOUT_MS).pipe(
              Effect.catchTags({
                AderRpcTimeoutError: () =>
                  Effect.sync(() => (stopRequested = true)).pipe(
                    Effect.andThen(connection.terminate),
                  ),
              }),
            );
          },
          (effect, interruptInput) =>
            effect.pipe(
              Effect.mapError(
                (cause) =>
                  new ProviderAdapter.ProviderAdapterInterruptError({
                    driver: ADER_PROVIDER,
                    providerThreadId: interruptInput.providerThread.id,
                    providerTurnId: interruptInput.providerTurnId,
                    cause,
                  }),
              ),
            ),
        ),
        respondToRuntimeRequest: (requestInput) =>
          Effect.fail(
            protocolError(
              `ader never asks for approval; request ${requestInput.requestId} is unknown`,
            ),
          ),
        // ader's rpc mode cannot list a conversation's messages.
        readThreadSnapshot: (snapshotInput) =>
          Effect.succeed({
            providerThread: threadState?.providerThread ?? snapshotInput.providerThread,
            messages: [],
            runtimeRequests: [],
          }),
        rollbackThread: (rollbackInput) =>
          Effect.fail(
            new ProviderAdapter.ProviderAdapterRollbackThreadError({
              driver: ADER_PROVIDER,
              providerThreadId: rollbackInput.providerThread.id,
              checkpointId: rollbackInput.target.checkpointId,
              cause: "ader does not support conversation rollback.",
            }),
          ),
        forkThread: (forkInput) =>
          Effect.fail(
            new ProviderAdapter.ProviderAdapterForkThreadError({
              driver: ADER_PROVIDER,
              providerThreadId: forkInput.sourceProviderThread.id,
              cause: "ader does not support forks.",
            }),
          ),
      };
      return runtime;
    }),
  });
});

export type AderAdapterDriverEnv =
  | ChildProcessSpawner.ChildProcessSpawner
  | IdAllocator.IdAllocatorV2
  | ProviderHost.ProviderHost;

export const AderAdapterDriver: ProviderAdapterDriver<AderSettings, AderAdapterDriverEnv> = {
  create: Effect.fn("AderAdapterDriver.create")(
    function* (input: ProviderAdapterDriverCreateInput<AderSettings>) {
      const hostEnvironment = yield* HostProcess.Environment;
      return yield* makeAderAdapter({
        instanceId: input.instanceId,
        settings: { ...input.config, enabled: input.enabled },
        environment: yield* mergeProviderInstanceEnvironment(input.environment, hostEnvironment),
      });
    },
    (effect, input) =>
      effect.pipe(
        Effect.mapError(
          (cause) =>
            new ProviderAdapterDriverCreateError({
              driver: ADER_PROVIDER,
              instanceId: input.instanceId,
              detail: "Failed to create ader adapter.",
              cause,
            }),
        ),
      ),
  ),
};
