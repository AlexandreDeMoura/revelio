import { expect, it } from "vitest";
import { pageFromUrl, pageUrl } from "./browser-route";

it("restores shared Flow links, including the path, tab and selected QA Step", () => {
  const url = new URL("http://localhost/?flow=a%2Fb&path=denied&tab=check&qa=0");
  const page = pageFromUrl(url);
  expect(page).toEqual({ name: "flow", flow: "a/b", path: "denied", tab: "check", qa: 0 });
  expect(pageFromUrl(new URL(pageUrl(page), url))).toEqual(page);
});

it("round trips the Part under its Step, Changes, and the Overview", () => {
  for (const search of ["?flow=save&step=1&part=record", "?page=changes", ""]) {
    const url = new URL("http://localhost/" + search);
    expect(new URL(pageUrl(pageFromUrl(url)), url).search).toBe(search);
  }
});

it("reopens Bug or Feature?, the Casebook and an individual Case by URL", () => {
  for (const search of ["?page=cases", "?page=casebook", "?page=case&flag=a%26b"]) {
    const url = new URL("http://localhost/" + search);
    expect(pageUrl(pageFromUrl(url))).toBe("/" + search);
  }
  expect(pageFromUrl(new URL("http://localhost/?page=case"))).toEqual({ name: "overview" });
});
