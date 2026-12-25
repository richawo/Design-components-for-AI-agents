const NOW = "2026-12-22T14:32:00Z";

/** A host that keeps every call and refuses when told to. Runs are the test's own, so nothing moves on its own. */
const HOST = `
const at = (seconds) => new Date(Date.parse("${NOW}") - seconds * 1000).toISOString();
const agents = [{ id: "refunds", name: "Refunds", job: "Sends refunds", version: "v14", earlier: [1, 1], limit: 20, cap: 2, atLimit: "ask", queued: 3 }];
const base = { agent: "refunds", version: "v14", goal: "Refund the right people.", cap: 2, plan: ["Tell them"] };
const START = [
  { ...base, id: "ask", task: "Refund three people", status: "waiting", startedAt: at(100), steps: [{ id: "a1", kind: "read", title: "Found the orders", at: at(100), ms: 40000, cost: 0.1 }, { id: "a2", kind: "ask", title: "Asked to send 3 refunds", at: at(60), cost: 0 }],
    ask: { id: "q", kind: "approval", since: at(60), title: "It wants to refund 3 people", why: "All three qualify.", one: "refund", from: { name: "the refunds account", balance: 100 }, yes: [], no: [], lines: [{ id: "l1", label: "Ada", amount: 10.1 }, { id: "l2", label: "Ben", amount: 20.2, flag: "Already refunded" }, { id: "l3", label: "Cy", amount: 0.3 }] } },
  { ...base, id: "pay", task: "Pay nine invoices", status: "running", startedAt: at(90), steps: [{ id: "p1", kind: "change", title: "Paying suppliers", at: at(90), cost: 0.2, progress: { done: 6, total: 9, one: "payment", secs: 9 } }] },
  { ...base, id: "look", task: "Count the shelves", status: "running", startedAt: at(30), steps: [{ id: "k1", kind: "read", title: "Reading the count", at: at(30), cost: 0.1 }] },
];
window.calls = []; window.refuse = false;
function Host() {
  const [runs, setRuns] = React.useState(START);
  window.setRuns = setRuns;
  return <Subject.AgentOperations className="h-dvh" now="${NOW}" agents={agents} trials={[]} runs={runs} undoSeconds={1}
    onAction={async (id, action) => { window.calls.push([id, action]); if (window.refuse) throw new Error("no"); }}
    onHold={async (holding) => { window.calls.push(["hold", holding]); }} />;
}
createRoot(document.getElementById("root")).render(<Host />);`;

export async function check({ page, mount, assert }) {
  const calls = () => page.evaluate(() => window.calls);
  const until = (count) => page.waitForFunction((n) => window.calls.length >= n, count);

  // An approval counts to the penny, can be taken back, and reaches the host once.
  await mount(HOST);
  await page.click("[data-demo=open-ask]");
  await page.getByText("£30.60").first().waitFor();
  await page.click("[data-demo=leave-out]");
  await page.getByRole("button", { name: "Send 2 refunds, £10.40" }).click();
  await page.click("[data-demo=undo]");
  await page.waitForTimeout(1400);
  assert.deepEqual(await calls(), [], "an approval taken back never reaches the host");
  await page.getByRole("button", { name: "Send 2 refunds, £10.40" }).waitFor();
  await page.keyboard.press("a");
  await until(1);
  await page.waitForTimeout(500);
  const [[id, action], ...rest] = await calls();
  assert.equal(id, "ask");
  assert.equal(action.kind, "approve");
  assert.deepEqual(action.lines, ["l1", "l3"]);
  assert.equal(rest.length, 0, "it is sent once");
  await page.getByRole("heading", { name: "You approved 2 refunds, £10.40" }).waitFor();

  // A refused message puts the run back and returns the words.
  await mount(HOST);
  await page.click("[data-lane=look]");
  await page.evaluate(() => { window.refuse = true; });
  await page.keyboard.press("m");
  await page.keyboard.type("Check the top shelf");
  await page.keyboard.press("Enter");
  await page.getByText("didn’t go through").waitFor();
  assert.equal(await page.locator("[data-demo=say]").inputValue(), "Check the top shelf");
  assert.equal(await page.getByText("You told it something").count(), 0);

  // Stopping says what each run does first, then stops every one of them and holds new work.
  await mount(HOST);
  await page.keyboard.press("s");
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Finishes payment 7 of 9").waitFor();
  await page.click("[data-demo=stop-go]");
  await until(4);
  const stopped = await calls();
  assert.deepEqual(stopped.filter(([, one]) => one.kind === "stop").map(([run]) => run).sort(), ["ask", "look", "pay"]);
  assert.equal(new Set(stopped.filter(([, one]) => one.id).map(([, one]) => one.id)).size, 3, "every action has its own id");
  assert.ok(stopped.some(([kind, value]) => kind === "hold" && value === true));
  await page.getByText("1 run is finishing one change").waitFor();

  // The whole lane opens its run, and Escape comes back to it.
  await mount(HOST);
  const lane = await page.locator("[data-lane=look]").boundingBox();
  await page.mouse.click(lane.x + lane.width * 0.45, lane.y + lane.height / 2);
  await page.getByRole("heading", { name: "Reading the count" }).waitFor();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.activeElement?.getAttribute("data-lane") === "look");
  await page.keyboard.press("k");
  await page.waitForFunction(() => document.activeElement?.getAttribute("data-lane") === "pay");

  // The example's own trace: the wrong turn is named, and stepping back shows only what had changed by then.
  await mount(`createRoot(document.getElementById("root")).render(<Subject.default defaultRun="marsh" />);`);
  await page.getByText("It failed at").waitFor();
  const moment = page.getByRole("complementary", { name: "The run at this moment" });
  assert.equal(await moment.getByRole("listitem").filter({ hasText: "Refunded £94.00" }).count(), 1);
  await page.getByRole("button", { name: "step 4" }).click();
  await moment.getByText("Nothing yet, at this point.").waitFor();
}

export async function checkTouch({ page, mount, assert }) {
  await mount(HOST);
  await page.tap("[data-demo=open-ask]");
  const send = page.locator("[data-demo=approve]");
  await send.waitFor();
  const box = await send.boundingBox();
  assert.ok(box.height >= 44, "the approve button is easy to touch");
  assert.ok(box.x >= 0 && box.x + box.width <= 390);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390, "nothing runs off the side");
}
