"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  Suspense,
} from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { PageChromeProvider } from "./PageChrome";
import { useTranslation } from "react-i18next";
import { useDevice } from "@/hooks/useDevice";
import type { ReactNode } from "react";

/* Lets the sidebar dismiss the drawer after a nav click without every layout
   threading a callback down through WorkspaceSidebar/UtilitySidebar. Null on
   desktop and anywhere outside AppShell, so `drawer?.close()` is a no-op there
   rather than a crash. */
const SidebarDrawerContext = createContext<{ close: () => void } | null>(null);

export function useSidebarDrawer() {
  return useContext(SidebarDrawerContext);
}

interface AppShellProps {
  /** The route group's sidebar (workspace or utility). */
  sidebar: ReactNode;
  /** Bar above the page (the layout variant decides what, if anything). */
  pageBar?: ReactNode;
  homeHref?: string;
  children: ReactNode;
}

/**
 * The app frame, shared by the (workspace) and (utility) route groups.
 *
 * Two layouts, picked by width:
 *
 *   >= 768px  sidebar and content are siblings in a flex row — unchanged from
 *             what this app has always rendered.
 *   <  768px  the sidebar leaves the flow entirely and becomes an overlay
 *             drawer behind a scrim, with a compact top bar owning the toggle.
 *             A 220px fixed column against a 390px viewport leaves 170px of
 *             content, and the overflow is clipped rather than scrollable.
 *
 * The split is expressed in CSS (`max-md:` / `md:`), not in `useDevice()`, so
 * the very first server-rendered paint is already correct on a phone. JS only
 * owns the part that is stateful anyway: whether the drawer is open.
 */
export default function AppShell({ sidebar, pageBar, children, homeHref = "/" }: AppShellProps) {
  const { t } = useTranslation();
  const pathname = usePathname();
  const { isMobile } = useDevice();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const close = useCallback(() => setDrawerOpen(false), []);

  // Any route change hands the screen back to the content. Compared during
  // render rather than in an effect (same pattern as SessionViewerPanel's
  // session reset) so the drawer never paints open over the new route.
  const [trackedPathname, setTrackedPathname] = useState(pathname);
  if (trackedPathname !== pathname) {
    setTrackedPathname(pathname);
    setDrawerOpen(false);
  }

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);

  // Keep the shell aligned with the visible area above the on-screen keyboard
  // on iOS/iPadOS Safari, where `interactive-widget=resizes-content` is not
  // honored and `100dvh` does not shrink when the virtual keyboard opens.
  useEffect(() => {
    if (typeof window === "undefined" || !window.visualViewport) return;
    const vv = window.visualViewport;
    const root = document.documentElement;
    const syncViewportHeight = () => {
      // Only pin pixel height when the visual viewport is meaningfully smaller
      // than the layout viewport (virtual keyboard open) so normal scrolling
      // keeps using native `100dvh`.
      if (vv.height > 0 && window.innerHeight - vv.height > 80) {
        root.style.setProperty("--app-dvh", `${Math.round(vv.height)}px`);
      } else {
        root.style.removeProperty("--app-dvh");
      }
    };
    syncViewportHeight();
    vv.addEventListener("resize", syncViewportHeight);
    vv.addEventListener("scroll", syncViewportHeight);
    window.addEventListener("orientationchange", syncViewportHeight);
    return () => {
      vv.removeEventListener("resize", syncViewportHeight);
      vv.removeEventListener("scroll", syncViewportHeight);
      window.removeEventListener("orientationchange", syncViewportHeight);
      root.style.removeProperty("--app-dvh");
    };
  }, []);

  return (
    <SidebarDrawerContext.Provider value={{ close }}>
      {/* dvh, not vh: iOS Safari's 100vh includes the retracted address bar, so
          a vh-sized shell pushes the composer under it. `--app-dvh` tracks
          `visualViewport.height` whenever the virtual keyboard is open. */}
      <div className="flex h-dvh h-[var(--app-dvh,100dvh)] overflow-hidden">
        {drawerOpen ? (
          <div
            onClick={close}
            aria-hidden
            className="fixed inset-0 z-40 bg-[var(--overlay)] backdrop-blur-[1px] md:hidden"
          />
        ) : null}

        {/* `inert` (not just translate-x) while closed: a drawer parked
            off-screen still holds ~20 focusable nav items, and without this
            Tab walks the user into a sidebar they cannot see. This is the
            half `max-md:` cannot express, hence useDevice(). */}
        <div
          inert={isMobile && !drawerOpen ? true : undefined}
          className={`max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-50 max-md:overscroll-contain max-md:shadow-xl max-md:transition-transform max-md:duration-200 max-md:ease-out ${
            drawerOpen ? "max-md:translate-x-0" : "max-md:-translate-x-full"
          }`}
        >
          {sidebar}
        </div>

        <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[var(--background)]">
          <div className="flex min-h-[52px] shrink-0 items-center gap-1.5 border-b border-[var(--border)] px-1.5 pt-[env(safe-area-inset-top)] md:hidden">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={t("Open navigation")}
              aria-expanded={drawerOpen}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[var(--muted-foreground)] transition-colors hover:bg-[var(--muted)]/55 hover:text-[var(--foreground)] active:bg-[var(--muted)]"
            >
              <Menu size={20} strokeWidth={1.7} />
            </button>
            <Link href={homeHref} className="flex min-h-[44px] items-center gap-1.5 px-1">
              <Image
                src="/brand/color-logo.png"
                alt="DeepTutor"
                width={20}
                height={20}
                className="h-5 w-5"
              />
              <Image
                src="/brand/color-word.png"
                alt="DeepTutor"
                width={1200}
                height={310}
                className="h-[18px] w-auto"
              />
            </Link>
          </div>

          {/* The bar and the page share slots: a page header hands its
              actions up into the bar (see PageChrome). */}
          <PageChromeProvider>
            {pageBar}
            <div className="min-h-0 flex-1 overflow-hidden">
              <Suspense fallback={<div aria-busy="true" className="h-full bg-[var(--background)]" />}>
                {children}
              </Suspense>
            </div>
          </PageChromeProvider>
        </main>
      </div>
    </SidebarDrawerContext.Provider>
  );
}
