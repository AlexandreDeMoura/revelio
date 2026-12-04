import type { Page } from "./host";

export function pageFromUrl(url: URL): Page {
  const query = url.searchParams;
  const flow = query.get("flow");
  if (!flow) {
    const name = query.get("page");
    if (name === "changes" || name === "cases" || name === "casebook") return { name };
    const flag = query.get("flag");
    if (name === "case" && flag) return { name, flag };
    return { name: "overview" };
  }
  const page: Extract<Page, { name: "flow" }> = { name: "flow", flow };
  if (query.get("tab") === "check") page.tab = "check";
  for (const key of ["path", "part"] as const) {
    const value = query.get(key);
    if (value) page[key] = value;
  }
  for (const key of ["step", "qa"] as const) {
    const value = query.get(key);
    if (value && /^\d+$/.test(value) && Number.isSafeInteger(Number(value))) page[key] = Number(value);
  }
  return page;
}

export function pageUrl(page: Page) {
  if (page.name === "overview") return "/";
  if (page.name === "case") return "/?" + new URLSearchParams({ page: page.name, flag: page.flag });
  if (page.name !== "flow") return "/?page=" + page.name;
  const query = new URLSearchParams({ flow: page.flow });
  if (page.path && page.path !== "main") query.set("path", page.path);
  if (page.tab === "check") query.set("tab", page.tab);
  if (page.step !== undefined) query.set("step", String(page.step));
  if (page.part) query.set("part", page.part);
  if (page.qa !== undefined) query.set("qa", String(page.qa));
  return "/?" + query;
}
