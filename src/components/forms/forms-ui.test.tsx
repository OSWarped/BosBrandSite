import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// The server action module isn't needed to render the form's initial state.
vi.mock("@/app/actions/forms", () => ({ submitContact: vi.fn(), subscribe: vi.fn() }));

const { ContactForm } = await import("./ContactForm");

describe("<ContactForm>", () => {
  it("is disabled, with an explanation, when no email provider is configured", () => {
    render(<ContactForm connected={false} />);
    expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
    expect(screen.getByText(/isn’t accepting messages yet/)).toBeInTheDocument();
    expect(screen.getByLabelText("Your name")).toBeDisabled();
  });

  it("is usable when connected, with hidden anti-spam fields", () => {
    const { container } = render(<ContactForm connected />);
    expect(screen.getByRole("button", { name: "Send message" })).toBeEnabled();
    expect(container.querySelector('input[name="website"]')).toHaveAttribute("tabindex", "-1");
    expect(container.querySelector('input[name="started_at"]')).toBeInTheDocument();
  });
});
