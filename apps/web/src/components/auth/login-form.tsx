"use client";

import { Button, Card, Input, Select } from "@vif/ui";
import { CircleAlert, KeyRound, MapPin, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { venueCookieString } from "@/lib/session-cookies";

interface VenueOption {
  id: string;
  name: string;
  roles: string[];
  training?: boolean;
}

interface AuthSuccess {
  mfaRequired: boolean;
  challengeToken?: string;
  venues?: VenueOption[];
}

interface ProblemBody {
  detail?: string;
}

type Step = "credentials" | "mfa" | "venue";

const codeCellCount = 6;
const codeCellKeys = ["cell-1", "cell-2", "cell-3", "cell-4", "cell-5", "cell-6"] as const;

function ErrorBanner({ message }: { message: string }) {
  return (
    <div
      role="alert"
      aria-live="assertive"
      className="flex items-start gap-2 rounded-md border border-red bg-red-soft px-3 py-2.5 text-sm font-medium text-red"
    >
      <CircleAlert className="mt-0.5 size-icon-sm shrink-0" strokeWidth={1.75} aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}

/**
 * Staff sign-in flow (DESIGN.md 9.1): username or email + password, TOTP
 * challenge when MFA is enabled, then a venue picker when the actor can open
 * several venues.
 */
export function LoginForm() {
  const tAuth = useTranslations("auth");
  const tRoles = useTranslations("roles");
  const router = useRouter();

  const [step, setStep] = useState<Step>("credentials");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [challengeToken, setChallengeToken] = useState("");
  const [code, setCode] = useState("");
  const [venues, setVenues] = useState<VenueOption[]>([]);
  const [selectedVenue, setSelectedVenue] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const codeInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (step === "mfa") {
      codeInputRef.current?.focus();
    }
  }, [step]);

  function finish(accessibleVenues: VenueOption[]) {
    if (accessibleVenues.length > 1) {
      setVenues(accessibleVenues);
      setSelectedVenue(accessibleVenues[0]?.id ?? "");
      setError(undefined);
      setStep("venue");
      return;
    }
    if (accessibleVenues[0]) {
      // biome-ignore lint/suspicious/noDocumentCookie: venue preference cookie read by the manager layout; no reload needed
      document.cookie = venueCookieString(accessibleVenues[0].id);
    }
    router.replace("/dashboard");
    router.refresh();
  }

  async function handleCredentials(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }
    setError(undefined);
    setPending(true);
    try {
      const trimmed = identifier.trim();
      const credentials = trimmed.includes("@")
        ? { email: trimmed, password }
        : { username: trimmed, password };
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(credentials),
      });
      const data = (await response.json().catch(() => null)) as AuthSuccess | null;
      if (!response.ok || !data) {
        if (response.status === 423) {
          setError(tAuth("accountLocked"));
        } else if (response.status === 401 || response.status === 422) {
          setError(tAuth("invalidCredentials"));
        } else {
          setError(tAuth("genericError"));
        }
        return;
      }
      if (data.mfaRequired && data.challengeToken) {
        setChallengeToken(data.challengeToken);
        setCode("");
        setError(undefined);
        setStep("mfa");
        return;
      }
      finish(data.venues ?? []);
    } catch {
      setError(tAuth("offlineLogin"));
    } finally {
      setPending(false);
    }
  }

  async function handleMfa(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }
    if (code.length !== codeCellCount) {
      setError(tAuth("mfaInvalid"));
      return;
    }
    setError(undefined);
    setPending(true);
    try {
      const response = await fetch("/api/auth/mfa/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ challengeToken, code }),
      });
      const data = (await response.json().catch(() => null)) as (AuthSuccess & ProblemBody) | null;
      if (!response.ok || !data) {
        if (response.status === 401 && (data?.detail ?? "").includes("expired")) {
          setError(tAuth("mfaExpired"));
        } else if (response.status === 401 || response.status === 422) {
          setError(tAuth("mfaInvalid"));
        } else {
          setError(tAuth("genericError"));
        }
        return;
      }
      finish(data.venues ?? []);
    } catch {
      setError(tAuth("offlineLogin"));
    } finally {
      setPending(false);
    }
  }

  function handleVenue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedVenue) {
      return;
    }
    // biome-ignore lint/suspicious/noDocumentCookie: venue preference cookie read by the manager layout; no reload needed
    document.cookie = venueCookieString(selectedVenue);
    router.replace("/dashboard");
    router.refresh();
  }

  function resetToCredentials() {
    setStep("credentials");
    setChallengeToken("");
    setCode("");
    setError(undefined);
  }

  return (
    <Card padding="lg">
      {step === "credentials" ? (
        <form onSubmit={handleCredentials} method="post" className="flex flex-col gap-5" noValidate>
          <header className="flex flex-col gap-1.5">
            <h1 className="text-2xl font-semibold tracking-tight text-ink">
              {tAuth("loginTitle")}
            </h1>
            <p className="text-md text-ink-2">{tAuth("loginBody")}</p>
          </header>

          {error ? <ErrorBanner message={error} /> : null}

          <Input
            label={tAuth("identifierLabel")}
            placeholder={tAuth("identifierPlaceholder")}
            type="text"
            name="identifier"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
            aria-invalid={error ? true : undefined}
          />
          <Input
            label={tAuth("passwordLabel")}
            placeholder={tAuth("passwordPlaceholder")}
            type="password"
            name="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={error ? true : undefined}
          />

          <Button
            type="submit"
            size="lg"
            fullWidth
            loading={pending}
            leadingIcon={
              <KeyRound className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
            }
          >
            {pending ? tAuth("signingIn") : tAuth("signIn")}
          </Button>
        </form>
      ) : null}

      {step === "mfa" ? (
        <form onSubmit={handleMfa} className="flex flex-col gap-5" noValidate>
          <header className="flex flex-col gap-1.5">
            <h1 className="text-2xl font-semibold tracking-tight text-ink">{tAuth("mfaTitle")}</h1>
            <p className="text-md text-ink-2">{tAuth("mfaBody")}</p>
          </header>

          {error ? <ErrorBanner message={error} /> : null}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="mfa-code" className="text-sm font-medium text-ink">
              {tAuth("mfaCodeLabel")}
            </label>
            <div className="relative rounded-md focus-within:[box-shadow:var(--focus)]">
              <div aria-hidden="true" className="grid grid-cols-6 gap-2">
                {codeCellKeys.map((cellKey, index) => (
                  <div
                    key={cellKey}
                    className={[
                      "vif-tabular flex h-12 items-center justify-center rounded-md border bg-surface-sunken font-mono text-xl text-ink",
                      code[index] ? "border-line-strong" : "border-line",
                    ].join(" ")}
                  >
                    {code[index] ?? ""}
                  </div>
                ))}
              </div>
              <input
                ref={codeInputRef}
                id="mfa-code"
                name="code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]*"
                maxLength={codeCellCount}
                value={code}
                onChange={(event) =>
                  setCode(event.target.value.replace(/\D/g, "").slice(0, codeCellCount))
                }
                aria-describedby="mfa-hint"
                aria-invalid={error ? true : undefined}
                className="absolute inset-0 size-full cursor-text rounded-md opacity-0"
              />
            </div>
            <p id="mfa-hint" className="text-sm text-ink-2">
              {tAuth("mfaRefreshHint")}
            </p>
          </div>

          <Button
            type="submit"
            size="lg"
            fullWidth
            loading={pending}
            leadingIcon={
              <ShieldCheck className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />
            }
          >
            {pending ? tAuth("mfaVerifying") : tAuth("mfaVerify")}
          </Button>
          <Button type="button" variant="ghost" size="md" fullWidth onClick={resetToCredentials}>
            {tAuth("mfaBackToLogin")}
          </Button>
        </form>
      ) : null}

      {step === "venue" ? (
        <form onSubmit={handleVenue} className="flex flex-col gap-5">
          <header className="flex flex-col gap-1.5">
            <h1 className="text-2xl font-semibold tracking-tight text-ink">
              {tAuth("venuePickerTitle")}
            </h1>
            <p className="text-md text-ink-2">{tAuth("venuePickerBody")}</p>
          </header>

          <Select
            label={tAuth("venuePickerLabel")}
            value={selectedVenue}
            onValueChange={setSelectedVenue}
            options={venues.map((venue) => ({
              value: venue.id,
              label: venue.name,
              description: venue.roles.map((role) => tRoles(role)).join(" · "),
            }))}
          />

          <Button
            type="submit"
            size="lg"
            fullWidth
            leadingIcon={<MapPin className="size-icon-md" strokeWidth={1.75} aria-hidden="true" />}
          >
            {tAuth("venuePickerContinue")}
          </Button>
        </form>
      ) : null}
    </Card>
  );
}
