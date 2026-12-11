import { AppRouterCacheProvider } from "@mui/material-nextjs/v16-appRouter";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Provedores } from "@/app/provedores";
import "@/index.css";

export const metadata: Metadata = {
  title: "MTPrev Digital — protótipo acadêmico",
  description: "MTPrev Digital — protótipo acadêmico não oficial de atendimento previdenciário.",
  robots: { index: false },
  icons: { icon: "/logo-mtprev.png" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        <AppRouterCacheProvider options={{ enableCssLayer: true }}>
          <Provedores>{children}</Provedores>
        </AppRouterCacheProvider>
      </body>
    </html>
  );
}
