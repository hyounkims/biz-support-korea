import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import AppShell from "../components/AppShell";
import Intro from "../pages/Intro";
import { LanguageProvider } from "./LanguageProvider";

const wrap = (el: React.ReactElement, path = "/") =>
  renderToString(
    createElement(MemoryRouter, { initialEntries: [path] }, createElement(LanguageProvider, null, el)),
  );

describe("language UI", () => {
  it("AppShell has KO/EN select and no trial badge", () => {
    for (const path of ["/", "/staff"]) {
      const html = wrap(createElement(AppShell, null, "x"), path);
      expect(html).toContain("<select");
      expect(html).toContain('value="ko"');
      expect(html).toContain('value="en"');
      expect(html).not.toContain("Trial mode");
      expect(html).not.toContain("체험 모드");
    }
  });
  it("Intro renders both language buttons", () => {
    const html = wrap(createElement(Intro));
    expect(html).toContain("한국어");
    expect(html).toContain("English");
    expect(html).toContain("aria-pressed");
  });
});
