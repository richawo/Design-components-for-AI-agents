"use client";

import { useEffect, useState } from "react";

/**
 * A preview is a demo on a public page, and some components carry a real way to
 * ring someone, even 999. Here a phone link says so instead of dialling. The
 * component keeps its working link in the code people take away.
 */
export function QuietCalls({ notice }: { notice: string }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a[href^="tel:" i], a[href^="sms:" i]') : null;
      if (!link) return;
      event.preventDefault();
      setShown((count) => count + 1);
    };
    // A middle click opens links too, and doesn't arrive as a click.
    window.addEventListener("click", onClick, true);
    window.addEventListener("auxclick", onClick, true);
    return () => { window.removeEventListener("click", onClick, true); window.removeEventListener("auxclick", onClick, true); };
  }, []);
  useEffect(() => {
    if (!shown) return;
    const timer = window.setTimeout(() => setShown(0), 9000);
    return () => window.clearTimeout(timer);
  }, [shown]);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-3 top-3 z-[2147483000] flex justify-center">
      {shown > 0 && <p key={shown} className="max-w-[26rem] rounded-2xl bg-[#111] px-4 py-3 text-center text-[14px] leading-[1.45] text-white shadow-[0_12px_40px_rgb(0_0_0/.35),0_0_0_1px_rgb(255_255_255/.16)]">{notice}</p>}
    </div>
  );
}
