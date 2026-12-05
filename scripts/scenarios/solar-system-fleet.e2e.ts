import { expect } from "e2e";
import { T3_HOME } from "../e2e.config.ts";
import { makeState, runPromise, test, WEB } from "./t3.ts";

test(
  "The fleet separates active work from decisions and keeps replies and drafts with their sessions",
  WEB,
  async ({ t3, app, browser, screen }) => {
    await browser.setViewport({ width: 1440, height: 900 });
    const atlas = await t3.project("Atlas");
    const relay = await t3.project("Relay");
    await t3.project("Kepler");
    await t3.project("Vega");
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
    await runPromise(
      makeState(T3_HOME).cli([
        "thread",
        "start",
        atlas,
        "Scan the sector",
        "--provider",
        "devReplay",
        "--model",
        "bench-stream",
        "--title",
        "Scan the sector",
      ]),
    );
    await t3.open(scout);
    await screen.getByRole("button", "Agent fleet", { exact: true }).tap();
    const needs = screen.getByRole("region", "Needs you");
    const active = screen.getByRole("region", "Active", { exact: true });
    const quiet = screen.getByRole("region", "Other sessions");
    await expect(needs.getByRole("button", /Calibrate antenna.*Needs your input/)).toBeVisible();
    await expect(active.getByRole("button", /Scan the sector/)).toBeVisible();
    await app.screenshot("fleet-overview");

    await screen.getByRole("button", "Orbital chart", { exact: true }).tap();
    const chart = screen.getByRole("region", "Orbital chart", { exact: true });
    const planets = chart.getByRole("complementary", "Planets");
    await browser.locator('[data-solar-ready="true"] canvas').waitFor();
    await app.screenshot("orbital-system");
    await browser.setViewport({ width: 390, height: 844 });
    await chart
      .getByRole("group", "Filter sessions")
      .getByRole("button", /Needs you\s*1/)
      .tap();
    await expect(planets.getByRole("button", /Atlas/)).toHaveCount(0);
    await planets.getByRole("button", /Relay/).tap();
    await browser.locator('[data-solar-ready="true"] canvas').waitFor();
    await chart.getByRole("button", "Calibrate antenna", { exact: true }).tap();
    await screen
      .getByRole("dialog")
      .getByRole("heading", "Calibrate antenna", { exact: true })
      .waitFor();
    await screen.getByRole("button", "Close chat").tap();
    await chart.getByRole("button", "System overview", { exact: true }).tap();
    await browser.setViewport({ width: 1440, height: 900 });
    await screen.getByRole("button", "Sessions", { exact: true }).tap();

    await quiet.getByRole("button", /Survey landing sites/).tap();
    const chat = screen.getByRole("dialog");
    await chat.getByText("Survey the workspace", { exact: true }).waitFor();
    await chat.getByRole("textbox").fill("Compare the northern sites");
    await chat.getByRole("button", /Calibrate antenna/).tap();
    await chat.getByText("Check the signal", { exact: true }).waitFor();
    await app.screenshot("fleet-chat");
    await chat.getByRole("button", "Next session").tap();
    await chat.getByRole("heading", "Scan the sector", { exact: true }).waitFor();
    await chat.getByRole("button", "Next session").tap();
    await chat.getByRole("heading", "Survey landing sites", { exact: true }).waitFor();
    await expect(chat.getByRole("textbox")).toContainText("Compare the northern sites");
    await chat.getByRole("button", "Submit message", { exact: true }).tap();
    await chat.getByText("second fixture turn complete", { exact: true }).waitFor();
    expect(new URL(await browser.url()).pathname).toBe("/solar-system");
    await chat.getByRole("button", /Calibrate antenna/).tap();
    await chat.getByText("Strict schemas (Recommended)", { exact: true }).tap();
    await chat.getByRole("button", "Submit", { exact: true }).tap();
    await chat.getByText("plan questions fixture complete", { exact: true }).waitFor();
    await chat.getByRole("button", "Close chat").tap();
    await expect(needs.getByText("No sessions need your attention.")).toBeVisible();

    await browser.setViewport({ width: 390, height: 844 });
    const search = screen.getByRole("searchbox", "Find a session");
    await search.fill("Survey");
    await quiet.getByRole("button", /Survey landing sites/).tap();
    await chat.getByRole("button", "Switch session").tap();
    await chat.getByRole("searchbox", "Find a session").fill("Relay");
    await chat.getByRole("button", /Calibrate antenna/).tap();
    await chat.getByRole("heading", "Calibrate antenna", { exact: true }).waitFor();
    await chat.getByRole("button", "Close chat").tap();
    await expect(search).toHaveValue("Survey");
    await search.fill("");
    await browser.setViewport({ width: 1280, height: 800 });

    await screen.getByRole("button", "Orbital chart", { exact: true }).tap();
    await screen.getByRole("button", "Group projects").tap();
    const editor = screen.getByRole("dialog", "Group projects");
    await editor.getByRole("textbox", "Planet name").fill("Meridian");
    await editor.getByText("Atlas", { exact: true }).tap();
    await editor.getByText("Relay", { exact: true }).tap();
    await editor.getByRole("button", "Save").tap();
    await screen.getByRole("combobox", "Project scope").getByText("Meridian").waitFor();
    await browser.reload();
    await browser.locator('[data-solar-ready="true"] canvas').waitFor();
    await screen.getByRole("button", "Open full screen").tap();
    await chart.getByRole("button", "Zoom in", { exact: true }).tap();
    await chart.getByRole("button", "Reset view", { exact: true }).tap();
    await browser.locator('[data-solar-ready="true"] canvas').waitFor();
    await app.screenshot("planet-orbit");
    await screen.getByRole("button", "Scan the sector", { exact: true }).tap();
    await chat.getByRole("heading", "Scan the sector", { exact: true }).waitFor();
    await browser.keyboard.press("Escape");
    await screen.getByRole("button", "Edit planet").tap();
    await screen.getByRole("button", "Ungroup projects").tap();
    await expect(screen.getByRole("button", "Zoom into Atlas")).toBeVisible();
  },
);
