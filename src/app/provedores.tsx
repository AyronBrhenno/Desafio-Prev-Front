"use client";

import { createTheme, ThemeProvider } from "@mui/material/styles";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { AuthProvider } from "@/auth/AuthContext";
import { ErroApi } from "@/lib/api";

const tema = createTheme({
  palette: {
    primary: { main: "#0071bb", dark: "#1d357f" },
    secondary: { main: "#26816b", contrastText: "#fff" },
    error: { main: "#b91c1c" },
    text: { primary: "#1b2340", secondary: "#4a5578" },
    divider: "#d7deee",
  },
  shape: { borderRadius: 8 },
  typography: {
    fontFamily: 'Calibri, Carlito, "Segoe UI", Arial, Helvetica, sans-serif',
    button: { textTransform: "none", fontWeight: 600 },
  },
});

export function Provedores({ children }: { children: ReactNode }) {
  const [cliente] = useState(() => new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        refetchOnWindowFocus: false,
        retry: (n, e) => !(e instanceof ErroApi && e.status < 500) && n < 2,
      },
    },
  }));

  return (
    <ThemeProvider theme={tema}>
      <QueryClientProvider client={cliente}>
        <AuthProvider>{children}</AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
