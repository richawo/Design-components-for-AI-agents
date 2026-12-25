// Product analytics: choosing days, going inside a number, sums that agree on screen, notes, views, refusals, by mouse, keyboard and touch.
import { use } from "./session.mjs";
/** Reads “−£1,234”, “+0.49 pts” or “£12.50” back into a number. */
const figure = (text) => { const found = text.replace(/[,£\s]/g, "").match(/([−+-]?)(\d+(?:\.\d+)?)/); return found ? (/[−-]/.test(found[1]) ? -1 : 1) * Number(found[2]) : NaN; };
const lastOf = async (locator) => { const text = (await locator.innerText()).trim().split(/\s{1,}|\n/).filter((one) => /\d/.test(one)); return figure(text.filter((one) => one !== "pts").at(-1)); };
const near = (a, b, by = 0.001) => Math.abs(a - b) < by;
/** Adds up what a reader can see, in the ledger and in the table. */
async function sums(frame, demo, check, what) {
  const steps = frame.locator('[data-demo^="step-"]'), before = figure((await demo("explain").getByText(/before$|last year$/).locator("..").first().innerText()).split("\n").at(-1));
  let added = 0; for (let at = 0; at < await steps.count(); at++) added += await lastOf(steps.nth(at));
  const [, after] = (await demo("explain").innerText()).match(/\n([£\d.,%]+)\n(?:Look here first|What people noted|$)/) ?? [], by = figure((await demo("explain").locator("h2").innerText()).split(/fell|rose/).at(-1)), fell = /fell/.test(await demo("explain").locator("h2").innerText());
  check(`${what}: the ledger runs from before to now`, near(before + added, figure(after ?? "")), `${before} + ${added} = ${after}`);
  check(`${what}: and agrees with the headline`, near(Math.abs(added), by) && (added < 0) === fell, `${added} ${by}`);
  const rows = frame.locator("tbody tr"); let effect = 0; for (let at = 0; at < await rows.count(); at++) effect += figure((await rows.nth(at).locator("td").last().innerText()));
  check(`${what}: the table’s effects add up to the same`, near(effect, added), `${effect} ${added}`);
}
const period = (demo) => demo("period").innerText();

