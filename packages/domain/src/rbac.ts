/**
 * Vif RBAC matrix - a direct, typed encoding of docs/acceptance-tests.md §1.
 *
 * Roles are tenant/venue memberships; actions are server-side permissions.
 * The API evaluates every mutation through this matrix, never through a UI
 * hint, and role changes take effect on the next request because roles are
 * reloaded from Postgres by the auth guard.
 */
export const roles = [
  "owner",
  "manager",
  "host",
  "server",
  "bartender",
  "kitchen_manager",
  "kitchen",
  "accountant",
] as const;

export type Role = (typeof roles)[number];

export const permissionActions = [
  "view_host_board",
  "seat_transfer_merge_tables",
  "edit_publish_floor_plan",
  "create_edit_reservation",
  "cancel_reservation",
  "mark_no_show",
  "manage_waitlist",
  "view_guest_profile",
  "edit_guest_notes_tags",
  "edit_allergies_vip_merge_guests",
  "export_anonymize_guest_data",
  "view_menu",
  "edit_publish_menu",
  "mark_restore_86",
  "take_order_send_to_kitchen",
  "void_item_before_fire",
  "void_item_after_fire",
  "view_kds",
  "bump_recall_kds",
  "apply_discount",
  "apply_comp",
  "split_check",
  "take_payment",
  "refund_void_payment",
  "close_check",
  "reopen_closed_check",
  "close_service_day",
  "reopen_service_day",
  "view_reports",
  "export_reports",
  "view_audit_log",
  "invite_edit_staff",
  "grant_revoke_owner",
  "edit_venue_settings",
  "edit_tax_tip_service_charge",
  "manage_integrations",
  "manage_billing",
  "reset_training_venue",
  "resolve_sync_conflicts",
  "view_observability",
  "manage_observability",
] as const;

export type PermissionAction = (typeof permissionActions)[number];

/**
 * Cell values:
 * - `allow` / `deny`: unconditional.
 * - `read`: allowed for reads only.
 * - `approval`: requires a single-use manager approval token.
 * - `own`: allowed only for the actor's own order/check.
 * - `bar`: allowed only for bar-category items.
 */
export type PermissionCell = "allow" | "deny" | "read" | "approval" | "own" | "bar";

export const rbacMatrix: Readonly<
  Record<PermissionAction, Readonly<Record<Role, PermissionCell>>>
