import { type EnvironmentId, type ScopedThreadRef } from "@t3tools/contracts";
import { useGT } from "gt-react";

import { useQuietThreadShell } from "../../state/entities";
import { linkedThreadSurface } from "../../linkedThreadSurface";
import { EmbeddedThreadPane } from "../chat/EmbeddedThreadPane";
import { LinkedThread } from "../chat/LinkedThreadPane";
import { useWorkflowThreadOpen } from "./useWorkflowThreadOpen";

export { useOpenThreadPage } from "../chat/EmbeddedThreadPane";

/** What a transcript's tab is called: the step its agent did, or the thread's own title. */
export function WorkflowThreadTabLabel({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const gt = useGT();
  const shell = useQuietThreadShell(threadRef);
  const step = shell?.workflowRun?.step;
  return step === undefined
    ? (shell?.title ?? gt({ context: "fallback title of a coding agent's thread" })`Agent`)
    : gt({ context: "tab: the agent thread of a workflow step" })`${{ step }} · transcript`;
}

/**
 * An agent step's thread beside its run: the same chat as anywhere, composer included, so a
 * person can read what the agent did and talk to it without leaving the run.
 */
export default function WorkflowThreadPane({
  viaEnvironmentId,
  threadRef,
}: {
  /** The environment running the workflow. */
  readonly viaEnvironmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef;
}) {
  const threadOpen = useWorkflowThreadOpen(viaEnvironmentId, threadRef.environmentId);
  if (threadOpen.open === "linked" && threadOpen.label !== null) {
    const surface = linkedThreadSurface({
      viaEnvironmentId,
      ...threadRef,
      label: threadOpen.label,
      title: null,
    });
    return <LinkedThread key={surface.id} panelRef={null} surface={surface} visible />;
  }
  return <EmbeddedThreadPane threadRef={threadRef} />;
}