await use("screen-analytics", {
  why: { run: async ({ frame, demo, still, check, hears }) => {
    await sums(frame, demo, check, "net sales");
    await demo("step-conversion").click(); await still(400);
    const whole = await lastOf(demo("step-conversion")), inside = frame.locator('[data-demo^="inside-"]'); let part = 0; for (let at = 0; at < await inside.count(); at++) part += await lastOf(inside.nth(at));
    check("opening a line shows segments that add up to it", (await inside.count()) > 1 && near(whole, part), `${whole} ${part}`);
    await demo("split-by").click(); await still(); await frame.getByRole("menuitem", { name: "Device" }).or(frame.getByRole("menuitemradio", { name: "Device" })).first().click(); await still(300);
    part = 0; for (let at = 0; at < await inside.count(); at++) part += await lastOf(inside.nth(at));
    check("whichever way it is split", (await inside.count()) === 2 && near(whole, part), `${whole} ${part}`);
    for (const id of ["conversion", "basket", "refunds", "orders"]) { await demo(`metric-${id}`).click(); await still(500); await sums(frame, demo, check, id); }
    await frame.evaluate(() => { navigator.clipboard.writeText = async (text) => { window.copied = text; }; });
    await demo("copy").click(); await hears(/copied/);
    const copied = await frame.evaluate(() => window.copied);
    check("copying gives the same sentence and the same sums, as text", /^Orders, 17 Feb to 16 Mar against the 28 days before\n\nOrders fell 628, or 5\.6%/.test(copied) && /Conversion\s+−1,\d{3}\n/.test(copied), copied);
  } },
  inside: { run: async ({ frame, demo, key, still, check, shows }) => {
    const before = await demo("metric-net").innerText();
    await demo("find-conversion-social").click(); await still(500);
    check("a finding opens that number for that group", (await demo("metric-conversion").getAttribute("aria-pressed")) === "true" && (await demo("filter-channel").innerText()) === "Social");
    check("the view says it has been changed", await shows(demo("save")));
    check("the table moves on to a split that is left", !(await frame.getByRole("radio", { name: "Channel" }).count()));
    await sums(frame, demo, check, "inside Social");
    await frame.getByRole("radio", { name: "Country" }).click(); await still(300); await demo("row-uk").click(); await still(400);
    check("a row goes one further", (await demo("filter-country").innerText()) === "United Kingdom");
    await key("Escape"); check("Escape comes back one step", !(await demo("filter-country").count()) && (await demo("filter-channel").count()) === 1);
    await key("Escape"); check("and then all the way", (await demo("metric-net").innerText()) === before && !(await demo("back").count()), await demo("metric-net").innerText());
    // A group that didn’t exist a year ago
    await frame.getByText("Quarter against last year").first().click(); await still(500);
    await frame.getByRole("radio", { name: "Country" }).click(); await still(300); await demo("row-dk").click(); await still(500);
    check("a rate with nobody in it before says so", /None before/.test(await demo("metric-conversion").innerText()), await demo("metric-conversion").innerText());
    await sums(frame, demo, check, "Denmark, new this year");
  } },
  days: { run: async ({ page, frame, demo, middle, pull, key, still, check }) => {
    const chart = await middle("chart");
    await pull({ x: chart.x + chart.width * 0.12, y: chart.cy }, { x: chart.x + chart.width * 0.3, y: chart.cy + 20 }); await still(300);
    check("dragging across the chart chooses those days", /Dec 2026 to .* Jan 2027/.test(await period(demo)), await period(demo));
    await sums(frame, demo, check, "chosen days");
    const was = await period(demo), edge = await middle("edge-to");
    await pull({ x: edge.cx, y: edge.cy }, { x: edge.cx + 90, y: edge.cy }); await still(300);
    check("an edge makes it longer", was !== await period(demo) && was.split(" to ")[0] === (await period(demo)).split(" to ")[0], await period(demo));
    const long = await period(demo), band = await middle("band");
    await pull({ x: band.cx, y: band.cy + 60 }, { x: band.cx + 120, y: band.cy + 60 }, { drop: false });
    check("the middle carries it along", long !== await period(demo));
    await key("Escape"); await page.mouse.up(); await still(200);
    check("Escape while holding it puts it back", long === await period(demo), await period(demo));
    await demo("period").click(); await still(); await frame.getByText("Last 28 days").last().click(); await still(300);
    await demo("band").focus(); await key("ArrowLeft"); check("arrows move it a day", /16 Feb to 15 Mar/.test(await period(demo)), await period(demo));
    await demo("edge-from").focus(); await key("PageDown"); check("and an edge a week", /9 Feb to 15 Mar/.test(await period(demo)), await period(demo));
    const same = await demo("against").innerText(); check("the days before follow its length", /35 days before/.test(same), same);
    await demo("against").click(); await still(); await frame.getByText("Same weeks last year").last().click(); await still(300);
    await sums(frame, demo, check, "against last year");
  } },
  keyboard: { run: async ({ page, frame, demo, key, still, said, hears, shows, at, check }) => {
    await frame.locator("header").first().click({ position: { x: 420, y: 8 } });
    await key("j"); check("J walks along the numbers", (await demo("metric-sales").getAttribute("aria-pressed")) === "true" && (await at()) === "metric-sales", await at());
    await key("k"); await key("ArrowLeft"); check("arrows slide the days", /16 Feb to 15 Mar/.test(await period(demo)), await period(demo)); await key("ArrowRight");
    await key("b"); check("B turns to the next split", await frame.getByRole("radio", { name: "Country" }).isChecked().catch(() => false) || (await frame.getByRole("radio", { name: "Country" }).getAttribute("aria-checked")) === "true");
    await key("e"); check("E opens the biggest part", (await demo("step-conversion").getAttribute("aria-expanded")) === "true");
    await key("d"); check("D lists every day, with a total", (await shows(frame.getByRole("dialog"))) && /28 days\s+£486,973\s+£518,654\s+−£31,681/.test(await frame.getByRole("dialog").innerText()), (await frame.getByRole("dialog").innerText()).slice(0, 200));
    await key("Escape"); await still(300);
    await key("n"); await page.keyboard.type("Boxes back on time"); check("N writes a note without setting off shortcuts", (await demo("note-text").inputValue()) === "Boxes back on time");
    await key("Enter"); check("Enter keeps it", await hears(/Note added on 16 Mar/), await said());
    check("and it joins what people noted", /16 Mar\s+Boxes back on time/.test(await demo("explain").innerText()));
    await frame.getByRole("button", { name: "Undo" }).last().click(); await still(500);
    check("Undo takes it away again", !/Boxes back on time/.test(await demo("explain").innerText()));
    await key("Meta+k"); await page.keyboard.type("refunds in"); await key("Enter"); await still(500);
    check("⌘K opens a saved view", /Refunds in the Netherlands/.test(await frame.locator("header").first().innerText()) && (await demo("filter-country").innerText()) === "Netherlands");
  } },
  views: { run: async ({ page, frame, demo, key, still, said, hears, shows, check }) => {
    await demo("metric-basket").click(); await still(300);
    await demo("save-as").click(); await still(200); await page.keyboard.type("monday numbers"); await key("Enter");
    check("a name already used is caught where it is typed", await frame.getByText("There is already a view with that name.").isVisible());
    await page.keyboard.press("Meta+a"); await page.keyboard.type("Baskets"); await key("Enter");
    check("a new view is saved and opened", (await hears(/Baskets saved/)) && /^Baskets/.test(await frame.locator("header h1, header h2").first().innerText()), await said());
    check("and is no longer marked as edited", !(await demo("save").count()));
    await demo("more").click(); await still(); await frame.getByText("Delete this view").click();
    check("deleting it moves to its neighbour", (await hears(/Baskets deleted/)) && !(await frame.getByRole("button", { name: "Baskets" }).count()), await said());
    await frame.getByText("Monday numbers").first().click(); await still(300);
    await demo("more").click(); await still(); await frame.getByText("Delete this view").click();
    check("a refused delete says why", await hears(/The board pack reads from Monday numbers/), await said());
    check("and the view is still there, and open", (await shows(frame.getByRole("button", { name: "Monday numbers" }))) && /^Monday numbers/.test(await frame.locator("header h1, header h2").first().innerText()));
    const [file] = await Promise.all([page.waitForEvent("download"), (async () => { await demo("more").click(); await still(); await frame.getByText("Download the days").click(); })()]);
    const fs = await import("node:fs"), text = fs.readFileSync(await file.path(), "utf8").split("\n");
    check("the CSV has both periods, a row a day", text.length === 57 && /^Day,Net sales,Sales/.test(text[0]) && text.at(-1).startsWith("2027-03-16"), `${text.length} ${text[0]}`);
  } },
  empty: { run: async ({ frame, demo, still, check }) => {
    for (const name of ["Denmark", "Recipe sites and partners"]) { await demo("add-filter").click(); await still(); await frame.getByRole("menuitem", { name }).click(); await still(300); }
    check("nothing at all is said plainly", await frame.getByText("Nothing was recorded for Denmark, Recipe sites and partners on these days.").isVisible());
    await frame.getByRole("button", { name: "Show everyone" }).click(); await still(300);
    check("and one press gets out of it", /£486,973/.test(await demo("metric-net").innerText()));
  } },
  phone: { width: 390, height: 844, run: async ({ frame, demo, still, check, shows }) => {
    const seen = await demo("metric-refunds").boundingBox(); check("the whole equation fits", seen.x >= 0 && seen.x + seen.width <= 390, JSON.stringify(seen));
    await demo("note-strike").tap(); await still(400); check("a note opens under its day", await shows(frame.getByRole("dialog", { name: "Note" })));
    await demo("metric-net").tap(); await still(300); check("and closes when you tap away", !(await frame.getByRole("dialog", { name: "Note" }).count()));
    await demo("step-conversion").tap(); await still(400); await demo("inside-social").tap(); await still(500);
    check("going inside works by touch", (await demo("filter-channel").count()) === 1 && (await demo("metric-conversion").getAttribute("aria-pressed")) === "true");
    const small = await frame.evaluate(() => [...document.querySelectorAll("button")].filter((one) => one.getClientRects().length && !one.closest("[aria-hidden=true]") && one.tabIndex >= 0).filter((one) => { const box = (one.closest("tbody tr") ?? one).getBoundingClientRect(), pad = getComputedStyle(one, "::before"), grow = pad.content !== "none" && pad.position === "absolute" ? -2 * parseFloat(pad.top || 0) : 0; return box.height + Math.max(0, grow) < 43.5; }).map((one) => `${one.dataset.demo ?? one.innerText} ${one.getBoundingClientRect().height}`));
    check("everything is big enough to touch", !small.length, small.join(", "));
  } },
  calm: { reducedMotion: "reduce", run: async ({ frame, demo, still, check }) => {
    await demo("metric-visits").click(); await still(50);
    check("with less motion, the number changes at once", /Visits/.test(await demo("explain").locator("h2").innerText())); await sums(frame, demo, check, "visits");
  } },
});
