import { describe, expect, it } from "vitest";
import {
  CERTIFIED_POS_FALLBACK,
  ESCALATION_SEVERITIES,
  evaluateRunbookDocument,
  findPilotRunbook,
  isPilotRunbookId,
  PILOT_ONCALL_CONTACTS,
  PILOT_REQUIRED_SCENARIO_IDS,
  PILOT_RUNBOOK_IDS,
  PILOT_RUNBOOKS,
  PILOT_SUPPORT_HOURS,
  RUNBOOK_REQUIRED_SECTIONS,
} from "./runbooks.js";

describe("pilot runbook contracts", () => {
  it("covers every required scenario with unique runbook ids, codes, and files", () => {
    expect(PILOT_REQUIRED_SCENARIO_IDS).toHaveLength(16);
    for (const scenario of PILOT_REQUIRED_SCENARIO_IDS) {
      expect(isPilotRunbookId(scenario), scenario).toBe(true);
    }
    expect(PILOT_RUNBOOKS).toHaveLength(17);
    expect(new Set(PILOT_RUNBOOK_IDS).size).toBe(17);
    expect(new Set(PILOT_RUNBOOKS.map((runbook) => runbook.code)).size).toBe(17);
    expect(new Set(PILOT_RUNBOOKS.map((runbook) => runbook.file)).size).toBe(17);
    expect(PILOT_RUNBOOKS.find((runbook) => runbook.id === "certified-pos-fallback")).toMatchObject(
      {
        code: "RB-17",
        file: "certified-pos-fallback.md",
      },
    );
    expect(findPilotRunbook("wan-outage")).toMatchObject({
      code: "RB-03",
      owner: "Manager on duty + Vif pilot lead",
    });
    expect(isPilotRunbookId("not-a-runbook")).toBe(false);
    expect(() => findPilotRunbook("not-a-runbook" as never)).toThrow(/Unknown runbook id/);
  });

  it("validates required runbook sections and numbered steps", () => {
    expect(RUNBOOK_REQUIRED_SECTIONS).toEqual([
      "Trigger",
      "Symptoms",
      "Steps",
      "Owner",
      "Escalation",
      "Rollback",
    ]);
    const valid = evaluateRunbookDocument(`
# RB-XX - Test
## Trigger
Cloud API is down.
## Symptoms
Sync pill offline.
## Steps
1. Confirm outage.
2. Notify pilot lead.
3. Use certified POS fallback.
## Owner
Manager on duty.
## Escalation
P1 pilot lead; P0 engineering on-call.
## Rollback
Reconcile before returning to Vif.
`);
    expect(valid).toEqual({
      ok: true,
      missingSections: [],
      emptySections: [],
      stepCount: 3,
    });

    const missing = evaluateRunbookDocument(`
# RB-XX - Test
## Trigger
Something broke.
## Steps
1. Only one step.
## Owner
Manager.
`);
    expect(missing.ok).toBe(false);
    expect(missing.missingSections).toEqual(["Symptoms", "Escalation", "Rollback"]);
    expect(missing.stepCount).toBe(1);

    const empty = evaluateRunbookDocument(`
## Trigger
## Symptoms
x
## Steps
1. a
2. b
3. c
## Owner
Owner text
## Escalation
Escalation text
## Rollback
x
`);
    expect(empty.ok).toBe(false);
    expect(empty.emptySections).toEqual(["Trigger"]);
  });

  it("defines on-call contacts, hours, severities, and certified POS fallback", () => {
    expect(PILOT_ONCALL_CONTACTS.length).toBeGreaterThanOrEqual(6);
    const pilotLead = PILOT_ONCALL_CONTACTS.find((contact) => contact.id === "pilot-lead");
    expect(pilotLead).toMatchObject({
      email: "pilot-lead@vif.example",
      phone: "514-555-0101",
    });
    expect(
      PILOT_ONCALL_CONTACTS.find((contact) => contact.id === "engineering-oncall"),
    ).toMatchObject({
      email: "oncall@vif.example",
      phone: "514-555-0102",
    });
    expect(
      PILOT_ONCALL_CONTACTS.find((contact) => contact.id === "engineering-backup"),
    ).toMatchObject({
      email: "oncall-backup@vif.example",
      phone: "514-555-0103",
    });
    expect(PILOT_ONCALL_CONTACTS.find((contact) => contact.id === "privacy-officer")?.email).toBe(
      "confidentialite@maison-orme.example",
    );
    for (const contact of PILOT_ONCALL_CONTACTS) {
      expect(contact.email, contact.id).toContain("@");
      expect(contact.hours.length, contact.id).toBeGreaterThan(5);
      expect(contact.role.length, contact.id).toBeGreaterThan(3);
    }
    expect(PILOT_SUPPORT_HOURS.timeZone).toBe("America/Toronto");
    expect(PILOT_SUPPORT_HOURS.onSite).toContain("first 3");
    expect(PILOT_SUPPORT_HOURS.chat).toContain("16:00-00:00");
    expect(PILOT_SUPPORT_HOURS.email).toContain("next business day");
    expect(ESCALATION_SEVERITIES.map((severity) => severity.id)).toEqual(["P0", "P1", "P2"]);
    expect(ESCALATION_SEVERITIES[0]?.response).toContain("5 min");
    expect(CERTIFIED_POS_FALLBACK.primary).toContain("Lightspeed Restaurant K-Series");
    expect(CERTIFIED_POS_FALLBACK.secondary).toContain("Auphan");
    expect(CERTIFIED_POS_FALLBACK.rule).toContain("legal Quebec bill");
    expect(CERTIFIED_POS_FALLBACK.reconciliation).toContain("$0.01");
  });
});
