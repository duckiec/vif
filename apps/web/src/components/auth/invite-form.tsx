"use client";

import { Badge, Button, Card, Input, Select } from "@vif/ui";
import { CircleAlert, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";

export interface InvitePreview {
  email: string | null;
  username: string | null;
  name: string;
  role: string;
  venueName: string | null;
  tenantName: string;
  expiresAt: string;
}

interface ProblemBody {
  code?: string;
  errors?: Array<{ field?: string }>;
}

/**
 * Invite acceptance: name, password, locale, and any optional login handle not
 * already reserved by the invite; creates the account and signs in.
 */
export function InviteForm({ token, preview }: { token: string; preview: InvitePreview }) {
  const tAuth = useTranslations("auth");
  const tRoles = useTranslations("roles");
  const router = useRouter();
  const activeLocale = useLocale();

  const [name, setName] = useState(preview.name);
  const [email, setEmail] = useState(preview.email ?? "");
  const [username, setUsername] = useState(preview.username ?? "");
  const [password, setPassword] = useState("");
  const [locale, setLocale] = useState<"fr-CA" | "en-CA">(
    activeLocale === "en-CA" ? "en-CA" : "fr-CA",
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }
    if (name.trim().length === 0) {
      setError(tAuth("inviteError"));
      return;
    }
    if (password.length < 10) {
      setError(tAuth("invitePasswordError"));
      return;
    }
    setError(undefined);
    setPending(true);
    try {
      const payload: Record<string, string> = {
        token,
        name: name.trim(),
        password,
        locale,
      };
      if (email.trim()) {
        payload.email = email.trim();
      }
      if (username.trim()) {
        payload.username = username.trim();
      }
      const response = await fetch("/api/auth/invites/accept", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (response.ok) {
        router.replace("/dashboard");
        router.refresh();
        return;
      }
      const problem = (await response.json().catch(() => null)) as ProblemBody | null;
      if (problem?.code === "invite_used") {
        setError(tAuth("inviteUsedBody"));
      } else if (problem?.code === "invite_expired") {
        setError(tAuth("inviteExpiredBody"));
      } else if (
        response.status === 422 &&
        problem?.errors?.some((issue) => issue.field === "password")
      ) {
        setError(tAuth("invitePasswordError"));
      } else {
        setError(tAuth("inviteError"));
      }
    } catch {
      setError(tAuth("offlineLogin"));
    } finally {
      setPending(false);
    }
  }

  return (
    <Card padding="lg">
      <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
        <header className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">{tAuth("inviteTitle")}</h1>
          <p className="text-md text-ink-2">
            {tAuth("inviteBody", { venue: preview.venueName ?? preview.tenantName })}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {preview.email ? <Badge variant="tag">{preview.email}</Badge> : null}
            {preview.username ? <Badge variant="tag">{`@${preview.username}`}</Badge> : null}
            <Badge variant="tag">{tRoles(preview.role)}</Badge>
          </div>
        </header>

        {error ? (
          <div
            role="alert"
            aria-live="assertive"
            className="flex items-start gap-2 rounded-md border border-red bg-red-soft px-3 py-2.5 text-sm font-medium text-red"
          >
            <CircleAlert
              className="mt-0.5 size-icon-sm shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>{error}</span>
          </div>
        ) : null}

        <Input
          label={tAuth("inviteNameLabel")}
          placeholder={tAuth("inviteNamePlaceholder")}
          name="name"
          autoComplete="name"
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        {preview.email ? null : (
          <Input
            label={tAuth("emailLabel")}
            placeholder={tAuth("emailPlaceholder")}
            type="email"
            name="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        )}
        {preview.username ? null : (
          <Input
            label={tAuth("inviteUsernameLabel")}
            placeholder={tAuth("inviteUsernamePlaceholder")}
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
        )}
        <Input
          label={tAuth("passwordLabel")}
          placeholder={tAuth("passwordPlaceholder")}
          hint={tAuth("invitePasswordHint")}
          type="password"
          name="password"
          autoComplete="new-password"
          required
          minLength={10}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          aria-invalid={error === tAuth("invitePasswordError") ? true : undefined}
        />
        <Select
          label={tAuth("inviteLocaleLabel")}
          value={locale}
          onValueChange={(value) => setLocale(value === "en-CA" ? "en-CA" : "fr-CA")}
          options={[
            { value: "fr-CA", label: tAuth("inviteLocaleFr") },
            { value: "en-CA", label: tAuth("inviteLocaleEn") },
          ]}
        />
        <Button
          type="submit"
          size="lg"
          fullWidth
          loading={pending}
          leadingIcon={<UserPlus className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />}
        >
          {pending ? tAuth("inviteSubmitting") : tAuth("inviteSubmit")}
        </Button>
      </form>
    </Card>
  );
}