> = {
  view_host_board: {
    owner: "allow",
    manager: "allow",
    host: "allow",
    server: "read",
    bartender: "read",
    kitchen_manager: "read",
    kitchen: "deny",
    accountant: "deny",
  },
  seat_transfer_merge_tables: {
    owner: "allow",
    manager: "allow",
    host: "allow",
    server: "deny",
    bartender: "deny",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
  edit_publish_floor_plan: {
    owner: "allow",
    manager: "allow",
    host: "deny",
    server: "deny",
    bartender: "deny",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
  create_edit_reservation: {
    owner: "allow",
    manager: "allow",
    host: "allow",
    server: "deny",
    bartender: "deny",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
  cancel_reservation: {
    owner: "allow",
    manager: "allow",
    host: "allow",
    server: "deny",
    bartender: "deny",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
  mark_no_show: {
    owner: "allow",
    manager: "allow",
    host: "allow",
    server: "deny",
    bartender: "deny",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
  manage_waitlist: {
    owner: "allow",
    manager: "allow",
    host: "allow",
    server: "deny",
    bartender: "deny",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
  view_guest_profile: {
    owner: "allow",
    manager: "allow",
    host: "allow",
    server: "allow",
    bartender: "allow",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
  edit_guest_notes_tags: {
    owner: "allow",
    manager: "allow",
    host: "allow",
    server: "allow",
    bartender: "allow",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
  edit_allergies_vip_merge_guests: {
    owner: "allow",
    manager: "allow",
    host: "allow",
    server: "deny",
    bartender: "deny",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
  export_anonymize_guest_data: {
    owner: "allow",
    manager: "allow",
    host: "deny",
    server: "deny",
    bartender: "deny",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
  view_menu: {
    owner: "allow",
    manager: "allow",
    host: "allow",
    server: "allow",
    bartender: "allow",
    kitchen_manager: "allow",
    kitchen: "allow",
    accountant: "read",
  },
  edit_publish_menu: {
    owner: "allow",
    manager: "allow",
    host: "deny",
    server: "deny",
    bartender: "deny",
    kitchen_manager: "allow",
    kitchen: "deny",
    accountant: "deny",
  },
  mark_restore_86: {
    owner: "allow",
    manager: "allow",
    host: "deny",
    server: "deny",
    bartender: "bar",
    kitchen_manager: "allow",
    kitchen: "allow",
    accountant: "deny",
  },
  take_order_send_to_kitchen: {
    owner: "allow",
    manager: "allow",
    host: "deny",
    server: "allow",
    bartender: "allow",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
  void_item_before_fire: {
    owner: "allow",
    manager: "allow",
    host: "deny",
    server: "own",
    bartender: "own",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
  void_item_after_fire: {
    owner: "allow",
    manager: "allow",
    host: "deny",
    server: "approval",
    bartender: "approval",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
  view_kds: {
    owner: "allow",
    manager: "allow",
    host: "deny",
    server: "deny",
    bartender: "deny",
    kitchen_manager: "allow",
    kitchen: "allow",
    accountant: "deny",
  },
  bump_recall_kds: {
    owner: "allow",
    manager: "allow",
    host: "deny",
    server: "deny",
    bartender: "deny",
    kitchen_manager: "allow",
    kitchen: "allow",
    accountant: "deny",
  },
  apply_discount: {
    owner: "allow",
    manager: "allow",
    host: "deny",
    server: "approval",
    bartender: "approval",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
  apply_comp: {
    owner: "allow",
    manager: "allow",
    host: "deny",
    server: "approval",
    bartender: "approval",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
  split_check: {
    owner: "allow",
    manager: "allow",
    host: "deny",
    server: "allow",
    bartender: "allow",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
  take_payment: {
    owner: "allow",
    manager: "allow",
    host: "deny",
    server: "allow",
    bartender: "allow",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
  refund_void_payment: {
    owner: "allow",
    manager: "allow",
    host: "deny",
    server: "deny",
    bartender: "deny",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
  close_check: {
    owner: "allow",
    manager: "allow",
    host: "deny",
    server: "allow",
    bartender: "allow",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
  reopen_closed_check: {
    owner: "allow",
    manager: "allow",
    host: "deny",
    server: "deny",
    bartender: "deny",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
  close_service_day: {
    owner: "allow",
    manager: "allow",
    host: "deny",
    server: "deny",
    bartender: "deny",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "read",
  },
  reopen_service_day: {
    owner: "allow",
    manager: "deny",
    host: "deny",
    server: "deny",
    bartender: "deny",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
  view_reports: {
    owner: "allow",
    manager: "allow",
    host: "read",
    server: "deny",
    bartender: "deny",
    kitchen_manager: "read",
    kitchen: "deny",
    accountant: "read",
  },
  export_reports: {
    owner: "allow",
    manager: "allow",
    host: "deny",
    server: "deny",
    bartender: "deny",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "allow",
  },
  view_audit_log: {
    owner: "allow",
    manager: "allow",
    host: "deny",
    server: "deny",
    bartender: "deny",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "read",
  },
  invite_edit_staff: {
    owner: "allow",
    manager: "allow",
    host: "deny",
    server: "deny",
    bartender: "deny",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
  grant_revoke_owner: {
    owner: "allow",
    manager: "deny",
    host: "deny",
    server: "deny",
    bartender: "deny",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
  edit_venue_settings: {
    owner: "allow",
    manager: "allow",
    host: "deny",
    server: "deny",
    bartender: "deny",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
  edit_tax_tip_service_charge: {
    owner: "allow",
    manager: "allow",
    host: "deny",
    server: "deny",
    bartender: "deny",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
  manage_integrations: {
    owner: "allow",
    manager: "allow",
    host: "deny",
    server: "deny",
    bartender: "deny",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
  manage_billing: {
    owner: "allow",
    manager: "deny",
    host: "deny",
    server: "deny",
    bartender: "deny",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "read",
  },
  reset_training_venue: {
    owner: "allow",
    manager: "allow",
    host: "allow",
    server: "deny",
    bartender: "deny",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
  resolve_sync_conflicts: {
    owner: "allow",
    manager: "allow",
    host: "deny",
    server: "deny",
    bartender: "deny",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
  view_observability: {
    owner: "allow",
    manager: "allow",
    host: "deny",
    server: "deny",
    bartender: "deny",
    kitchen_manager: "read",
    kitchen: "deny",
    accountant: "read",
  },
  manage_observability: {
    owner: "allow",
    manager: "allow",
    host: "deny",
    server: "deny",
    bartender: "deny",
    kitchen_manager: "deny",
    kitchen: "deny",
    accountant: "deny",
  },
};

export interface PermissionContext {
  /** True for read-only requests (GET/HEAD). */
  readOnly?: boolean;
  /** A valid, unexpired, single-use manager approval token was supplied. */
  approvalGranted?: boolean;
  /** The target order/check belongs to the acting server/bartender. */
  ownsResource?: boolean;
  /** The target menu item is in the bar category. */
  barItem?: boolean;
}

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (roles as ReadonlyArray<string>).includes(value);
}

export function isPermissionAction(value: unknown): value is PermissionAction {
  return typeof value === "string" && (permissionActions as ReadonlyArray<string>).includes(value);
}

export function permissionCell(role: Role, action: PermissionAction): PermissionCell {
  return rbacMatrix[action][role];
}

export function evaluatePermission(
  role: Role,
  action: PermissionAction,
  context: PermissionContext = {},
): boolean {
  const cell = permissionCell(role, action);
  switch (cell) {
    case "allow":
      return true;
    case "deny":
      return false;
    case "read":
      return context.readOnly === true;
    case "approval":
      return context.approvalGranted === true;
    case "own":
      return context.ownsResource === true;
    case "bar":
      return context.barItem === true;
  }
}

export function hasPermission(
  actorRoles: ReadonlyArray<Role>,
  action: PermissionAction,
  context: PermissionContext = {},
): boolean {
  return actorRoles.some((role) => evaluatePermission(role, action, context));
}

/**
 * Owner can grant/revoke any role; a manager can manage non-owner staff only.
 * Used for both invites and role changes so a manager can never mint an owner.
 */
export function canAssignRole(actorRoles: ReadonlyArray<Role>, targetRole: Role): boolean {
  if (actorRoles.includes("owner")) {
    return true;
  }
  if (actorRoles.includes("manager")) {
    return targetRole !== "owner";
  }
  return false;
}
