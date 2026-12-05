import { expect } from "e2e";
import { test, WEB } from "./t3.ts";

test(
  "A project fleet stays grouped after reloading and opens its own threads",
  WEB,
  async ({ t3, app, browser, screen }) => {
    const atlas = await t3.project("Atlas");
    const relay = await t3.project("Relay");
    await t3.project("Wayfinder");
    await t3.project("Observatory");
    const scout = await t3.thread({
      project: atlas,
      title: "Survey landing sites",
      messages: ["Survey the workspace"],
    });
    await t3.thread({
      project: relay,
      title: "Calibrate antenna",
      messages: ["Check the signal"],
      model: "question",
    });
    await t3.open(scout);
    await screen.getByRole("button", "Solar system").tap();
    const ready = browser.locator('[data-solar-ready="true"] canvas');
    await ready.waitFor();
    await screen.getByRole("button", "Zoom into Atlas").waitFor();
    await app.screenshot("system-overview");
    await screen.getByRole("button", "Group projects").tap();
    const dialog = screen.getByRole("dialog", "Group projects");
    await dialog.getByRole("textbox", "Planet name").fill("Meridian");
    await dialog.getByText("Atlas", { exact: true }).tap();
    await dialog.getByText("Relay", { exact: true }).tap();
    await dialog.getByRole("button", "Save").tap();
    await screen.getByRole("heading", "Meridian").waitFor();
    await browser.reload();
    await screen.getByRole("button", "System overview").tap();
    await screen.getByRole("button", "Zoom into Meridian").tap();
    await ready.waitFor();
    await screen.getByRole("button", "Zoom in").tap();
    await screen.getByRole("button", "Rotate view").tap();
    const ship = screen.getByRole("link", "Survey landing sites", { exact: true });
    await screen.getByRole("link", /Calibrate antenna.*Waiting/).waitFor();
    await app.screenshot("planet-fleet");
    await screen.getByRole("button", "Open full screen").tap();
    await screen.getByRole("button", "Exit full screen").waitFor();
    await app.screenshot("meridian-orbit");
    await screen.getByRole("button", "Exit full screen").tap();
    await ship.tap();
    await screen.getByText("Survey the workspace", { exact: true }).waitFor();
    expect(decodeURIComponent(new URL(await browser.url()).pathname.split("/").at(-1) ?? "")).toBe(
      scout.threadId,
    );
    await browser.back();
    await screen.getByRole("button", "Edit planet").tap();
    await screen.getByRole("button", "Ungroup projects").tap();
    await expect(screen.getByRole("button", "Zoom into Atlas")).toBeVisible();
    await expect(screen.getByRole("button", "Zoom into Relay")).toBeVisible();
  },
);
