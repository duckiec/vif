import { describe, expect, it } from "vitest";
import {
  canAssignRole,
  evaluatePermission,
  hasPermission,
  permissionActions,
  permissionCell,
  rbacMatrix,
  roles,
} from "./rbac.js";

describe("RBAC matrix", () => {
  it("covers every action and role from docs/acceptance-tests.md", () => {
    expect(roles).toHaveLength(8);
    expect(permissionActions.length).toBeGreaterThanOrEqual(36);
    for (const action of permissionActions) {
      expect(Object.keys(rbacMatrix[action]).sort()).toEqual([...roles].sort());
    }
  });

  it("keeps owner and manager boundaries explicit", () => {
    expect(permissionCell("owner", "grant_revoke_owner")).toBe("allow");
    expect(permissionCell("manager", "grant_revoke_owner")).toBe("deny");
    expect(permissionCell("manager", "invite_edit_staff")).toBe("allow");
    expect(permissionCell("host", "invite_edit_staff")).toBe("deny");
    expect(permissionCell("manager", "manage_billing")).toBe("deny");
    expect(permissionCell("accountant", "manage_billing")).toBe("read");
    expect(permissionCell("server", "void_item_after_fire")).toBe("approval");
    expect(permissionCell("bartender", "mark_restore_86")).toBe("bar");
    expect(permissionCell("manager", "resolve_sync_conflicts")).toBe("allow");
    expect(permissionCell("host", "resolve_sync_conflicts")).toBe("deny");
    expect(permissionCell("server", "void_item_before_fire")).toBe("own");
    expect(permissionCell("kitchen", "view_host_board")).toBe("deny");
  });

  it("evaluates read, approval, ownership, and bar cells", () => {
    expect(evaluatePermission("server", "view_host_board")).toBe(false);
    expect(evaluatePermission("server", "view_host_board", { readOnly: true })).toBe(true);
    expect(evaluatePermission("accountant", "view_audit_log", { readOnly: true })).toBe(true);
    expect(evaluatePermission("accountant", "view_audit_log")).toBe(false);
    expect(evaluatePermission("server", "void_item_after_fire")).toBe(false);
    expect(evaluatePermission("server", "void_item_after_fire", { approvalGranted: true })).toBe(
      true,
    );
    expect(evaluatePermission("server", "void_item_before_fire")).toBe(false);
    expect(evaluatePermission("server", "void_item_before_fire", { ownsResource: true })).toBe(
      true,
    );
    expect(evaluatePermission("bartender", "mark_restore_86")).toBe(false);
    expect(evaluatePermission("bartender", "mark_restore_86", { barItem: true })).toBe(true);
    expect(evaluatePermission("kitchen", "edit_publish_menu")).toBe(false);
  });

  it("uses any matching membership role and protects owner grants", () => {
    expect(hasPermission(["server", "manager"], "view_audit_log", { readOnly: true })).toBe(true);
    expect(hasPermission(["server", "kitchen"], "invite_edit_staff")).toBe(false);
    expect(canAssignRole(["owner"], "owner")).toBe(true);
    expect(canAssignRole(["owner"], "manager")).toBe(true);
    expect(canAssignRole(["manager"], "owner")).toBe(false);
    expect(canAssignRole(["manager"], "server")).toBe(true);
    expect(canAssignRole(["host"], "host")).toBe(false);
  });
});
