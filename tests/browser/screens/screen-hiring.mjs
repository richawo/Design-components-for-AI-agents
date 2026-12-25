const NOW = "2027-01-14T11:20:00Z";

/** A host that keeps every call, refuses when told to, and only opens the others' scorecards once it has this person's. */
const HOST = `
const people = [
  { id: "me", name: "Ada Price", role: "Lead", busy: [{ from: "2027-01-15T09:00:00Z", to: "2027-01-15T12:00:00Z", what: "Review" }] },
  { id: "ben", name: "Ben Oak", role: "Engineer", busy: [{ from: "2027-01-15T13:00:00Z", to: "2027-01-15T14:00:00Z" }] },
  { id: "cy", name: "Cy Moss", role: "Finance" },
];
const jobs = [{ id: "j", title: "Planner", team: "Ops", place: "Here", openings: 1, owner: "ben", pay: { from: 40000, to: 50000, budget: 52000, peers: [42000, 48000], above: "cy" },
  criteria: [{ id: "calm", label: "Stays calm", looks: "Stays calm when it is loud." }, { id: "plan", label: "Plans well", looks: "Plans a day that works." }] }];
const base = { job: "j", email: "a@a.example", now: "Planner", place: "Away", timeZone: "Asia/Tokyo", applied: "2027-01-02T09:00:00Z", since: "2027-01-10T09:00:00Z", heard: "2027-01-05T09:00:00Z", source: "Jobs page", answers: [{ question: "Why?", answer: "Because." }], history: [], interviews: [], notes: [] };
const met = (cards) => [{ id: "i1", kind: "Work session", at: "2027-01-12T09:00:00Z", mins: 60, people: ["me", "ben"], cards }];
const BEN = { by: "ben", at: "2027-01-12T11:00:00Z", marks: [{ criterion: "calm", mark: "strong", saw: "Never raised their voice." }, { criterion: "plan", mark: "strong", saw: "Secret plan words." }], forward: true, why: "Yes from Ben." };
const candidates = [
  { ...base, id: "new", number: 7, name: "Nadia Hidden", stage: "applied" },
  { ...base, id: "owe", number: 3, name: "Owen Sealed", stage: "decision", interviews: met([{ by: "ben", at: BEN.at }]) },
  { ...base, id: "rdy", number: 4, name: "Rita Ready", stage: "decision", hopes: 49000, interviews: met([BEN, { ...BEN, by: "me" }]) },
];
window.calls = []; window.refuse = false;
const call = (kind) => async (...args) => { window.calls.push([kind, ...args]); if (window.refuse) throw new Error("no"); };
createRoot(document.getElementById("root")).render(<Subject.HiringPipeline className="h-dvh" now="${NOW}" people={people} jobs={jobs} candidates={candidates} currentUserId="me" defaultView="job:j"
  onMove={call("move")} onSchedule={call("schedule")} onOffer={call("offer")} onClose={call("close")} onReopen={call("reopen")} onNote={call("note")}
  onScorecard={async (id, interview, card) => { await call("card")(id, interview, card); return met([BEN, card]); }} />);`;

