import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { launchChromium } from "../../scripts/lib/browser.mjs";
import { mountFixture } from "../../scripts/lib/component-fixture.mjs";

const browser = await launchChromium();
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  reducedMotion: "reduce",
});
const errors = [];
page.on("pageerror", error => errors.push(error.message));
try {
  await mountFixture(page, "auth-otp", "free", `
    window.calls = [];
    createRoot(document.getElementById('root')).render(
      <Subject.AuthOtp autoFocus={false} onVerify={async code => {
        window.calls.push(code);
        return { ok: false, reason: 'invalid' };
      }} />
    );
  `);
  const field = page.getByRole("textbox", { name: "6-digit verification code" });
  await field.focus();
  const prevented = await field.evaluate(element => {
    element.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    const key = new KeyboardEvent("keydown", {
      key: "Enter", isComposing: true, keyCode: 229,
      bubbles: true, cancelable: true,
    });
    element.dispatchEvent(key);
    return key.defaultPrevented;
  });
  assert.equal(prevented, false, "Composing Enter belongs to the input method");
  await field.evaluate(element => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setter.call(element, "123456");
    element.dispatchEvent(new InputEvent("input", {
      data: "123456", inputType: "insertCompositionText", isComposing: true, bubbles: true,
    }));
  });
  assert.deepEqual(await page.evaluate(() => window.calls), [], "Draft composition must not verify");
  assert.equal(await field.inputValue(), "123456", "Keep the input method's draft intact");
  await field.evaluate(element => element.dispatchEvent(new CompositionEvent("compositionend", {
    data: "123456", bubbles: true,
  })));
  await page.waitForFunction(() => window.calls.length === 1);
  assert.deepEqual(await page.evaluate(() => window.calls), ["123456"]);
  await field.evaluate(element => element.dispatchEvent(new InputEvent("input", {
    data: "123456", inputType: "insertText", bubbles: true,
  })));
  assert.deepEqual(await page.evaluate(() => window.calls), ["123456"], "Final input cannot duplicate submission");
  assert.deepEqual(errors, []);
  const out = process.env.OTP_COMPOSITION_RECEIPT;
  if (out) {
    fs.writeFileSync(out, JSON.stringify({
      at: new Date().toISOString(), status: "pass", composingEnterPrevented: prevented,
      exactCodes: await page.evaluate(() => window.calls),
      sourceSha256: createHash("sha256").update(fs.readFileSync("registry/free/auth-otp/auth-otp.tsx")).digest("hex"),
      scope: "Synthetic browser composition lifecycle at390px,reduced motion. No physical IME or SMS autofill claim.",
    }, null, 2) + "\n");
  }
  console.log("OTP composition defers verification until commit, without consuming Enter or double submission.");
} finally {
  await browser.close();
}
