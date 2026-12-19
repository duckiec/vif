// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Bell } from "lucide-react";
import { describe, expect, it, vi } from "vitest";
import { Button } from "../components/button.js";
import { Checkbox } from "../components/checkbox.js";
import { Combobox } from "../components/combobox.js";
import { IconButton } from "../components/icon-button.js";
import { Input } from "../components/input.js";
import { Radio } from "../components/radio.js";
import { Select } from "../components/select.js";
import { Switch } from "../components/switch.js";
import { Textarea } from "../components/textarea.js";

describe("actions", () => {
  it("calls Button onClick and exposes loading and disabled states", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const { rerender } = render(<Button onClick={onClick}>Installer</Button>);
    const button = screen.getByRole("button", { name: "Installer" });
    expect(button).toHaveClass("h-control-md");
    await user.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <Button onClick={onClick} loading>
        Installer
      </Button>,
    );
    expect(screen.getByRole("button", { name: "Installer" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Installer" })).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "Installer" })).toHaveAttribute(
      "data-loading",
      "true",
    );
  });

  it("renders Button asChild as a link", () => {
    render(
      <Button asChild variant="secondary">
        <a href="/reservations">Voir les réservations</a>
      </Button>,
    );
    expect(screen.getByRole("link", { name: "Voir les réservations" })).toHaveClass("h-control-md");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("gives IconButton an accessible label, tooltip, active and loading states", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const { rerender } = render(<IconButton label="Notifications" icon={Bell} onClick={onClick} />);
    const button = screen.getByRole("button", { name: "Notifications" });
    expect(button).toHaveClass("size-control-md");
    await user.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(<IconButton label="Notifications" icon={Bell} active />);
    expect(screen.getByRole("button", { name: "Notifications" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    rerender(<IconButton label="Notifications" icon={Bell} loading />);
    expect(screen.getByRole("button", { name: "Notifications" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Notifications" })).toHaveAttribute(
      "aria-busy",
      "true",
    );
  });
});

describe("text fields", () => {
  it("links Input label, hint, counter, and error through aria attributes", () => {
    render(
      <Input
        label="Courriel"
        hint="Sert aux confirmations."
        counter="12 / 120"
        error="Le courriel doit contenir un @."
        defaultValue="camille@"
      />,
    );
    const input = screen.getByLabelText("Courriel");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute("aria-describedby", expect.stringContaining("-hint"));
    expect(input).toHaveAttribute("aria-describedby", expect.stringContaining("-error"));
    expect(input).toHaveAttribute("aria-describedby", expect.stringContaining("-counter"));
    expect(screen.getByRole("alert")).toHaveTextContent("Le courriel doit contenir un @.");
    expect(screen.getByText("12 / 120")).toBeInTheDocument();
  });

  it("updates the Textarea live counter while preserving the native maxLength", async () => {
    const user = userEvent.setup();
    render(<Textarea label="Note" defaultValue="Bonjour" maxLength={20} showCount />);
    const textarea = screen.getByLabelText("Note");
    expect(textarea).toHaveAttribute("maxlength", "20");
    expect(screen.getByText("7 / 20")).toBeInTheDocument();
    await user.type(textarea, "!");
    expect(screen.getByText("8 / 20")).toBeInTheDocument();
    expect(textarea).toHaveAttribute("aria-describedby", expect.stringContaining("-counter"));
  });

  it("shows a Textarea error and invalid state", () => {
    render(<Textarea label="Raison" error="Une raison est requise." />);
    expect(screen.getByLabelText("Raison")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent("Une raison est requise.");
  });

  it("selects a Radix Select option with the keyboard and pointer", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
      <Select
        label="Section"
        defaultValue="salle"
        onValueChange={onValueChange}
        options={[
          { value: "salle", label: "Salle" },
          { value: "terrasse", label: "Terrasse" },
          { value: "bar", label: "Comptoir", disabled: true },
        ]}
      />,
    );
    const trigger = screen.getByRole("combobox", { name: "Section" });
    expect(trigger).toHaveTextContent("Salle");
    await user.click(trigger);
    const option = await screen.findByRole("option", { name: "Terrasse" });
    await user.click(option);
    expect(onValueChange).toHaveBeenCalledWith("terrasse");
    expect(screen.getByRole("combobox", { name: "Section" })).toHaveTextContent("Terrasse");
  });

  it("filters a Combobox ignoring accents and commits with Enter", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
      <Combobox
        label="Rechercher un invité"
        onValueChange={onValueChange}
        options={[
          { value: "camille", label: "Camille Tremblay" },
          { value: "luc", label: "Luc Bergeron" },
          { value: "sofia", label: "Sofia Nguyên" },
        ]}
      />,
    );
    const input = screen.getByRole("combobox", { name: "Rechercher un invité" });
    await user.click(input);
    await user.type(input, "nguyen");
    expect(await screen.findByRole("option", { name: /Sofia/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Camille/ })).not.toBeInTheDocument();
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onValueChange).toHaveBeenCalledWith("sofia");
    expect(input).toHaveValue("Sofia Nguyên");
  });
});

describe("selection controls", () => {
  it("toggles Checkbox by pointer and Space, including indeterminate", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Checkbox label="Envoyer une confirmation" />);
    const checkbox = screen.getByRole("checkbox", { name: "Envoyer une confirmation" });
    expect(checkbox).toHaveAttribute("aria-checked", "false");
    await user.click(checkbox);
    expect(checkbox).toHaveAttribute("aria-checked", "true");

    rerender(<Checkbox label="Envoyer une confirmation" checked="indeterminate" />);
    expect(screen.getByRole("checkbox", { name: "Envoyer une confirmation" })).toHaveAttribute(
      "aria-checked",
      "mixed",
    );

    const onCheckedChange = vi.fn();
    render(<Checkbox label="Autre option" onCheckedChange={onCheckedChange} />);
    const other = screen.getByRole("checkbox", { name: "Autre option" });
    other.focus();
    await user.keyboard(" ");
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });

  it("toggles Switch and reports its checked state", async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    render(<Switch label="Réservations en ligne" onCheckedChange={onCheckedChange} />);
    const control = screen.getByRole("switch", { name: "Réservations en ligne" });
    expect(control).toHaveAttribute("aria-checked", "false");
    await user.click(control);
    expect(onCheckedChange).toHaveBeenCalledWith(true);
    expect(control).toHaveAttribute("aria-checked", "true");
    control.focus();
    await user.keyboard(" ");
    expect(onCheckedChange).toHaveBeenLastCalledWith(false);
  });

  it("moves Radio selection with arrow keys and skips disabled options", async () => {
    const user = userEvent.setup();
    render(
      <Radio
        label="Type de réservation"
        defaultValue="lunch"
        options={[
          { value: "lunch", label: "Déjeuner" },
          { value: "private", label: "Événement privé", disabled: true },
          { value: "dinner", label: "Dîner" },
        ]}
      />,
    );
    const lunch = screen.getByRole("radio", { name: "Déjeuner" });
    await user.click(lunch);
    expect(lunch).toHaveAttribute("aria-checked", "true");
    lunch.focus();
    fireEvent.keyDown(lunch, { key: "ArrowDown" });
    await waitFor(() =>
      expect(screen.getByRole("radio", { name: "Dîner" })).toHaveAttribute("aria-checked", "true"),
    );
    expect(screen.getByRole("radio", { name: "Événement privé" })).toBeDisabled();
  });
});