export async function check({ page, mount, assert }) {
  const calls = () => page.evaluate(() => window.calls);
  const until = (count) => page.waitForFunction((n) => window.calls.length >= n, count);
  const body = () => page.evaluate(() => document.body.innerText);

  // Names stay hidden until the first call.
  await mount(HOST);
  await page.getByText("Applicant 7").first().waitFor();
  assert.ok(!(await body()).includes("Nadia"));

  // A scorecard needs words, keeps them through a refusal, and only then opens the others.
  await page.click("[data-open=owe]");
  await page.getByRole("heading", { name: "Write yours first" }).waitFor();
  assert.equal(await page.locator("[data-sealed]").count(), 3);
  await page.click("[data-demo=calm-missing]");
  await page.click("[data-demo=send-card]");
  await page.getByText("Say what you saw.").waitFor();
  assert.deepEqual(await calls(), []);
  await page.fill("[data-demo=saw-calm]", "Talked over Ben twice.");
  await page.click("[data-demo=plan-unasked]");
  await page.click("[data-demo=forward-no]");
  await page.fill("[data-demo=why]", "I want to see them listen.");
  await page.evaluate(() => { window.refuse = true; });
  await page.click("[data-demo=send-card]");
  await page.getByText("Your words are still here").waitFor();
  assert.equal(await page.locator("[data-demo=saw-calm]").inputValue(), "Talked over Ben twice.");
  assert.equal(await page.locator("[data-sealed]").count(), 3);
  await page.evaluate(() => { window.refuse = false; });
  await page.click("[data-demo=send-card]");
  await page.getByRole("heading", { name: "You disagree about one thing" }).waitFor();
  await page.getByText("Secret plan words.").waitFor();
  assert.equal(await page.locator("[data-sealed]").count(), 0);
  const [, , , card] = (await calls()).at(-1);
  assert.deepEqual(card.marks, [{ criterion: "calm", mark: "missing", saw: "Talked over Ben twice." }, { criterion: "plan", mark: "unasked", saw: "" }]);
  assert.equal(card.forward, false);

  // The keyboard walks the board and moves a card. An offer stays closed while a scorecard is missing.
  await mount(HOST);
  await page.focus("[data-open=owe]");
  await page.keyboard.press("m");
  const offer = page.getByRole("menuitemradio", { name: /Offer/ }).or(page.getByRole("menuitem", { name: /Offer/ })).first();
  await offer.waitFor();
  assert.ok((await offer.isDisabled()) || (await offer.getAttribute("aria-disabled")) === "true");
  await page.keyboard.press("Escape");
  await page.focus("[data-open=owe]");
  await page.keyboard.press("ArrowLeft");
  await page.waitForFunction(() => document.activeElement?.getAttribute("data-open") === "new");

  // Dragging picks a stage. Undo and a refusal both put the card back.
  const drag = async (id, stage) => {
    await page.waitForFunction((one) => document.querySelectorAll(`[data-node=${one}]`).length === 1, id); // the copy it left has gone
    const from = await page.locator(`[data-node=${id}]`).boundingBox(), to = await page.locator(`[data-column=${stage}]`).boundingBox();
    await page.mouse.move(from.x + 60, from.y + 30);
    await page.mouse.down();
    await page.mouse.move(from.x + 90, from.y + 60, { steps: 4 });
    await page.mouse.move(to.x + to.width / 2, to.y + 200, { steps: 8 });
    await page.mouse.up();
  };
  const inColumn = (stage, id) => page.locator(`[data-column=${stage}] [data-node=${id}]`).waitFor();
  await drag("new", "call");
  await inColumn("call", "new");
  await page.getByText("Nadia Hidden moved to First call").waitFor();
  await page.getByRole("button", { name: "Undo" }).click();
  await inColumn("applied", "new");
  await until(2);
  assert.deepEqual(await calls(), [["move", ["new"], "call"], ["move", ["new"], "applied"]]);
  await page.evaluate(() => { window.refuse = true; });
  await drag("new", "interview");
  await page.getByText("didn’t save").waitFor();
  await inColumn("applied", "new");

  // Going over the band adds a signer, and the offer is what the host receives.
  await mount(HOST);
  await page.click("[data-open=rdy]");
  await page.click("[data-demo=make-offer]");
  const salary = page.getByRole("slider", { name: "Salary offered" });
  await salary.focus();
  for (let i = 0; i < 2; i++) await page.keyboard.press("PageUp");
  await page.getByText("£1,000 over the top of the band, so Cy signs too").waitFor();
  const sent = (await calls()).at(-1);
  assert.equal(sent[2].salary, 51000);
  assert.deepEqual(sent[2].route.map((step) => step.who), ["ben", "cy"]);

  // A time that suits nobody says who, and both clocks are shown.
  await mount(HOST);
  await page.click("[data-open=rdy]");
  await page.keyboard.press("s");
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Your side is free.").waitFor();
  const block = dialog.getByRole("slider", { name: "Start time" });
  await block.focus();
  await dialog.getByText("08:00 to 08:45").waitFor();
  await dialog.getByText("17:00 for Rita").waitFor();
  for (let i = 0; i < 2; i++) await page.keyboard.press("PageDown");
  for (let i = 0; i < 2; i++) await page.keyboard.press("PageUp");
  await dialog.getByText("You are busy until 12:00, Review.").waitFor();

  // Saying no to somebody unread keeps their name hidden on the page, and puts it in what is sent.
  await mount(HOST);
  await page.click("[data-open=new]");
  await page.keyboard.press("x");
  await page.getByText("Dear applicant 7,").waitFor();
  await page.getByRole("checkbox", { name: "Plans well" }).click();
  assert.ok(!(await body()).includes("Nadia"));
  await page.click("[data-demo=send-letter]");
  await until(1);
  assert.ok((await calls())[0][1].new.body.startsWith("Dear Nadia,"));

  // A letter needs a reason, warns about empty words, waits until their morning and can be taken back.
  await mount(HOST);
  await page.click("[data-open=rdy]");
  await page.keyboard.press("x");
  assert.ok(await page.locator("[data-demo=send-letter]").isDisabled());
  await page.getByRole("checkbox", { name: "Plans well" }).click();
  await page.getByText("The job needs someone who plans a day that works.").waitFor();
  await page.fill("[data-demo=letter-words]", "We had stronger candidates.");
  await page.getByText("This is about other people.").waitFor();
  await page.fill("[data-demo=letter-words]", "Show us one plan you changed.");
  await page.click("[data-demo=send-letter]");
  await until(1);
  const [, letters] = (await calls())[0];
  assert.equal(letters.rdy.sendAt, "2027-01-15T00:00:00.000Z", "nine in the morning in Tokyo");
  assert.ok(letters.rdy.body.startsWith("Dear Rita,") && letters.rdy.body.includes("Show us one plan you changed."));
  await page.getByRole("button", { name: "Undo" }).click();
  await until(2);
  assert.deepEqual((await calls())[1], ["reopen", ["rdy"]]);
  await inColumn("decision", "rdy");
}

export async function checkTouch({ page, mount, assert }) {
  await mount(HOST);
  await page.tap("[data-open=owe]");
  const send = page.locator("[data-demo=send-card]");
  await send.waitFor();
  for (const box of [await send.boundingBox(), await page.locator("[data-demo=calm-strong]").boundingBox()]) {
    assert.ok(box.height >= 44, "easy to touch");
    assert.ok(box.x >= 0 && box.x + box.width <= 390);
  }
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390, "nothing runs off the side");
}
