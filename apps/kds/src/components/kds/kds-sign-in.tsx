import type { MessageKey } from "@vif/i18n";
import { Button, Input } from "@vif/ui";
import { Lock } from "lucide-react";
import { type FormEvent, useState } from "react";
import { KdsApiError, signInKds } from "../../features/kds/api";
import type { KdsSession } from "../../features/kds/types";
import { useKdsI18n } from "../../i18n/provider";
import { LocaleSwitcher } from "../locale-switcher";

function loginErrorKey(error: unknown): MessageKey {
  if (!(error instanceof KdsApiError)) {
    return "auth.genericError";
  }
  if (error.code === "mfa_required") {
    return "kds.signInMfa";
  }
  if (error.code === "kds_forbidden") {
    return "kds.signInForbidden";
  }
  if (error.status === 0 || error.code === "network") {
    return "auth.offlineLogin";
  }
  if (error.status === 423 || error.code === "account_locked") {
    return "auth.accountLocked";
  }
  if (error.status === 401 || error.code === "unauthorized") {
    return "auth.invalidCredentials";
  }
  return "auth.genericError";
}

export function KdsSignIn({ onSignedIn }: { onSignedIn: (session: KdsSession) => void }) {
  const { t } = useKdsI18n();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorKey, setErrorKey] = useState<MessageKey | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (submitting) {
      return;
    }
    setSubmitting(true);
    setErrorKey(null);
    try {
      const session = await signInKds(identifier.trim(), password);
      setPassword("");
      onSignedIn(session);
    } catch (error) {
      setErrorKey(loginErrorKey(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-canvas text-ink">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-line bg-surface px-4">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="size-2.5 rounded-full bg-accent" />
          <span className="text-lg font-semibold tracking-tight text-ink">
            {t("common.appName")}
          </span>
          <span aria-hidden="true" className="h-5 w-px bg-line-strong" />
          <span className="text-sm font-medium text-ink-2">{t("kds.title")}</span>
        </div>
        <LocaleSwitcher />
      </header>

      <main className="flex flex-1 items-center justify-center p-4">
        <form
          onSubmit={(event) => {
            void submit(event);
          }}
          className="flex w-full max-w-md flex-col gap-4 rounded-xl border border-line bg-surface p-6 shadow-1"
        >
          <div className="flex items-center gap-3">
            <span className="flex size-11 items-center justify-center rounded-lg bg-pass-raised text-pass-warning">
              <Lock className="size-icon-lg" strokeWidth={1.75} aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-ink">
                {t("auth.loginTitle")}
              </h1>
              <p className="text-sm text-ink-2">{t("auth.loginBody")}</p>
            </div>
          </div>

          {errorKey ? (
            <p
              role="alert"
              className="rounded-md border border-red bg-red-soft px-3 py-2 text-sm font-medium text-ink"
            >
              {t(errorKey)}
            </p>
          ) : null}

          <Input
            label={t("auth.identifierLabel")}
            type="text"
            inputSize="xl"
            value={identifier}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            placeholder={t("auth.identifierPlaceholder")}
            onChange={(event) => setIdentifier(event.target.value)}
          />
          <Input
            label={t("auth.passwordLabel")}
            type="password"
            inputSize="xl"
            value={password}
            autoComplete="current-password"
            placeholder={t("auth.passwordPlaceholder")}
            onChange={(event) => setPassword(event.target.value)}
          />
          <Button
            type="submit"
            variant="primary"
            size="xl"
            fullWidth
            loading={submitting}
            disabled={submitting || identifier.trim().length === 0 || password.length === 0}
          >
            {submitting ? t("auth.signingIn") : t("auth.signIn")}
          </Button>
        </form>
      </main>
    </div>
  );
}
