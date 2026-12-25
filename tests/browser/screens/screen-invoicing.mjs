const NOW = "2027-01-15T10:00:00Z";

/** A host that keeps every call and refuses when told to. */
const HOST = (more = "") => `
const customers = [
  { id: "ada", name: "Ada Works", contact: "Ann Bell", email: "ann@ada.example", address: ["1 Road"], terms: 30 },
  { id: "bo", name: "Bo Studio", contact: "Bo Lind", email: "bo@bo.example", address: ["2 Road"], terms: 14 },
];
const sent = (number, customer, due, lines) => ({ id: String(number), number: "PT-" + number, customer, status: "sent", issued: "2026-11-01T09:00:00Z", due: due + "T09:00:00Z", lines: lines.map(([price, vat, qty = 1], index) => ({ id: "l" + index, what: "Thing " + index, qty, price, vat })) });
const invoices = [
  sent(1001, "ada", "2026-12-01", [[10000, 20]]),
  sent(1002, "ada", "2027-01-10", [[33, 20], [33, 20], [33, 20]]),
  sent(1003, "bo", "2027-02-01", [[3000, 0, 2]]),
  sent(1004, "bo", "2027-02-02", [[4000, 0]]),
];
const receipts = [
  { id: "p1", kind: "bank", at: "2027-01-15T07:00:00Z", amount: 12069, customer: "ada", from: "ADA", reference: "PT1001 PT1002 LESS FEE", parts: [] },
  { id: "p2", kind: "bank", at: "2027-01-14T07:00:00Z", amount: 11000, from: "SOMEONE", reference: "", parts: [] },
];
const steps = [{ id: "week", day: 7, label: "First reminder", words: "Hello {first}, {total} for {number}." }, { id: "month", day: 30, label: "Final letter", words: "{total}, {first}." }];
window.calls = []; window.refuse = false;
const call = (kind) => async (...args) => { window.calls.push(JSON.parse(JSON.stringify([kind, ...args]))); if (window.refuse) throw new Error("no"); };
createRoot(document.getElementById("root")).render(<Subject.Invoicing className="h-dvh" now="${NOW}" customers={customers} invoices={invoices} receipts={receipts} steps={steps} undoSeconds={1}
  onSaveDraft={call("draft")} onDeleteDraft={call("drop")} onSend={call("send")} onPlace={call("place")} onCredit={call("credit")} onRemind={call("remind")} onCustomer={call("customer")} onSteps={call("steps")} ${more} />);`;

