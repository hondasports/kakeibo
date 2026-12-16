import { MemoryRouter } from "react-router-dom";
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../../test/render";
import privacyPolicyDocumentText from "./privacyPolicyDocumentText.fixture.txt?raw";
import termsDocumentText from "./termsDocumentText.fixture.txt?raw";
import { PrivacyPolicyPage } from "./PrivacyPolicyPage";
import { TermsPage } from "./TermsPage";

function normalizeTextContent(text: string | null | undefined) {
  return (text ?? "").replace(/\s+/g, " ").trim();
}

function extractLegalDocumentText(container: HTMLElement) {
  const title = screen.getByRole("heading", { level: 1 });
  const date = screen.getByText(/制定日:/);
  const article = container.querySelector("article");
  return [title, date, article]
    .map((element) => normalizeTextContent(element?.textContent))
    .join("\n");
}

describe("legal document text invariant", () => {
  it("プライバシーポリシーの本文テキストを変更しない", () => {
    const { container } = renderWithProviders(
      <MemoryRouter>
        <PrivacyPolicyPage />
      </MemoryRouter>,
    );

    expect(extractLegalDocumentText(container)).toBe(privacyPolicyDocumentText.trim());
  });

  it("利用規約の本文テキストを変更しない", () => {
    const { container } = renderWithProviders(
      <MemoryRouter>
        <TermsPage />
      </MemoryRouter>,
    );

    expect(extractLegalDocumentText(container)).toBe(termsDocumentText.trim());
  });
});
