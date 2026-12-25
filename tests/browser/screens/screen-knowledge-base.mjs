// The company handbook: vouching for a page, writing in it, commenting, going back in time, moving pages, searching, refusals, by mouse, keyboard and touch.
import { use } from "./session.mjs";
/** The page’s words, a line a block, as a reader sees them. */
const words = (frame) => frame.evaluate(() => [...document.querySelectorAll("[data-demo=editor] [data-field]")].map((one) => one.textContent));
const has = async (frame, text) => (await words(frame)).some((one) => one === text);
/** Drags across some words, the way a person selects them. */
async function select(page, frame, text) {
  const box = await frame.evaluate((find) => { const walk = document.createTreeWalker(document.querySelector("[data-demo=editor]"), 4); while (walk.nextNode()) { const at = walk.currentNode.textContent.indexOf(find); if (at < 0) continue; walk.currentNode.parentElement.scrollIntoView({ block: "center" }); const range = document.createRange(); range.setStart(walk.currentNode, at); range.setEnd(walk.currentNode, at + find.length); const one = range.getBoundingClientRect(); return { x: one.left, y: one.top + one.height / 2, width: one.width }; } }, text);
  await page.mouse.move(box.x + 0.5, box.y); await page.mouse.down(); await page.mouse.move(box.x + box.width + 0.5, box.y, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(250);
}
const caretAfter = async (frame, page, text) => { await select(page, frame, text); await page.keyboard.press("ArrowRight"); await page.waitForTimeout(120); };
const chosen = (frame) => frame.evaluate(() => document.getSelection().toString());
const heading = (frame) => frame.locator("header h1").first().innerText();

await use("screen-knowledge-base", {
  checking: { run: async ({ frame, demo, still, check, hears, said, key }) => {
    check("an overdue page says so, and who has changed it since", /due to be read again 14 days ago[\s\S]*Callum and Dev changed 5 things since\. Auto belays, which it links to, has changed too\. 2 open comments\./.test(await demo("doubt").innerText()), await demo("doubt").innerText());
    await demo("check").click(); await still(400);
    const kinds = await frame.evaluate(() => [...document.querySelectorAll("[data-what]")].map((one) => one.dataset.what)), first = await frame.locator("[data-what=changed]").first();
    check("checking shows those five changes and no others", kinds.filter((one) => one !== "same").length === 5, kinds.join());
    check("written into the words", (await first.locator("del").allInnerTexts()).join() === "25,08:30" && (await first.locator("ins").allInnerTexts()).join() === "35,08:20", await first.innerText());
    await demo("true").click(); await still(500);
    check("saying yes renews it and says until when", await frame.getByText("Checked. You’ll be asked again on 11 May.").isVisible(), await said());
    check("the count in the sidebar goes down", /checking\s*1$/.test(await frame.getByRole("button", { name: /What needs checking/ }).innerText()));
    check("and it can be taken back", await hears(/Checked/) && await demo("next").isVisible());
    await demo("next").click(); await still(400);
    check("the next one follows on", /First aid kits/.test(await heading(frame)) && await frame.getByText("Nothing on this page has changed").isVisible(), await heading(frame));
    check("a page that hasn’t changed is shown plainly", !(await frame.locator("[data-what]:not([data-what=same])").count()) && await frame.getByText("Gloves, a whole box").isVisible());
    await key("Escape"); check("Escape goes back to reading", await demo("editor").isVisible());
  } },
  writing: { run: async ({ page, frame, demo, key, still, check, hears, said }) => {
    await caretAfter(frame, page, "Count the float into the till"); await page.keyboard.type(", twice");
    check("typing lands where the caret is", await has(frame, "Count the float into the till, twice and write it down"), (await words(frame)).join(" | "));
    await key("Meta+z"); check("one undo takes back the whole run of typing", await has(frame, "Count the float into the till and write it down"), (await words(frame)).join(" | "));
    await key("Meta+Shift+z"); check("and redo brings it back", await has(frame, "Count the float into the till, twice and write it down")); await key("Meta+z");
    await key("Meta+ArrowRight"); await key("Enter"); await page.keyboard.type("Turn the heating on");
    check("Return in a checklist starts another item", (await frame.getByRole("checkbox", { name: "Turn the heating on" }).count()) === 1);
    await key("Enter"); await key("Enter"); await page.keyboard.type("## By nine");
    check("Return on an empty item leaves the list, and ## makes a subheading", (await frame.locator("[data-demo=editor] h3", { hasText: /^By nine$/ }).count()) === 1, (await words(frame)).join(" | "));
    await key("Enter"); await page.keyboard.type("/tab"); await still(200); await key("Enter");
    check("/ and a few letters makes a table", (await frame.locator("[data-demo=editor] table").count()) === 2);
    await page.keyboard.type("Who"); await key("Tab"); await page.keyboard.type("When"); await key("Tab", "Tab"); await page.keyboard.type("Callum"); await key("Tab", "Tab", "Tab", "Tab", "Tab", "Tab"); await page.keyboard.type("Yuki");
    const rows = await frame.locator("[data-demo=editor] table").nth(0).locator("tr").allInnerTexts();
    check("Tab walks the cells and adds a row at the end", rows.length === 4 && /Who\s+When/.test(rows[0]) && /Callum/.test(rows[1]) && /Yuki/.test(rows[3]), rows.join(" / "));
    await select(page, frame, "Lights on"); await key("Meta+b");
    check("⌘B makes the chosen words bold", (await frame.locator("[data-demo=editor] .font-semibold", { hasText: /^Lights on$/ }).count()) === 1 && (await chosen(frame)) === "Lights on", await chosen(frame));
    await key("Meta+b"); check("and again takes it off", !(await frame.locator("[data-demo=editor] .font-semibold", { hasText: /^Lights on$/ }).count()));
    await caretAfter(frame, page, "Walk the mats"); await key("Alt+ArrowUp");
    const list = await words(frame); check("Alt with an arrow moves a block", list.findIndex((one) => one.startsWith("Walk the mats")) < list.findIndex((one) => one.startsWith("Lights on")), list.slice(0, 5).join(" | "));
    await select(page, frame, "booking tablet"); await frame.getByRole("button", { name: "Link", exact: true }).click(); await still(200); await page.keyboard.type("closing"); await key("Enter");
    check("words can link to another page", (await frame.locator("[data-demo=editor] a", { hasText: /^booking tablet$/ }).count()) === 1);
    check("it saves by itself", await hears(/Saved/), await said());
  } },
  across: { run: async ({ page, frame, key, check, demo, still }) => {
    // From the middle of one block to the middle of another
    const point = (text, after) => frame.evaluate(([find, end]) => { const walk = document.createTreeWalker(document.querySelector("[data-demo=editor]"), 4); while (walk.nextNode()) { const at = walk.currentNode.textContent.indexOf(find); if (at < 0) continue; const range = document.createRange(); range.setStart(walk.currentNode, at + (end ? find.length : 0)); const one = range.getBoundingClientRect(); return { x: one.left, y: one.top + one.height / 2 }; } }, [text, after]);
    const from = await point("Walk the mats", true), to = await point(" before 11:00", false);
    await page.mouse.move(from.x + 0.5, from.y); await page.mouse.down(); await page.mouse.move(to.x + 0.5, to.y, { steps: 10 }); await page.mouse.up(); await still(200);
    await key("Backspace"); check("deleting across blocks joins what is left", await has(frame, "Walk the mats before 11:00") && !(await has(frame, "Look at the booking tablet for school groups before 11:00")), (await words(frame)).join(" | "));
    await key("Meta+z"); check("and undo puts every block back", (await has(frame, "Look at the booking tablet for school groups before 11:00")) && (await frame.locator("[data-comment=every]").count()) > 0);
    // Pasting
    await caretAfter(frame, page, "Count the float into the till and write it down"); await key("Meta+ArrowRight");
    await frame.evaluate(() => { const data = new DataTransfer(); data.setData("text/plain", "# From the old folder\n- [x] Kettle on\n- Biscuits out\nThat’s all."); document.querySelector("[data-demo=editor]").dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true })); }); await still(300);
    check("pasted Markdown arrives as blocks", (await frame.locator("[data-demo=editor] h2", { hasText: "From the old folder" }).count()) === 1 && (await frame.getByRole("checkbox", { name: "Kettle on" }).getAttribute("aria-checked")) === "true" && await has(frame, "That’s all."), (await words(frame)).slice(5, 12).join(" | "));
    // An input method that composes, such as Japanese or an Android keyboard
    await key("Meta+ArrowRight"); const client = await page.context().newCDPSession(page);
    await client.send("Input.imeSetComposition", { text: "すし", selectionStart: 2, selectionEnd: 2 }); await client.send("Input.insertText", { text: "寿司" }); await still(300);
    check("composed text is kept", (await words(frame)).some((one) => one.includes("寿司") && !one.includes("すし")), (await words(frame)).filter((one) => /[すし寿司]/.test(one)).join(" | "));
    await page.keyboard.type(" ok"); check("and typing carries on after it", (await words(frame)).some((one) => one.includes("寿司 ok")), (await words(frame)).filter((one) => /寿司/.test(one)).join(" | "));
    void demo;
  } },
  comments: { run: async ({ page, frame, demo, key, still, check, hears, shows, said }) => {
    await select(page, frame, "booking tablet"); check("choosing words offers a comment", await shows(demo("comment")));
    await demo("comment").click(); await still(300); await page.keyboard.type("Which one? There are two now.");
    check("the keyboard goes to the comment, not the page", (await demo("reply").inputValue()) === "Which one? There are two now." && !(await words(frame)).join().includes("Which one?"), (await words(frame))[0]);
    await key("Enter"); await still(500);
    check("the comment stands beside its words", await frame.locator("article", { hasText: "Which one?" }).isVisible());
    const gap = await frame.evaluate(() => { const card = [...document.querySelectorAll("article")].find((one) => /Which one/.test(one.textContent)), id = card.dataset.thread; return Math.abs(card.getBoundingClientRect().top - document.querySelector(`[data-comment="${id}"]`).getBoundingClientRect().top); });
    check("level with them", gap < 14, gap);
    await key("Escape"); await caretAfter(frame, page, "Look at the "); await page.keyboard.type("front desk "); await still(200);
    check("and stays on them when words are added before", (await frame.locator("[data-demo=editor] [data-comment]", { hasText: /^booking tablet$/ }).count()) === 1);
    await frame.locator("[data-comment=every]").first().click(); await still(300); await demo("resolve").click();
    check("resolving takes the mark away", (await hears(/Comment resolved/)) && !(await frame.locator("[data-comment=every]").count()), await said());
    await frame.getByRole("button", { name: "Undo" }).last().click(); await still(400); check("Undo brings it back", (await frame.locator("[data-comment=every]").count()) > 0);
    await demo("page-falls").click(); await still(400);
    check("a page somebody else keeps can’t be typed in", (await demo("editor").getAttribute("aria-readonly")) === "true" && await frame.getByText("Only Bernadette can edit").isVisible());
    await select(page, frame, "wave the ambulance in"); check("but can still be asked about", (await shows(demo("comment"))) && !(await frame.getByRole("button", { name: "Bold" }).count()));
  } },
  history: { run: async ({ page, frame, demo, key, still, check, hears, said }) => {
    await demo("history").click(); await still(300); await key("j", "j"); await still(200);
    check("J goes back through the versions", (await demo("version-2").getAttribute("aria-current")) === "true" && await frame.getByText("You changed 3 things").isVisible());
    await demo("restore").click(); await still(500);
    check("an old version comes back", (await has(frame, "Pull one auto belay in each bay to the floor and let it go, as on Auto belays")) && await hears(/Back to how it was on 29 Oct 2026/), await said());
    await demo("history").click(); await still(300); check("and is itself a version, on top", /You/.test(await demo("version-0").innerText()) && (await frame.locator("[data-demo^=version-]").count()) === 5, await frame.locator("[data-demo^=version-]").allInnerTexts().then((all) => all.join(" / ")));
    await key("Escape"); await frame.getByRole("button", { name: "Undo" }).last().click().catch(() => {}); await still(400);
    check("Undo returns to today’s words", await has(frame, "Pull every auto belay to the floor and let it go, as on Auto belays"), (await words(frame)).slice(0, 6).join(" | "));
    void page;
  } },
  tree: { run: async ({ page, frame, demo, middle, pull, key, still, check, hears, said, at }) => {
    const order = () => frame.evaluate(() => [...document.querySelectorAll("[role=treeitem]")].map((one) => `${one.ariaLevel}${one.dataset.row}`).join(" "));
    const began = await order(), first = await middle("page-first"), setting = await middle("page-setting");
    await pull({ x: first.cx, y: first.cy }, { x: setting.x + 30, y: setting.y + 3 }); await still(500);
    check("dragging a page changes the order", /1first 1setting/.test(await order()) && await hears(/Your first week moved/), await order());
    await frame.getByRole("button", { name: "Undo" }).last().click(); await still(500); check("Undo puts it back", (await order()) === began, await order());
    const closing = await middle("page-closing"), safety = await middle("page-safety");
    await pull({ x: closing.cx, y: closing.cy }, { x: safety.x + 48, y: safety.y + safety.height - 3 }); await still(500);
    check("and into another page", /1safety 2closing 2falls/.test(await order()), await order());
    const kits = await middle("page-kits"), desk = await middle("page-desk");
    await pull({ x: kits.cx, y: kits.cy }, { x: desk.x + 26, y: desk.y + desk.height - 3 }); await still(1200);
    check("a move that is refused goes back, and says why", /2kits 2ropes/.test(await order()) && await hears(/Safety pages stay together/), `${await order()} ${await said()}`);
    await demo("page-first").click(); await demo("page-first").focus(); await key("Alt+ArrowUp"); check("Alt with an arrow moves it from the keyboard", /1first 1desk/.test(await order()) && (await at()) === "page-first", await order());
    await key("ArrowUp"); check("arrows walk the tree", (await at()) !== "page-first", await at());
    await frame.getByRole("button", { name: "New page", exact: true }).click(); await still(300); await page.keyboard.type("Lost property"); await key("Enter"); await page.keyboard.type("In the box under the desk.");
    check("a new page takes its title, then its words", /Lost property/.test(await heading(frame)) && await has(frame, "In the box under the desk."), await heading(frame));
    await demo("more").click(); await still(200); await frame.getByText("Delete", { exact: true }).last().click(); check("deleting says what went", await hears(/Lost property deleted/), await said());
  } },
  offline: { run: async ({ page, frame, demo, still, check, hears, shows, said }) => {
    await caretAfter(frame, page, "Count the float into the till"); await page.context().setOffline(true); await page.keyboard.type(", twice");
    check("words that can’t be saved stay, and the page says so", await shows(frame.getByRole("button", { name: "Not saved. Try again" })) && await has(frame, "Count the float into the till, twice and write it down"), await said());
    await demo("every").click(); await still(200); await frame.getByRole("menuitemradio", { name: "6 months" }).click();
    check("anything else goes back, with the reason", (await hears(/You’re offline/)) && /every 3 months/.test(await demo("every").innerText()), await demo("every").innerText());
    await page.context().setOffline(false); check("back online they are saved without asking", await hears(/Saved/) && await has(frame, "Count the float into the till, twice and write it down"), await said());
  } },
  empty: { run: async ({ frame, demo, still, check, key, page }) => {
    for (const id of ["first", "desk", "setting", "safety", "opening"]) { await demo(`page-${id}`).click(); await still(200); await demo("more").click(); await still(200); await frame.getByRole("menuitem", { name: "Delete" }).click(); await still(500); }
    check("with every page gone it asks for the first", await demo("first-page").isVisible());
    await demo("first-page").click(); await still(400); await page.keyboard.type("Wifi"); await key("Enter"); await page.keyboard.type("On the back of the till.");
    check("which can be written straight away", await has(frame, "On the back of the till."), (await words(frame)).join(" | "));
  } },
  search: { run: async ({ page, frame, demo, key, still, check, shows }) => {
    await frame.locator("header h1").first().click(); await key("/"); await page.keyboard.type("red tag"); await still(200);
    check("search finds words in a page and the heading they’re under", /Auto belays\s*When one fails/.test(await frame.getByRole("option").first().innerText()), await frame.getByRole("option").first().innerText());
    await key("Enter"); await still(500);
    check("Return goes to the very line", /Auto belays/.test(await heading(frame)) && await frame.getByText("Red tag on the gate, with the date and your name").isVisible());
    await key("Meta+k"); await page.keyboard.type("holds"); await still(200); check("and warns about pages nobody stands behind", /Last checked 6 Oct 2025/.test(await frame.getByRole("listbox").innerText()), await frame.getByRole("listbox").innerText());
    await page.keyboard.press("Meta+a"); await page.keyboard.type("swimming pool"); await still(200); check("nothing found is said plainly", await shows(frame.getByText("No page says “swimming pool”.")));
    await key("Escape"); await key("g"); await still(300);
    check("G lists what needs checking", await frame.getByText("2 pages need reading again").isVisible()); await frame.getByText("Everyone’s").click(); await still(300);
    check("with the pages nobody looks after", await frame.getByText("Nobody looks after these").isVisible());
    await demo("due-holds").getByRole("button", { name: "Give it to" }).click(); await still(200); await frame.getByRole("menuitem", { name: "Yuki Tanabe" }).click(); await still(500);
    check("which can be given to somebody", await demo("due-holds").getByRole("button", { name: "Check it" }).isVisible());
  } },
  phone: { width: 390, height: 844, run: async ({ frame, demo, still, check, shows }) => {
    await frame.locator("[data-comment=early]").first().tap(); await still(400); check("marked words open their comment", await shows(frame.getByRole("dialog")) && /setting day\?/.test(await frame.getByRole("dialog").innerText()));
    await frame.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).tap(); await still(400);
    await demo("check").tap(); await still(400); const bar = await demo("true").boundingBox(); check("the question fits at the foot", bar.x > 0 && bar.x + bar.width <= 390 && bar.y + bar.height <= 844, JSON.stringify(bar)); await demo("true").tap(); await still(400);
    await demo("next").tap(); await still(400); check("and carries on to the next page", /First aid kits/.test(await heading(frame)));
    const small = await frame.evaluate(() => [...document.querySelectorAll("button")].filter((one) => one.getClientRects().length && !one.closest("[inert]") && one.tabIndex >= 0).filter((one) => { const box = one.getBoundingClientRect(), pad = getComputedStyle(one, "::before"), grow = pad.content !== "none" && pad.position === "absolute" ? -2 * parseFloat(pad.top || 0) : 0; return box.height + Math.max(0, grow) < 43.5; }).map((one) => `${one.dataset.demo ?? one.ariaLabel ?? one.innerText} ${one.getBoundingClientRect().height}`));
    check("everything is big enough to touch", !small.length, small.join(", "));
  } },
  calm: { reducedMotion: "reduce", run: async ({ frame, demo, still, check }) => { await demo("check").click(); await still(50); check("with less motion it is simply there", await frame.getByText("Is this page still true?").isVisible()); } },
});
