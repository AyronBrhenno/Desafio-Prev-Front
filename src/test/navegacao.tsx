import { createRequire } from "node:module";
import { cleanup, render } from "@testing-library/react";
import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { useSyncExternalStore, type ReactNode } from "react";
import { afterEach, vi } from "vitest";

const require = createRequire(import.meta.url);
const { AppRouterContext } = require("next/dist/shared/lib/app-router-context.shared-runtime") as typeof import("next/dist/shared/lib/app-router-context.shared-runtime");
const { PathnameContext, PathParamsContext, SearchParamsContext } = require("next/dist/shared/lib/hooks-client-context.shared-runtime") as typeof import("next/dist/shared/lib/hooks-client-context.shared-runtime");

function assinar(mudou: () => void) {
  window.addEventListener("popstate", mudou);
  return () => window.removeEventListener("popstate", mudou);
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

export function renderComNavegacao(conteudo: ReactNode, rota: string, params: Record<string, string> = {}) {
  window.history.replaceState(null, "", rota);
  const pushState = window.history.pushState.bind(window.history);
  vi.spyOn(window.history, "pushState").mockImplementation((...args) => {
    pushState(...args);
    window.dispatchEvent(new PopStateEvent("popstate"));
  });

  const router = {
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
    push: vi.fn((href: string) => window.history.pushState(null, "", href)),
    replace: vi.fn(),
    prefetch: vi.fn(),
    bfcacheId: rota,
  } satisfies AppRouterInstance;

  function Navegacao({ children }: { children: ReactNode }) {
    const href = useSyncExternalStore(assinar, () => window.location.href);
    const url = new URL(href);
    return (
      <AppRouterContext.Provider value={router}>
        <PathnameContext.Provider value={url.pathname}>
          <SearchParamsContext.Provider value={url.searchParams}>
            <PathParamsContext.Provider value={params}>{children}</PathParamsContext.Provider>
          </SearchParamsContext.Provider>
        </PathnameContext.Provider>
      </AppRouterContext.Provider>
    );
  }

  return { ...render(conteudo, { wrapper: Navegacao }), router };
}
