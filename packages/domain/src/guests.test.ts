import { describe, expect, it } from "vitest";
import {
  canSendMarketing,
  canSendTransactional,
  formatCsv,
  GUEST_EXPORT_CSV_COLUMNS,
  guestExportCsv,
  latestConsentState,
  mergeAllergies,
  mergeNotes,
  mergeTags,
  normalizeEmail,
  normalizeGuestName,
  normalizePhone,
  normalizeSeverity,
} from "./guests.js";

describe("guest CRM domain", () => {
  it("normalizes phone numbers to E.164 and emails to lowercase", () => {
    expect(normalizePhone("(514) 555-0101")).toBe("+15145550101");
    expect(normalizePhone("5145550101")).toBe("+15145550101");
    expect(normalizePhone("1 514 555 0101")).toBe("+15145550101");
    expect(normalizePhone("12")).toBeNull();
    expect(normalizeEmail(" Camille@Example.TEST ")).toBe("camille@example.test");
    expect(normalizeEmail("not-an-email")).toBeNull();
  });

  it("builds accent/case-insensitive name keys matching the SQL normalization", () => {
    expect(normalizeGuestName("  Élise   BOUCHARD ")).toBe("elise bouchard");
    expect(normalizeGuestName("Cœur d'Orme")).toBe("coeur d'orme");
    expect(normalizeGuestName("Étienne")).toBe(normalizeGuestName("etienne"));
  });

  it("computes latest consent state per channel/purpose and blocks marketing immediately on withdrawal", () => {
    const initial = [
      {
        id: "c1",
        channel: "sms",
        purpose: "marketing",
        granted: true,
        source: "web",
        createdAt: "2027-01-01T10:00:00.000Z",
      },
      {
        id: "c2",
        channel: "email",
        purpose: "marketing",
        granted: true,
        source: "web",
        createdAt: "2027-01-01T10:00:00.000Z",
      },
    ];
    expect(canSendMarketing(initial, "sms")).toBe(true);
    expect(canSendMarketing(initial, "email")).toBe(true);
    expect(canSendTransactional(initial, "sms")).toBe(true);

    const withdrawn = [
      ...initial,
      {
        id: "c3",
        channel: "sms",
        purpose: "marketing",
        granted: false,
        source: "host",
        createdAt: "2027-02-01T10:00:00.000Z",
      },
    ];
    expect(canSendMarketing(withdrawn, "sms")).toBe(false);
    expect(canSendMarketing(withdrawn, "email")).toBe(true);
    expect(canSendTransactional(withdrawn, "sms")).toBe(true);

    const state = latestConsentState(withdrawn);
    expect(
      state.find((entry) => entry.channel === "sms" && entry.purpose === "marketing"),
    ).toMatchObject({
      granted: false,
      source: "host",
      basis: "none",
    });
    expect(
      state.find((entry) => entry.channel === "email" && entry.purpose === "marketing"),
    ).toMatchObject({
      granted: true,
      basis: "express",
    });
    const deniedTransactional = [
      ...withdrawn,
      {
        id: "c4",
        channel: "sms",
        purpose: "transactional",
        granted: false,
        source: "host",
        createdAt: "2027-02-02T10:00:00.000Z",
      },
    ];
    expect(canSendTransactional(deniedTransactional, "sms")).toBe(false);
  });

  it("merges tags/allergies/notes without losing primary data or duplicating entries", () => {
    expect(
      mergeTags(
        [{ tag: "VIP" }, { tag: "fenêtre" }],
        [{ tag: "vip" }, { tag: "anniversaire" }, { tag: "  " }],
      ).map((entry) => entry.tag),
    ).toEqual(["VIP", "fenêtre", "anniversaire"]);

    const allergies = mergeAllergies(
      [{ allergen: "crustacés", severity: "moderate", notes: "table séparée" }],
      [
        { allergen: "Crustacés", severity: "severe", notes: "pas de contact" },
        { allergen: "lait", severity: "mild" },
      ],
    );
    expect(allergies).toEqual([
      {
        allergen: "crustacés",
        severity: "severe",
        notes: "table séparée; pas de contact",
      },
      { allergen: "lait", severity: "mild", notes: null },
    ]);
    expect(normalizeSeverity("SEVERE")).toBe("severe");
    expect(normalizeSeverity("unknown")).toBe("moderate");
    expect(mergeNotes("Préfère la fenêtre", "Anniversaire en avril")).toBe(
      "Préfère la fenêtre\nAnniversaire en avril",
    );
    expect(mergeNotes("", "Note")).toBe("Note");
    expect(mergeNotes("Même note", "Même note")).toBe("Même note");
  });

  it("formats RFC 4180 CSV with escaping and exports a structured one-row-per-record guest bundle", () => {
    const csv = formatCsv(
      ["name", "notes"],
      [{ name: "Camille", notes: 'Aime "la fenêtre", sans gluten\net lactose' }],
    );
    expect(csv).toBe('name,notes\nCamille,"Aime ""la fenêtre"", sans gluten\net lactose"');

    const exportCsv = guestExportCsv({
      guest: {
        id: "gst_1",
        name: "Élise Bouchard",
        phone: "+15145550101",
        email: "elise@example.test",
        locale: "fr-CA",
        vip: true,
        visits: 4,
        noShowCount: 1,
        notes: "Fenêtre",
        createdAt: "2027-01-01T12:00:00.000Z",
      },
      allergies: [
        {
          id: "gal_1",
          allergen: "crustacés",
          severity: "severe",
          notes: null,
          createdAt: "2027-01-01T12:00:00.000Z",
        },
      ],
      tags: [{ id: "gtg_1", tag: "vip", createdAt: "2027-01-01T12:00:00.000Z" }],
      consents: [
        {
          id: "gcs_1",
          channel: "sms",
          purpose: "marketing",
          granted: false,
          source: "host",
          createdAt: "2027-02-01T12:00:00.000Z",
        },
      ],
      reservations: [
        {
          id: "res_1",
          status: "confirmed",
          startAt: "2027-03-26T23:00:00.000Z",
          partySize: 2,
          source: "web",
          tableLabel: "D01",
          createdAt: "2027-03-20T12:00:00.000Z",
        },
      ],
      sessions: [
        {
          id: "tses_1",
          tableLabel: "D04",
          openedAt: "2027-03-26T22:00:00.000Z",
          closedAt: "2027-03-26T23:45:00.000Z",
          covers: 4,
          checkTotalCents: 14200,
        },
      ],
    });
    const lines = exportCsv.split("\n");
    expect(lines[0]).toBe(GUEST_EXPORT_CSV_COLUMNS.join(","));
    expect(lines).toHaveLength(7);
    expect(lines.some((line) => line.startsWith("guest,gst_1,Élise Bouchard"))).toBe(true);
    expect(
      lines.some((line) => line.startsWith("allergy,gal_1,") && line.includes("crustacés,severe")),
    ).toBe(true);
    expect(
      lines.some(
        (line) => line.startsWith("consent,gcs_1,") && line.includes("sms,marketing,false,host"),
      ),
    ).toBe(true);
    expect(
      lines.some((line) => line.startsWith("reservation,res_1,") && line.includes("confirmed")),
    ).toBe(true);
    expect(lines.some((line) => line.startsWith("session,tses_1,") && line.includes("14200"))).toBe(
      true,
    );
  });
});
