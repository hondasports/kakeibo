import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import type { ReactNode } from "react";
import { designTokens } from "../../../src/designTokens";
import App from "./App";
import "./app.css";

const root = createRoot(document.getElementById("root")!);
const convexUrl = import.meta.env.VITE_CONVEX_URL as string | undefined;
const labEnabled = import.meta.env.VITE_RECEIPT_ASSISTANT_LAB_ENABLED === "true";
const convexClient =
  labEnabled && convexUrl && isLoopbackUrl(convexUrl) ? new ConvexReactClient(convexUrl) : null;

for (const [name, value] of Object.entries({
  "--lab-brand": designTokens.color.primary.main,
  "--lab-green": designTokens.color.secondary.main,
  "--lab-ink": designTokens.color.text.primary,
  "--lab-muted": designTokens.color.text.secondary,
  "--lab-paper": designTokens.color.surface.panel,
  "--lab-canvas": designTokens.color.surface.canvas,
  "--lab-wash": designTokens.color.surface.sunken,
  "--lab-border": designTokens.color.border.subtle,
})) {
  document.documentElement.style.setProperty(name, value);
}

function Gate({ children }: { children: ReactNode }) {
  if (!convexClient) {
    return (
      <main className="lab-page">
        <section className="panel fixture-screen">
          <h1>ローカルLabを起動してな</h1>
          <p>この画面は専用のローカルConvex接続と明示的なLab設定が必要やで。</p>
        </section>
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
    <Gate>
      <App />
    </Gate>
  </StrictMode>,
);