export async function check({ page, mount, assert }) {
  const calls = () => page.evaluate(() => window.calls);
  const until = (count) => page.waitForFunction((n) => window.calls.length >= n, count);
  const refuse = (on) => page.evaluate((value) => { window.refuse = value; }, on);
  const place = page.locator("[data-demo=place]");

  // Tax is rounded once for the rate: three lines of 33p at 20% are £1.19, not £1.21.
  await mount(HOST());
  assert.ok((await page.locator("[data-open='customer:ada']").getAttribute("aria-label")).includes("£121.19"));

  // A payment that is short finds its invoices, closes the gap as a charge, and survives a refusal.
  await page.click("[data-demo=to-place]");
  await page.getByText("They wrote PT-1001 and PT-1002 in the reference.").waitFor();
  await page.getByText("PT-1001 is paid. PT-1002 stays open for £0.50. Ada Works then owes £0.50.").waitFor();
  await page.getByRole("switch", { name: "Treat £0.50 as a bank charge" }).click();
  await page.getByText("PT-1001 and PT-1002 are paid. Ada Works then owes nothing.").waitFor();
  await refuse(true);
  await place.click();
  await page.getByText("is back where it was").waitFor();
  await page.getByText("PT-1001 and PT-1002 are paid. Ada Works then owes nothing.").waitFor(); // what was chosen is still chosen
  await refuse(false);
  await place.click();
  await until(2);
  const placed = { customer: "ada", parts: [{ invoice: "1001", amount: 12000 }, { invoice: "1002", amount: 69, charge: 50 }] };
  assert.deepEqual((await calls())[1], ["place", "p1", placed]);
  await page.getByRole("button", { name: "Undo" }).click();
  await until(3);
  assert.deepEqual((await calls())[2], ["place", "p1", { customer: "ada", parts: [] }]);
  await place.waitFor();
  await place.click();

  // Someone unknown: choose who, then say what happens to what is left over before it can be placed.
  await page.click("[data-demo=next]");
  await page.getByText("Choose who this came from first.").waitFor();
  assert.ok(await place.isDisabled());
  await page.click("[data-demo=payer]");
  await page.getByRole("menuitemradio", { name: /Bo Studio/ }).or(page.getByRole("menuitem", { name: /Bo Studio/ })).first().click();
  await page.getByText("Say what happens to the other £10.00.").waitFor();
  assert.ok(await place.isDisabled());
  // Typing more than an invoice needs stops at what it needs. Typing less frees the rest.
  const amount = page.locator("[data-demo='pay-PT-1003']");
  await amount.fill("900");
  await page.getByText("Say what happens to the other £10.00.").waitFor();
  await amount.fill("45.50");
  await page.getByText("Say what happens to the other £24.50.").waitFor();
  await page.click("[data-demo=rest-keep]");
  await place.click();
  await until(5);
  assert.deepEqual((await calls())[4], ["place", "p2", { customer: "bo", parts: [{ invoice: "1003", amount: 4550 }, { invoice: "1004", amount: 4000 }], rest: "keep" }]);

  // A draft becomes the page beside it, adds up in parts, and can be taken back before it goes.
  await mount(HOST());
  await page.locator("body").press("n");
  await page.click("[data-demo=send]");
  await page.getByText("Choose who this is for. Every line needs").waitFor();
  await page.click("[data-demo=who]");
  await page.getByRole("menuitemradio", { name: /Ada Works/ }).or(page.getByRole("menuitem", { name: /Ada Works/ })).first().click();
  await page.fill("[data-demo=what-0]", "Tiles");
  await page.fill("[data-demo=qty-0]", "1.5");
  await page.fill("[data-demo=price-0]", "33.33");
  await page.getByRole("radio", { name: "Three parts" }).or(page.getByRole("button", { name: "Three parts" })).or(page.getByRole("tab", { name: "Three parts" })).first().click();
  const paper = page.getByRole("article", { name: "Invoice PT-1005" });
  await paper.getByText("£60.00").first().waitFor(); // 1.5 × 33.33 is 50.00 before VAT
  for (const part of ["£20.40", "£19.80"]) await paper.getByText(part).first().waitFor();
  await page.waitForFunction(() => window.calls.some(([kind, one]) => kind === "draft" && one.lines[0].price === 3333 && one.plan?.length === 3));
  await page.click("[data-demo=send]");
  await page.getByRole("button", { name: "Undo" }).click();
  await page.locator("[data-demo=what-0]").waitFor();
  await page.waitForTimeout(1300);
  assert.ok(!(await calls()).some(([kind]) => kind === "send"), "nothing left after Undo");
  await page.click("[data-demo=send]");
  await page.waitForFunction(() => window.calls.some(([kind]) => kind === "send"));

  // Credit everything on an invoice and exactly what is left goes, rounding included.
  await mount(HOST(`defaultView="invoice:1002"`));
  await page.locator("body").press("c");
  await page.click("[data-demo=credit-all]");
  await page.getByText("PT-1002 is then settled.").waitFor();
  await page.click("[data-demo=make-credit]");
  await until(1);
  const [, credit] = (await calls())[0];
  assert.equal(credit.amount, 119);
  assert.deepEqual(credit.parts, [{ invoice: "1002", amount: 119 }]);
  assert.equal(credit.credits.lines.length, 3);

  // One letter covers everything that is late. The schedule moves from the keyboard and steps over a taken day.
  await mount(HOST(`defaultView="customer:ada"`));
  await page.locator("body").press("w");
  assert.equal(await page.locator("[data-demo=letter]").inputValue(), "£121.19, Ann.");
  await page.click("[data-demo=send-letter]");
  await until(1);
  assert.deepEqual((await calls())[0].slice(0, 2), ["remind", "ada"]);
  assert.equal((await calls())[0][2].sum, 12119);

  await mount(HOST(`defaultView="reminders"`));
  const step = page.getByRole("slider", { name: "First reminder" });
  await step.focus();
  await page.keyboard.press("PageUp");
  await until(1);
  assert.equal((await calls())[0][1][0].day, 14);
  assert.equal(await step.getAttribute("aria-valuetext"), "14 days after it was due");
  await refuse(true);
  await page.keyboard.press("ArrowRight");
  await page.getByText("Your schedule didn’t save").waitFor();
  assert.equal(await step.getAttribute("aria-valuenow"), "14");
}

export async function checkTouch({ page, mount, assert }) {
  await mount(HOST());
  await page.tap("[data-demo=to-place]");
  await page.tap("[data-demo=receipt-p1]");
  const place = page.locator("[data-demo=place]");
  await place.waitFor();
  for (const box of [await place.boundingBox(), await page.locator("[data-demo='pay-PT-1001']").boundingBox(), await page.locator("[data-demo=payer]").boundingBox()]) {
    assert.ok(box.height >= 44, "easy to touch");
    assert.ok(box.x >= 0 && box.x + box.width <= 390);
  }
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390, "nothing runs off the side");
  await page.tap("[data-demo=back]");
  await page.locator("[data-demo=receipt-p2]").waitFor();
}
