import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { pending, verified } from "@/content/helpers";
import { Media, PlaceholderMedia } from "./Media";
import { Pending } from "./Pending";

describe("<Pending>", () => {
  it("renders the verified value", () => {
    render(<Pending value={verified("$9")} fallback="Pricing coming soon">{(v) => <span>{v}</span>}</Pending>);
    expect(screen.getByText("$9")).toBeInTheDocument();
  });

  it("renders the fallback, never the draft, outside development", () => {
    render(
      <Pending value={pending("Not final", "$9")} fallback="Pricing coming soon">
        {(v) => <span>{v}</span>}
      </Pending>,
    );
    expect(screen.getByText("Pricing coming soon")).toBeInTheDocument();
    expect(screen.queryByText("$9")).not.toBeInTheDocument();
    expect(screen.queryByText(/Not final/)).not.toBeInTheDocument();
  });
});

describe("<PlaceholderMedia>", () => {
  it("is clearly identified as a placeholder to everyone", () => {
    render(<PlaceholderMedia label="Almonds" aspect="square" />);
    expect(screen.getByRole("img", { name: /Placeholder image: Almonds/ })).toBeInTheDocument();
    expect(screen.getByText(/Photography coming soon/)).toBeInTheDocument();
  });

  it("is used by <Media> for placeholder assets", () => {
    render(<Media asset={{ kind: "placeholder", label: "Bo", needed: "Photo of Bo", aspect: "portrait" }} sizes="100vw" />);
    expect(screen.getByRole("img", { name: /Placeholder image: Bo/ })).toBeInTheDocument();
  });
});
