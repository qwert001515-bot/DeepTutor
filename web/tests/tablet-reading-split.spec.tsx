import React from "react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ReadingWorkspacePage } from "@/components/reading/workspace/ReadingWorkspace";

vi.mock("next/navigation", () => ({
  useParams: () => ({ workspaceId: "reading-tablet" }),
  usePathname: () => "/learning/reading/reading-tablet",
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (value: string) => value }),
}));
vi.mock("@/features/chat/ChatStateAdapter", () => ({
  useChatStateAdapter: () => ({
    state: { isStreaming: false, sessionId: null },
    sendMessage: vi.fn(),
  }),
}));
vi.mock("@/components/reading/workspace/useReadingWorkspace", () => ({
  useReadingWorkspace: () => ({
    workspace: {
      workspace_id: "reading-tablet",
      title: "Collection",
      tabs: [],
      active_material_id: null,
    },
    setWorkspace: vi.fn(),
    conversations: [],
    setConversations: vi.fn(),
    loading: false,
    error: null,
    notice: null,
    setNotice: vi.fn(),
    material: null,
    annotations: [],
    activeTab: undefined,
    activeConversation: null,
    linkedSessionIds: [],
    activeLocator: 1,
    setActiveLocator: vi.fn(),
    transcript: [],
    organizedNotes: null,
    setOrganizedNotes: vi.fn(),
    refresh: vi.fn(),
    switchMaterial: vi.fn(),
    removeMaterial: vi.fn(),
    newConversation: vi.fn(),
    organizeNotes: vi.fn(),
    buildMasteryPath: vi.fn(),
    renameWorkspace: vi.fn(),
    reportViewport: vi.fn(),
    bookmarks: [],
    toggleBookmark: vi.fn(),
    removeBookmark: vi.fn(),
  }),
}));
vi.mock("@/components/reading/ReaderPane", () => ({
  ReaderPane: () => null,
  READER_ASK_EVENT: "dt:reader-ask",
}));
vi.mock("@/components/reading/ReadingActionsProvider", () => ({
  ReadingActionsProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));
vi.mock("@/components/reading/workspace/ReadingCompanion", () => ({
  ReadingCompanion: ({ layoutMode }: { layoutMode?: string }) => (
    <div data-testid="reading-companion" data-layout-mode={layoutMode} />
  ),
}));
vi.mock("@/components/reading/workspace/MediaReadingStage", () => ({
  MediaReadingStage: () => null,
}));
vi.mock("@/components/reading/library/AddMaterialsDialog", () => ({
  AddMaterialsDialog: () => null,
}));
vi.mock("@/components/reading/workspace/WorkspaceChrome", () => ({
  CompanionWelcome: () => null,
  EmptyWorkspace: () => null,
  MaterialFailure: () => null,
  MaterialProcessing: () => null,
  MenuItem: ({ label }: { label: string }) => <span>{label}</span>,
  iconForMaterial: () => () => null,
}));
vi.mock("@/components/reading/workspace/dialogs", () => ({
  ConversationLinkDialog: () => null,
  NotebookCaptureDialog: () => null,
  OrganizedNotesDialog: () => null,
  WorkspaceConfirmDialog: () => null,
  WorkspaceValueDialog: () => null,
}));

let observers: (() => void)[] = [];

function mockTabletViewport(
  width: number,
  orientation: "portrait" | "landscape",
) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation((query: string) => {
      if (query.includes("orientation: portrait")) {
        return {
          matches: orientation === "portrait",
          media: query,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        };
      }
      if (query.includes("orientation: landscape")) {
        return {
          matches: orientation === "landscape",
          media: query,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        };
      }
      const min = query.match(/min-width:\s*(\d+)px/);
      const max = query.match(/max-width:\s*(\d+)px/);
      const matches = min
        ? width >= Number(min[1])
        : max
          ? width <= Number(max[1])
          : false;
      return {
        matches,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      };
    }),
  });
}

beforeEach(() => {
  observers = [];
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(
    () => 1180,
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        observers.push(callback);
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => vi.unstubAllGlobals());

describe("tablet portrait/landscape split and PWA manifest", () => {
  it("stacks material and companion 55/45 on portrait tablets without a blocking scrim", async () => {
    mockTabletViewport(820, "portrait");
    const user = userEvent.setup();
    render(<ReadingWorkspacePage />);

    const openBtn = await screen.findByRole("button", {
      name: "Open the companion",
    });
    await user.click(openBtn);

    const companion = await screen.findByTestId("reading-companion");
    expect(companion).toHaveAttribute("data-layout-mode", "stacked");
    const workspace = document.querySelector("[data-reading-workspace]");
    expect(workspace).toHaveAttribute("data-tablet-split", "portrait");
    const grid = document.querySelector(".relative.grid");
    expect(grid?.className).toContain(
      "grid-rows-[auto_minmax(0,55fr)_minmax(0,45fr)]",
    );
    expect(
      screen.queryByRole("button", { name: "Close panels" }),
    ).not.toBeInTheDocument();
  });

  it("docks the companion side-by-side on landscape tablets with a resize handle", async () => {
    mockTabletViewport(1180, "landscape");
    render(<ReadingWorkspacePage />);

    await waitFor(() =>
      expect(screen.getByTestId("reading-companion")).toHaveAttribute(
        "data-layout-mode",
        "docked",
      ),
    );
    await act(async () => observers.at(-1)?.());
    const workspace = document.querySelector("[data-reading-workspace]");
    expect(workspace).toHaveAttribute("data-tablet-split", "landscape");
    expect(
      screen.getByRole("separator", { name: "Resize reading companion" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Close panels" }),
    ).not.toBeInTheDocument();
  });

  it("ships a valid standalone PWA manifest with 192x192 and 512x512 icons", () => {
    const manifestPath = path.resolve(process.cwd(), "public/manifest.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
      name: string;
      display: string;
      start_url: string;
      icons: Array<{ src: string; sizes: string }>;
    };
    expect(manifest.name).toBe("DeepTutor");
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("/chat");
    expect(manifest.icons.some((icon) => icon.sizes === "192x192")).toBe(true);
    expect(manifest.icons.some((icon) => icon.sizes === "512x512")).toBe(true);
  });
});
