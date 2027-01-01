import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  completeTrainingStep,
  emptyTrainingProgress,
  parseTrainingProgress,
  resumeTrainingProgress,
  resumeTrainingStep,
  serializeTrainingProgress,
  skipTrainingProgress,
  type TrainingProgress,
  trainingProgressStorageKey,
  trainingStepsForRoles,
} from "@vif/domain/training";
import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { HostAuthSession } from "../providers/auth-provider";
import { useI18n } from "../providers/i18n-provider";
import { usePreferences } from "../providers/preferences-provider";
import { radii, spacing, typeStyle } from "../theme/theme";

function stepTitleKey(stepId: string) {
  switch (stepId) {
    case "host":
      return "training.stepHostTitle" as const;
    case "seat":
      return "training.stepSeatTitle" as const;
    case "order":
      return "training.stepOrderTitle" as const;
    case "kds":
      return "training.stepKdsTitle" as const;
    case "pay":
      return "training.stepPayTitle" as const;
    default:
      return "training.stepHostTitle" as const;
  }
}

function stepBodyKey(stepId: string) {
  switch (stepId) {
    case "host":
      return "training.stepHostBody" as const;
    case "seat":
      return "training.stepSeatBody" as const;
    case "order":
      return "training.stepOrderBody" as const;
    case "kds":
      return "training.stepKdsBody" as const;
    case "pay":
      return "training.stepPayBody" as const;
    default:
      return "training.stepHostBody" as const;
  }
}

/** Resumable role onboarding card shown only inside the training venue. */
export function TrainingTourCard({
  session,
  surface,
}: {
  session: HostAuthSession;
  surface: "host" | "server";
}) {
  const { t } = useI18n();
  const { colors } = usePreferences();
  const storageKey = useMemo(
    () => trainingProgressStorageKey(session.venue.id, session.user.id),
    [session.user.id, session.venue.id],
  );
  const steps = useMemo(
    () => trainingStepsForRoles(session.venue.roles).filter((step) => step.surface === surface),
    [session.venue.roles, surface],
  );
  const [progress, setProgress] = useState<TrainingProgress>(() => emptyTrainingProgress());
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(storageKey)
      .then((raw) => {
        if (active) {
          setProgress(parseTrainingProgress(raw));
          setHydrated(true);
        }
      })
      .catch(() => {
        if (active) {
          setHydrated(true);
        }
      });
    return () => {
      active = false;
    };
  }, [storageKey]);

  if (!session.venue.training || steps.length === 0) {
    return null;
  }

  function persist(next: TrainingProgress): void {
    setProgress(next);
    void AsyncStorage.setItem(storageKey, serializeTrainingProgress(next)).catch(() => {});
  }

  const current = hydrated ? resumeTrainingStep(progress, steps) : null;
  const completedCount = steps.filter((step) => progress.completed.includes(step.id)).length;

  return (
    <View
      testID="training-tour"
      style={[
        styles.card,
        { backgroundColor: colors.surfaceRaised, borderBottomColor: colors.line },
      ]}
    >
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <Ionicons name="school-outline" size={16} color={colors.amber} />
          <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.ink2 }]}>
            {t("training.stepOf", {
              current: Math.min(completedCount + 1, steps.length),
              total: steps.length,
            })}
          </Text>
        </View>
        {progress.skipped ? (
          <Pressable
            testID="training-resume"
            accessibilityRole="button"
            accessibilityLabel={t("training.resumeTour")}
            onPress={() => persist(resumeTrainingProgress(progress, steps))}
            style={[
              styles.smallButton,
              { borderColor: colors.lineStrong, backgroundColor: colors.surface },
            ]}
          >
            <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.ink }]}>
              {t("training.resumeTour")}
            </Text>
          </Pressable>
        ) : current ? (
          <View style={styles.actions}>
            <Pressable
              testID="training-skip"
              accessibilityRole="button"
              accessibilityLabel={t("training.skipTour")}
              onPress={() => persist(skipTrainingProgress(progress))}
              style={[
                styles.smallButton,
                { borderColor: colors.line, backgroundColor: "transparent" },
              ]}
            >
              <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.ink2 }]}>
                {t("training.skipTour")}
              </Text>
            </Pressable>
            <Pressable
              testID="training-next"
              accessibilityRole="button"
              accessibilityLabel={
                current.id === steps[steps.length - 1]?.id
                  ? t("training.completeStep")
                  : t("training.nextStep")
              }
              onPress={() => persist(completeTrainingStep(progress, current.id, steps))}
              style={[styles.nextButton, { backgroundColor: colors.accent }]}
            >
              <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.accentInk }]}>
                {current.id === steps[steps.length - 1]?.id
                  ? t("training.completeStep")
                  : t("training.nextStep")}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {progress.skipped ? (
        <Text testID="training-skipped" style={[typeStyle("sm"), { color: colors.ink2 }]}>
          {t("training.skipped")}
        </Text>
      ) : current ? (
        <View testID="training-tour-step" style={styles.step}>
          <Text style={[typeStyle("sm", { weight: "600" }), { color: colors.ink }]}>
            {t(stepTitleKey(current.id))}
          </Text>
          <Text style={[typeStyle("xs"), { color: colors.ink2 }]}>
            {t(stepBodyKey(current.id))}
          </Text>
        </View>
      ) : (
        <View testID="training-completed" style={styles.step}>
          <Text style={[typeStyle("sm", { weight: "600" }), { color: colors.ink }]}>
            {t("training.completedTitle")}
          </Text>
          <Pressable
            testID="training-restart"
            accessibilityRole="button"
            accessibilityLabel={t("training.restartTour")}
            onPress={() => persist(emptyTrainingProgress())}
            style={[
              styles.smallButton,
              { borderColor: colors.lineStrong, backgroundColor: colors.surface },
            ]}
          >
            <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.ink }]}>
              {t("training.restartTour")}
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderBottomWidth: 1,
    paddingHorizontal: spacing[5],
    paddingVertical: spacing[3],
    gap: spacing[2],
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[3],
  },
  headerCopy: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[2],
    flexShrink: 1,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[2],
  },
  smallButton: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: spacing[4],
    borderRadius: radii.md,
    borderWidth: 1,
  },
  nextButton: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: spacing[4],
    borderRadius: radii.md,
  },
  step: {
    gap: spacing[1],
  },
});
