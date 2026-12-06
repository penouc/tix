import { EnvironmentId } from "@t3tools/contracts";
import { expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";

const environmentId = EnvironmentId.make("remote-desktop-test");

vi.mock("../../state/environments", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../state/environments")>()),
  useEnvironments: () => ({
    environments: [{ environmentId, label: "Studio", connection: { phase: "connected" } }],
  }),
}));

vi.mock("../../state/remoteDesktop", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../state/remoteDesktop")>()),
  useRemoteDesktopStatus: () => ({ status: null, loaded: true, refresh: () => {} }),
}));

import { RemoteDesktopSettingsSection } from "./RemoteDesktopSettingsSection";

it("names the remote desktop switch after its environment", async () => {
  await using screen = await render(<RemoteDesktopSettingsSection />);
  await expect
    .element(screen.getByRole("switch", { name: "Enable remote desktop on Studio" }))
    .toBeInTheDocument();
});
