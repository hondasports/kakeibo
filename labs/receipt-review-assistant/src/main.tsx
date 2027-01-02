import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { CssBaseline, ThemeProvider } from "@mui/material";
import type { ReactNode } from "react";
import { theme } from "../../../src/theme";
import App from "./App";

const root = createRoot(document.getElementById("root")!);
const convexUrl = import.meta.env.VITE_CONVEX_URL as string | undefined;
const labEnabled = import.meta.env.VITE_RECEIPT_ASSISTANT_LAB_ENABLED === "true";
const convexClient =
  labEnabled && convexUrl && isLoopbackUrl(convexUrl) ? new ConvexReactClient(convexUrl) : null;

function Gate({ children }: { children: ReactNode }) {
  if (!convexClient) {
    return (
      <main style={{ padding: 24, maxWidth: 560, margin: "40px auto" }}>
        <h1>ローカルLabを起動してください</h1>
        <p>この画面は専用のローカルConvex接続と明示的なLab設定が必要です。</p>
      </main>
    );
  }
  return <ConvexProvider client={convexClient}>{children}</ConvexProvider>;
}

function isLoopbackUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  } catch {
    return false;
  }
}

root.render(
  <StrictMode>
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Gate>
        <App />
      </Gate>
    </ThemeProvider>
  </StrictMode>,
);
