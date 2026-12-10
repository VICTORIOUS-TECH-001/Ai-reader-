import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminStudio } from "@/admin/AdminStudio";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Admin Studio", () => {
  it("renders a separate login screen before an admin session exists", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: "Admin authentication required" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<AdminStudio />);
    expect(screen.getByText("Unlock administration")).toBeInTheDocument();
    expect(screen.getByLabelText("Admin token")).toBeInTheDocument();
    expect(screen.getByText(/separate HTML entry/)).toBeInTheDocument();
  });
});
