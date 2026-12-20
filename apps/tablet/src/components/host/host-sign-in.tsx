import { Ionicons } from "@expo/vector-icons";
import type { MessageKey } from "@vif/i18n";
import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { HostApiError } from "../../features/host/api";
import { useAuth } from "../../providers/auth-provider";
import { useI18n } from "../../providers/i18n-provider";
import { usePreferences } from "../../providers/preferences-provider";
import { radii, spacing, touch, typeStyle } from "../../theme/theme";
import { LocaleSwitcher, ThemeButton } from "../controls";
import { FieldLabel, HostButton, InlineNotice } from "./primitives";

function mapSignInError(error: unknown): MessageKey {
  if (!(error instanceof HostApiError)) {
    return "auth.genericError";
  }
  if (error.code === "network" || error.status === 0) {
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

function mapMfaError(error: unknown): MessageKey {
  if (!(error instanceof HostApiError)) {
    return "auth.genericError";
  }
  if (error.code === "network" || error.status === 0) {
    return "auth.offlineLogin";
  }
  return "auth.mfaInvalid";
}

/**
 * Tablet host sign-in (same API credentials as web, stored as a device token).
 * French-first, 44 px fields, 56 px primary action, MFA challenge supported.
 */
export function HostSignIn() {
  const { t } = useI18n();
  const { colors } = usePreferences();
  const auth = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorKey, setErrorKey] = useState<MessageKey | null>(null);

  const mfa = auth.challengeToken !== null;

  const submitCredentials = async (): Promise<void> => {
    if (submitting) {
      return;
    }
    setSubmitting(true);
    setErrorKey(null);
    try {
      await auth.signIn(email.trim(), password);
      setPassword("");
    } catch (error) {
      setErrorKey(mapSignInError(error));
    } finally {
      setSubmitting(false);
    }
  };

  const submitMfa = async (): Promise<void> => {
    if (submitting || code.length !== 6) {
      return;
    }
    setSubmitting(true);
    setErrorKey(null);
    try {
      await auth.verifyMfa(code);
      setCode("");
    } catch (error) {
      setErrorKey(mapMfaError(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.canvas }]}>
      <View style={styles.topControls}>
        <LocaleSwitcher />
        <ThemeButton />
      </View>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}>
        <View style={styles.brandRow}>
          <View style={[styles.mark, { backgroundColor: colors.accent }]}>
            <View style={[styles.markDot, { backgroundColor: colors.surface }]} />
          </View>
          <Text style={[typeStyle("xl", { weight: "600" }), { color: colors.ink }]}>
            {t("common.appName")}
          </Text>
        </View>

        <View style={styles.headingBlock}>
          <Text
            accessibilityRole="header"
            style={[typeStyle("2xl", { weight: "600" }), { color: colors.ink }]}
          >
            {mfa ? t("auth.mfaTitle") : t("auth.loginTitle")}
          </Text>
          <Text style={[typeStyle("base"), { color: colors.ink2 }]}>
            {mfa ? t("auth.mfaBody") : t("auth.loginBody")}
          </Text>
        </View>

        {errorKey ? <InlineNotice message={t(errorKey)} tone="error" /> : null}

        {mfa ? (
          <>
            <View style={styles.fieldGroup}>
              <FieldLabel>{t("auth.mfaCodeLabel")}</FieldLabel>
              <TextInput
                accessibilityLabel={t("auth.mfaCodeLabel")}
                value={code}
                onChangeText={(value) => setCode(value.replace(/\D/g, "").slice(0, 6))}
                keyboardType="number-pad"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder={t("auth.mfaCodeLabel")}
                placeholderTextColor={colors.ink2}
                style={[
                  styles.input,
                  typeStyle("xl", { weight: "600", tabular: true }),
                  styles.codeInput,
                  {
                    color: colors.ink,
                    backgroundColor: colors.surfaceSunken,
                    borderColor: colors.lineStrong,
                  },
                ]}
              />
              <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>
                {t("auth.mfaRefreshHint")}
              </Text>
            </View>
            <HostButton
              label={submitting ? t("auth.mfaVerifying") : t("auth.mfaVerify")}
              variant="primary"
              size="lg"
              fullWidth
              disabled={submitting || code.length !== 6}
              onPress={() => {
                void submitMfa();
              }}
            />
            <HostButton
              label={t("auth.mfaBackToLogin")}
              variant="ghost"
              fullWidth
              disabled={submitting}
              icon="arrow-back-outline"
              onPress={() => {
                setErrorKey(null);
                setCode("");
                auth.cancelMfa();
              }}
            />
          </>
        ) : (
          <>
            <View style={styles.fieldGroup}>
              <FieldLabel>{t("auth.emailLabel")}</FieldLabel>
              <TextInput
                accessibilityLabel={t("auth.emailLabel")}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                autoComplete="username"
                placeholder={t("auth.emailPlaceholder")}
                placeholderTextColor={colors.ink2}
                style={[
                  styles.input,
                  typeStyle("md"),
                  {
                    color: colors.ink,
                    backgroundColor: colors.surfaceSunken,
                    borderColor: colors.lineStrong,
                  },
                ]}
              />
            </View>
            <View style={styles.fieldGroup}>
              <FieldLabel>{t("auth.passwordLabel")}</FieldLabel>
              <TextInput
                accessibilityLabel={t("auth.passwordLabel")}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoCapitalize="none"
                autoComplete="current-password"
                placeholder={t("auth.passwordPlaceholder")}
                placeholderTextColor={colors.ink2}
                onSubmitEditing={() => {
                  void submitCredentials();
                }}
                style={[
                  styles.input,
                  typeStyle("md"),
                  {
                    color: colors.ink,
                    backgroundColor: colors.surfaceSunken,
                    borderColor: colors.lineStrong,
                  },
                ]}
              />
            </View>
            <HostButton
              label={submitting ? t("auth.signingIn") : t("auth.signIn")}
              icon="log-in-outline"
              variant="primary"
              size="lg"
              fullWidth
              disabled={submitting || email.trim().length === 0 || password.length === 0}
              onPress={() => {
                void submitCredentials();
              }}
            />
          </>
        )}

        <View style={styles.taglineRow}>
          <Ionicons name="shield-checkmark-outline" size={16} color={colors.ink2} />
          <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>{t("auth.tagline")}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing[6],
  },
  topControls: {
    position: "absolute",
    top: spacing[6],
    right: spacing[6],
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[4],
  },
  card: {
    width: "100%",
    maxWidth: 440,
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing[8],
    gap: spacing[5],
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[4],
  },
  mark: {
    width: 24,
    height: 24,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
  },
  markDot: {
    width: 8,
    height: 8,
    borderRadius: radii.full,
  },
  headingBlock: {
    gap: spacing[3],
  },
  fieldGroup: {
    gap: spacing[3],
  },
  input: {
    minHeight: touch.minimum,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing[5],
    paddingVertical: spacing[4],
  },
  codeInput: {
    textAlign: "center",
    letterSpacing: 8,
  },
  taglineRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing[3],
  },
});
