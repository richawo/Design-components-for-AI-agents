"use client";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { ComponentStyleProvider } from "./component-style";

const PreviewFrame = lazy(() => import("./preview-frame").then((module) => ({ default: module.PreviewFrame })));

/** Room for the frame's own toolbar, so the article doesn't move when it arrives. */
const TOOLBAR = 60;

/**
 * One free component, working inside an article. Nothing loads until the reader
 * is nearly there, so an article costs the same to open as it did without it.
 */
export function BlogLive({ slug, name, height, theme, hasDemo }: { slug: string; name: string; height: number; theme: "light" | "dark"; hasDemo: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!box.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setNear(true);
      observer.disconnect();
    }, { rootMargin: "300px 0px" });
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={box} data-blog-live={slug} style={{ minHeight: height + TOOLBAR }}>
      {near && (
        <ComponentStyleProvider slug={slug} tier="free" styles={["original"]}>
          <Suspense fallback={null}>
            <PreviewFrame slug={slug} name={name} height={height} platform="web" theme={theme} hasDemo={hasDemo} />
          </Suspense>
        </ComponentStyleProvider>
      )}
    </div>
  );
}
