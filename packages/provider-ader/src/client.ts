import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import { defineProviderClient } from "@t3tools/provider-core/client";

import { AderSettings } from "./settings.ts";

const INK = { light: "#1B1B19", dark: "#1B1B19" };

export const aderClient = defineProviderClient({
  driverKind: ProviderDriverKind.make("ader"),
  label: "ader",
  settingsSchema: AderSettings,
  installCommand: "curl -fsSL https://ader.draht.dev/install.sh | sh",
  // The prompt mark of https://ader.draht.dev, with its strokes drawn as fills.
  icon: {
    viewBox: "0 0 36 36",
    fill: { light: "#FA5529", dark: "#FA5529" },
    paths: [
      { d: "M8 0h20a8 8 0 0 1 8 8v20a8 8 0 0 1-8 8H8a8 8 0 0 1-8-8V8a8 8 0 0 1 8-8z" },
      { d: "M7 7.6 19 18 7 28.4v-4.7l6.6-5.7L7 12.3z", fill: INK },
      { d: "M18 24.25h11v3.5H18z", fill: INK },
    ],
  },
});
