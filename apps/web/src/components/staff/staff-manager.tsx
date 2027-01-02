"use client";

import { Badge, Button, Card, Input, Select } from "@vif/ui";
import { CircleAlert, Copy, Lock, UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import type { StaffMember } from "@/lib/api";

const roleOrder = [
  "owner",
  "manager",
  "host",
  "server",
  "bartender",
  "kitchen_manager",
  "kitchen",
  "accountant",
] as const;

const allVenuesValue = "__all__";

interface StaffManagerProps {
  initialStaff: StaffMember[];
  venues: Array<{ id: string; name: string }>;
  actorUserId: string;
  canAssignOwner: boolean;
}

interface CreatedInvite {
  label: string;
  url: string;
}

interface ProblemBody {
  code?: string;
}

function Feedback({ tone, message }: { tone: "error" | "success"; message: string }) {
  if (tone === "error") {
    return (
      <div
        role="alert"
        className="flex items-start gap-2 rounded-md border border-red bg-red-soft px-3 py-2.5 text-sm font-medium text-red"
      >
        <CircleAlert
          className="mt-0.5 size-icon-sm shrink-0"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <span>{message}</span>
      </div>
    );
  }
  return (
    <p role="status" className="text-sm font-medium text-moss">
      {message}
    </p>
  );
}

/**
 * Owner/manager staff administration: invite links and role assignment. UI
 * hides owner-level controls for managers; the API enforces the matrix and
 * audits every denial regardless.
 */
export function StaffManager({
  initialStaff,
  venues,
  actorUserId,
  canAssignOwner,
}: StaffManagerProps) {
  const t = useTranslations("staff");
  const tRoles = useTranslations("roles");

  const [staff, setStaff] = useState<StaffMember[]>(initialStaff);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteUsername, setInviteUsername] = useState("");
  const [inviteRole, setInviteRole] = useState<string>("host");
  const [inviteVenue, setInviteVenue] = useState<string>(allVenuesValue);
  const [invitePending, setInvitePending] = useState(false);
  const [inviteError, setInviteError] = useState<string | undefined>(undefined);
  const [createdInvite, setCreatedInvite] = useState<CreatedInvite | null>(null);
  const [copied, setCopied] = useState(false);

  const [rolePendingId, setRolePendingId] = useState<string | null>(null);
  const [roleMessage, setRoleMessage] = useState<string | undefined>(undefined);
  const [roleError, setRoleError] = useState<string | undefined>(undefined);

  const assignableRoles = roleOrder.filter((role) => canAssignOwner || role !== "owner");
  const roleOptions = assignableRoles.map((role) => ({ value: role, label: tRoles(role) }));

  async function handleInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (invitePending) {
      return;
    }
    setInviteError(undefined);
    setCreatedInvite(null);
    setCopied(false);
    const email = inviteEmail.trim();
    const username = inviteUsername.trim();
    if (!email && !username) {
      setInviteError(t("inviteIdentityRequired"));
      return;
    }
    setInvitePending(true);
    try {
      const payload: Record<string, string> = {
        name: inviteName.trim(),
        role: inviteRole,
      };
      if (email) {
        payload.email = email;
      }
      if (username) {
        payload.username = username;
      }
      if (inviteVenue !== allVenuesValue) {
        payload.venueId = inviteVenue;
      }
      const response = await fetch("/api/staff/invites", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json().catch(() => null)) as
        | ({
            invitePath?: string;
            email?: string | null;
            username?: string | null;
          } & ProblemBody)
        | null;
      if (response.ok && data?.invitePath) {
        const label = data.email ?? (data.username ? `@${data.username}` : inviteName.trim());
        setCreatedInvite({
          label,
          url: `${window.location.origin}${data.invitePath}`,
        });
        setInviteName("");
        setInviteEmail("");
        setInviteUsername("");
        return;
      }
      if (response.status === 403 && data?.code === "forbidden") {
        setInviteError(t("inviteOwnerForbidden"));
      } else {
        setInviteError(t("inviteError"));
      }
    } catch {
      setInviteError(t("inviteError"));
    } finally {
      setInvitePending(false);
    }
  }

  async function copyInviteLink() {
    if (!createdInvite) {
      return;
    }
    try {
      await navigator.clipboard.writeText(createdInvite.url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  async function changeRole(membershipId: string, role: string) {
    if (rolePendingId) {
      return;
    }
    setRolePendingId(membershipId);
    setRoleMessage(undefined);
    setRoleError(undefined);
    try {
      const response = await fetch(
        `/api/staff/memberships/${encodeURIComponent(membershipId)}/role`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ role }),
        },
      );
      const data = (await response.json().catch(() => null)) as (StaffMember & ProblemBody) | null;
      if (response.ok && data) {
        setStaff((current) =>
          current.map((member) => (member.membershipId === membershipId ? data : member)),
        );
        setRoleMessage(t("roleUpdated"));
        return;
      }
      if (response.status === 409) {
        setRoleError(t("lastOwnerError"));
      } else if (response.status === 403 && role === "owner") {
        setRoleError(t("roleForbidden"));
      } else {
        setRoleError(t("roleUpdateError"));
      }
    } catch {
      setRoleError(t("roleUpdateError"));
    } finally {
      setRolePendingId(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <Card
        title={t("inviteTitle")}
        description={t("subtitle")}
        padding="lg"
        className="flex flex-col gap-4"
      >
        <form onSubmit={handleInvite} className="flex flex-col gap-4" noValidate>
          {inviteError ? <Feedback tone="error" message={inviteError} /> : null}
          <div className="grid gap-4 md:grid-cols-2">
            <Input
              label={t("inviteName")}
              placeholder={t("inviteNamePlaceholder")}
              name="inviteName"
              autoComplete="off"
              required
              value={inviteName}
              onChange={(event) => setInviteName(event.target.value)}
            />
            <Input
              label={t("inviteUsername")}
              placeholder={t("inviteUsernamePlaceholder")}
              hint={t("inviteOptional")}
              name="inviteUsername"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={inviteUsername}
              onChange={(event) => setInviteUsername(event.target.value)}
            />
            <Input
              label={t("inviteEmail")}
              placeholder={t("inviteEmailPlaceholder")}
              hint={t("inviteOptional")}
              type="email"
              name="inviteEmail"
              autoComplete="off"
              value={inviteEmail}
              onChange={(event) => setInviteEmail(event.target.value)}
            />
            <Select
              label={t("inviteRole")}
              value={inviteRole}
              onValueChange={setInviteRole}
              options={roleOptions}
            />
            <Select
              label={t("inviteVenue")}
              value={inviteVenue}
              onValueChange={setInviteVenue}
              options={[
                { value: allVenuesValue, label: t("inviteAllVenues") },
                ...venues.map((venue) => ({ value: venue.id, label: venue.name })),
              ]}
            />
          </div>
          <p className="text-sm text-ink-2">{t("inviteIdentityHint")}</p>
          <div className="flex justify-end">
            <Button
              type="submit"
              size="lg"
              loading={invitePending}
              leadingIcon={
                <UserPlus className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
              }
            >
              {invitePending ? t("inviting") : t("inviteSubmit")}
            </Button>
          </div>
        </form>

        {createdInvite ? (
          <div className="flex flex-col gap-3 rounded-md border border-line bg-surface-sunken p-4">
            <Feedback tone="success" message={t("inviteCreated")} />
            <p className="text-sm font-medium text-ink">{createdInvite.label}</p>
            <Input
              label={t("inviteLinkLabel")}
              readOnly
              value={createdInvite.url}
              onFocus={(event) => event.currentTarget.select()}
            />
            <div className="flex justify-end">
              <Button
                type="button"
                variant="secondary"
                size="md"
                leadingIcon={
                  <Copy className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
                }
                onClick={copyInviteLink}
              >
                {copied ? t("copied") : t("copyLink")}
              </Button>
            </div>
          </div>
        ) : null}
      </Card>

      <Card title={t("listTitle")} padding="lg" className="flex flex-col gap-4">
        {roleError ? <Feedback tone="error" message={roleError} /> : null}
        {roleMessage ? <Feedback tone="success" message={roleMessage} /> : null}
        {staff.length === 0 ? (
          <p className="text-sm text-ink-2">{t("noStaff")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {staff.map((member) => {
              const editable = canAssignOwner || member.role !== "owner";
              return (
                <li
                  key={member.membershipId}
                  className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
                      <span className="break-words">{member.name}</span>
                      {member.userId === actorUserId ? (
                        <Badge variant="tag">{t("youBadge")}</Badge>
                      ) : null}
                    </p>
                    {member.username ? (
                      <p className="text-sm break-all text-ink-2">{`@${member.username}`}</p>
                    ) : null}
                    {member.email ? (
                      <p className="text-sm break-all text-ink-2">{member.email}</p>
                    ) : null}
                    <p className="text-xs text-ink-2">{member.venueName ?? t("allVenues")}</p>
                  </div>
                  <div className="w-full sm:w-52">
                    {editable ? (
                      <Select
                        label={t("roleChangeLabel", { name: member.name })}
                        labelClassName="sr-only"
                        value={member.role}
                        disabled={rolePendingId === member.membershipId}
                        selectSize="md"
                        options={roleOptions}
                        onValueChange={(value) => changeRole(member.membershipId, value)}
                      />
                    ) : (
                      <div className="flex items-center gap-2">
                        <Lock
                          className="size-icon-sm shrink-0 text-ink-2"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <div className="flex flex-col">
                          <span className="text-sm font-medium text-ink">
                            {tRoles(member.role)}
                          </span>
                          <span className="text-xs text-ink-2">{t("ownerOnlyHint")}</span>
                        </div>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
