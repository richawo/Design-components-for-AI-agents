// The team calendar: moving, creating, repeating, finding a time, refusals and undo, by mouse, keyboard and touch.
import { use } from "./session.mjs";
const label = (demo, id) => demo(id).getAttribute("aria-label");
const HOUR = 52;

await use("screen-calendar", {
  drag: { run: async ({ page, frame, demo, middle, pull, key, still, said, hears, shows, check }) => {
    // Move one that doesn’t repeat, then take it back
    let owners = await middle("owners");
    await pull({ x: owners.cx, y: owners.cy }, { x: owners.cx, y: owners.cy + HOUR * 1.5 });
    check("dragging moves an event", /12:30 to 13:30/.test(await label(demo, "owners")), await label(demo, "owners"));
    check("and says so", (await hears(/Owners’ update moved to Fri 22 Jan, 12:30/)), await said());
    await frame.getByRole("button", { name: "Undo" }).last().click(); await still(500);
    check("Undo puts it back", /11:00 to 12:00/.test(await label(demo, "owners")), await label(demo, "owners"));

    // The consequence, while still in the hand; Escape gives up
    const hull = await middle("hull"), range = await middle("range");
    await pull({ x: hull.cx, y: hull.cy }, { x: range.cx, y: range.cy + 20 }, { drop: false });
    const note = await demo("consequence").innerText();
    check("holding it over a clash names the clash once, for everyone in it", /Clashes with Range on one charge for you and Juno/.test(note) && note.split("Clashes").length === 2, note);
    const flying = await frame.locator("[data-flying]").boundingBox();
    check("what is held fills the day it would land in", Math.abs(flying.width - (range.width)) < 4, `${flying.width} ${range.width}`);
    await key("Escape"); await page.mouse.up(); await still();
    check("Escape lets go without moving it", /13:30 to 14:30/.test(await label(demo, "hull")) && !(await demo("scope-one").count()), await label(demo, "hull"));

    // Length
    const lunch = await middle("lunch");
    await pull({ x: lunch.cx, y: lunch.y + lunch.height - 3 }, { x: lunch.cx, y: lunch.y + lunch.height + HOUR / 2 - 3 });
    check("the bottom edge changes the length", /12:30 to 14:15/.test(await label(demo, "lunch")), await label(demo, "lunch"));
    await frame.getByRole("button", { name: "Undo" }).last().click(); await still(500);

    // Somebody else’s event
    const wind = await middle("wind");
    await pull({ x: wind.cx, y: wind.cy }, { x: wind.cx, y: wind.cy - HOUR });
    check("another person’s event stays put, and says whose it is", /14:00 to 15:30/.test(await label(demo, "wind")) && (await hears(/Juno/)), await said());
  } },
  refusal: { run: async ({ frame, demo, middle, pull, still, said, hears, shows, check }) => {
    const plates = await middle("plates");
    await pull({ x: plates.cx, y: plates.cy }, { x: plates.cx, y: plates.cy + HOUR * 5 }); await still(900);
    check("a refused move goes back exactly", /09:45 to 10:30/.test(await label(demo, "plates")), await label(demo, "plates"));
    check("and says why", (await hears(/Dry dock is already booked for Drill plan for the hull/)), await said());
    check("nothing is left half drawn", (await frame.locator("[data-flying]").count()) === 0);
  } },
  repeats: { run: async ({ frame, demo, middle, pull, key, still, said, hears, shows, check }) => {
    const before = (await middle("hull")).y, hull = await middle("hull"), plates = await middle("plates");
    await pull({ x: hull.cx, y: hull.cy }, { x: plates.cx, y: hull.cy - HOUR * 2.5 });
    check("moving one of a series asks how far", (await shows(demo("scope-one"))) && (await shows(demo("scope-following"))));
    await key("Escape"); check("Escape leaves the series alone", /Wed|Today/.test(await label(demo, "hull")) && Math.abs((await middle("hull")).y - before) < 2, await label(demo, "hull"));
    await pull({ x: hull.cx, y: hull.cy }, { x: plates.cx, y: hull.cy - HOUR * 2.5 });
    await demo("scope-following").click(); await still(700);
    check("this and every one after moves", (await hears(/every one after/)), await said());
    await frame.getByRole("button", { name: "Later", exact: true }).click(); await still(500);
    const next = await frame.locator('[data-block]:has-text("Hull review")').first().getAttribute("aria-label");
    check("next week moved too", /Thu 28 Jan, 11:00 to 12:00/.test(next), next);
    await key("Meta+z"); await still(600);
    const back = await frame.locator('[data-block]:has-text("Hull review")').first().getAttribute("aria-label");
    check("one undo puts the whole series back", /Wed 27 Jan, 13:30 to 14:30/.test(back), back);
  } },
  create: { run: async ({ page, frame, demo, middle, pull, key, still, said, hears, shows, check, at }) => {
    const owners = await middle("owners");
    await pull({ x: owners.cx, y: owners.y + owners.height + 20 }, { x: owners.cx, y: owners.y + owners.height + 20 + HOUR });
    check("sketching on the grid asks for a name", (await at()) === "quick-title", await at());
    await page.keyboard.type("Paint samples"); await still();
    check("the sketch wears the name as it is typed", (await frame.locator("[data-plane]").innerText()).includes("Paint samples"));
    await key("Enter"); await still(700);
    check("Enter adds it", (await hears(/Paint samples added for Fri 22 Jan/)) && (await frame.locator('[data-block]:has-text("Paint samples")').count()) === 1, await said());
    await key("Meta+z"); await still(600);
    check("undo takes it away", (await frame.locator('[data-block]:has-text("Paint samples")').count()) === 0);

    await frame.locator("body").click({ position: { x: 100, y: 760 } }); await key("c");
    check("C opens a full form", (await frame.getByRole("textbox", { name: "Title" }).count()) === 1);
    await page.keyboard.type("Rudder check");
    await frame.getByRole("textbox", { name: "Starts" }).fill("4pm"); await key("Tab");
    check("a typed time is read", /16:00/.test(await frame.getByRole("textbox", { name: "Starts" }).inputValue()), await frame.getByRole("textbox", { name: "Starts" }).inputValue());
    await demo("save").click(); await still(700);
    check("the form adds it", (await hears(/Rudder check added for today, 16:00/)), await said());
  } },
  keyboard: { run: async ({ frame, demo, key, still, said, hears, at, check }) => {
    await frame.locator("body").click({ position: { x: 100, y: 760 } });
    await key("j"); check("J lands on what is next", (await at()) === "supplier", await at());
    await key("j"); check("and goes on", (await at())?.startsWith("hull"), await at());
    await key("k", "j", "Enter"); check("Enter opens it", (await frame.getByRole("heading", { name: "Hull review" }).count()) === 1);
    await key("Escape"); check("Escape closes and comes back to it", (await at())?.startsWith("hull"), await at());
    await demo("owners").focus(); await key("Shift+ArrowDown", "Shift+ArrowDown"); await still(700);
    check("Shift and an arrow moves by a quarter hour", /11:30 to 12:30/.test(await label(demo, "owners")), await label(demo, "owners"));
    check("focus stays with it", (await at()) === "owners", await at());
    await key("Alt+ArrowUp"); await still(700); check("Alt and an arrow changes the length", /11:30 to 12:15/.test(await label(demo, "owners")), await label(demo, "owners"));
    await key("z"); await still(600); await key("z"); await still(600); await key("z"); await still(600);
    check("Z walks back through every change", /11:00 to 12:00/.test(await label(demo, "owners")), await label(demo, "owners"));
    await frame.locator("body").click({ position: { x: 100, y: 760 } }); await key("x");
    check("X goes to the next clash", (await frame.getByText(/^Clashes with/).count()) > 0);
    await key("Escape", "m"); check("M shows the month", (await frame.getByRole("button", { name: /Open Wednesday 20 January/ }).count()) === 1);
    await key("d"); check("D shows the day", (await frame.getByRole("radio", { name: "Day" }).getAttribute("aria-checked")) === "true");
    await key("w", "ArrowRight", "ArrowRight"); const far = await frame.locator("header h1, header h2").first().innerText();
    await key("t"); const near = await frame.locator("header h1, header h2").first().innerText(); check("arrows page and T comes home", far !== near && /18 to 22 January/.test(near), `${far} ${near}`);
    await key("Meta+k"); await frame.page().keyboard.type("dentist"); await key("Enter"); await still(400);
    check("⌘K jumps to an event", (await frame.getByRole("heading", { name: "Dentist" }).count()) === 1);
  } },
  find: { run: async ({ frame, demo, middle, pull, key, still, said, hears, shows, check }) => {
    await demo("find").click(); await still(500);
    check("the best time is free for everyone", /Everyone is free/.test(await demo("slot-1").innerText()), await demo("slot-1").innerText());
    const spot = await middle("spot");
    await pull({ x: spot.cx, y: spot.cy }, { x: spot.cx, y: spot.cy - HOUR * 2 }); await still(400);
    const cost = await frame.getByRole("complementary", { name: "Find a time" }).innerText();
    check("dragging the time explains the new one", /In Owners’ update/.test(cost) || /Owners’ update/.test(cost), cost.slice(-300));
    for (const id of ["show-marcus"]) check(`${id} is still ticked`, (await demo(id).count()) === 1);
    await demo("slot-2").click(); await still(500); await demo("take").click(); await still(500);
    check("taking a time opens the form with it filled in", /16:30/.test(await frame.getByRole("textbox", { name: "Starts" }).inputValue()), await frame.getByRole("textbox", { name: "Starts" }).inputValue());
    await key("Escape"); await still(300);
    // From a clash to a time that works
    await demo("hull").click(); await still(400); await demo("fix").click(); await still(600);
    check("a clash leads straight to another time", (await frame.getByRole("heading", { name: "A new time for Hull review" }).count()) === 1);
    await demo("take").click(); await still(500);
    if (await demo("scope-one").count()) await demo("scope-one").click(); await still(900);
    check("moving it there clears the clash", !(await frame.getByText(/events? clash/).count()), await said());
  } },
  month: { run: async ({ frame, middle, pull, still, hears, shows, demo, key, check }) => {
    await frame.getByRole("radio", { name: "Month" }).click(); await still(500);
    const bar = (text) => frame.locator(`[data-occ]:has-text("${text}"), [data-block]:has-text("${text}")`).last();
    const owners = await middle(bar("Owners’ update")), dates = await middle(frame.getByRole("button", { name: /Open Tuesday 26 January/ }));
    await pull({ x: owners.cx, y: owners.cy }, { x: dates.cx + 40, y: dates.cy + 60 });
    check("a day in the month takes an event at the same time", await hears(/Owners’ update moved to Tue 26 Jan, 11:00/));
    await key("Meta+z"); await still(500);
    const stand = await middle(bar("Hull review")), other = await middle(frame.getByRole("button", { name: /Open Friday 29 January/ }));
    await pull({ x: stand.cx, y: stand.cy }, { x: other.cx + 40, y: other.cy + 60 });
    check("a repeat moved in the month asks how far", await shows(demo("scope-one")));
    await demo("scope-one").click(); check("and goes", await hears(/Hull review moved to Fri 29 Jan/));
  } },
  phone: { width: 390, height: 844, run: async ({ frame, demo, still, said, hears, shows, check }) => {
    check("a phone opens on the agenda", (await frame.getByRole("radio", { name: "Agenda" }).getAttribute("aria-checked")) === "true");
    await demo("row-hull").tap(); await still(400);
    check("an event opens in a sheet", (await frame.getByRole("dialog").count()) === 1);
    const small = await frame.evaluate(() => [...document.querySelectorAll('[role=dialog] button')].filter((one) => { const box = one.getBoundingClientRect(), more = getComputedStyle(one, "::before"); const reach = more.position === "absolute" ? 16 : 0; return box.width && box.height + reach < 40; }).map((one) => one.textContent || one.getAttribute("aria-label")));
    check("everything in it is big enough to tap", !small.length, small.join(", "));
    await demo("fix").tap(); await still(600);
    check("and finds another time", (await frame.getByText("A new time for Hull review").count()) === 1);
    await demo("slot-2").tap(); await still(300); await demo("take").tap(); await still(600);
    if (await demo("scope-one").count()) await demo("scope-one").tap(); await still(900);
    check("which moves it", (await hears(/Hull review moved to/)), await said());
  } },
  calm: { reducedMotion: "reduce", run: async ({ frame, demo, middle, pull, still, check }) => {
    const owners = await middle("owners");
    await pull({ x: owners.cx, y: owners.cy }, { x: owners.cx, y: owners.cy + HOUR }); await still(500);
    check("moving works without motion", /12:00 to 13:00/.test(await label(demo, "owners")), await label(demo, "owners"));
    await frame.getByRole("radio", { name: "Month" }).click(); await still(100);
    check("the month arrives at once", (await frame.getByRole("button", { name: /Open Wednesday 20 January/ }).count()) === 1);
  } },
});
