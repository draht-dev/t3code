import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as Effect from "effect/Effect";
import { describe } from "@effect/vitest";

import { DrahtOrchestratorReplayHarness } from "../src/orchestration-v2/Adapters/DrahtAdapterV2.testkit.ts";
import { itRunsReplayFixtures, runReplayFixture } from "../testkit/ProviderReplayFixtures.ts";

describe("Draht replay fixtures", () => {
  itRunsReplayFixtures("draht", (input) =>
    runReplayFixture({ ...input, harness: DrahtOrchestratorReplayHarness }).pipe(
      Effect.provide(NodeCrypto.layerSecureRandom),
    ),
  );
});
