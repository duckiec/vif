import { Ionicons } from "@expo/vector-icons";
import { breakpoints } from "@vif/tokens";
import { useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { Topbar } from "../../components/topbar";
import { useI18n } from "../../providers/i18n-provider";
import { usePreferences } from "../../providers/preferences-provider";
import { radii, spacing, typeStyle } from "../../theme/theme";

const seats = ["1", "2", "3", "4"] as const;

/** Server ordering shell (DESIGN.md 6.3 / 9.7): seat strip, search, empty menu state. */
export default function ServerScreen() {
  const { t } = useI18n();
  const { colors } = usePreferences();
  const { width } = useWindowDimensions();
  const [query, setQuery] = useState("");
  const [selectedSeat, setSelectedSeat] = useState<(typeof seats)[number]>("1");
  const wide = width >= breakpoints.md;

  return (
    <View style={[styles.screen, { backgroundColor: colors.canvas }]}>
      <Topbar title={t("tablet.serverTitle")} />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.seatStrip, { borderColor: colors.line }]}>
          <Text style={[typeStyle("xs", { weight: "600" }), { color: colors.ink2 }]}>
            {t("tablet.seatStrip")}
          </Text>
          <View style={styles.seatRow} accessible={false}>
            {seats.map((seat) => {
              const selected = seat === selectedSeat;
              return (
                <Pressable
                  key={seat}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setSelectedSeat(seat)}
                  style={({ pressed }) => [
                    styles.seatChip,
                    {
                      backgroundColor: selected
                        ? pressed
                          ? colors.accentPress
                          : colors.accent
                        : pressed
                          ? colors.line
                          : colors.surfaceSunken,
                      borderColor: selected ? colors.accent : colors.line,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typeStyle("md", { weight: "600", tabular: true }),
                      { color: selected ? colors.accentInk : colors.ink2 },
                    ]}
                  >
                    {seat}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View
          style={[
            styles.search,
            { backgroundColor: colors.surfaceSunken, borderColor: colors.line },
          ]}
        >
          <Ionicons name="search-outline" size={20} color={colors.ink2} />
          <TextInput
            accessibilityLabel={t("common.search")}
            value={query}
            onChangeText={setQuery}
            placeholder={t("common.searchHint")}
            placeholderTextColor={colors.ink2}
            returnKeyType="search"
            autoCorrect={false}
            style={[styles.searchInput, typeStyle("md"), { color: colors.ink }]}
          />
        </View>

        <View
          style={[
            styles.emptyPanel,
            {
              backgroundColor: colors.surface,
              borderColor: colors.line,
              minHeight: wide ? 360 : 260,
            },
          ]}
        >
          <View style={[styles.emptyIcon, { backgroundColor: colors.accentSoft }]}>
            <Ionicons name="receipt-outline" size={28} color={colors.accent} />
          </View>
          <Text
            accessibilityRole="header"
            style={[typeStyle("lg", { weight: "600" }), styles.centerText, { color: colors.ink }]}
          >
            {t("tablet.serverEmptyTitle")}
          </Text>
          <Text style={[typeStyle("base"), styles.centerText, { color: colors.ink2 }]}>
            {t("tablet.serverEmptyBody")}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    padding: spacing[6],
    gap: spacing[5],
  },
  seatStrip: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[5],
    paddingBottom: spacing[3],
    borderBottomWidth: 1,
  },
  seatRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[4],
  },
  seatChip: {
    width: 44,
    height: 44,
    borderRadius: radii.full,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  search: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[4],
    paddingHorizontal: spacing[5],
    borderRadius: radii.md,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    minHeight: 44,
    paddingVertical: spacing[3],
  },
  emptyPanel: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing[4],
    padding: spacing[8],
    borderRadius: radii.lg,
    borderWidth: 1,
    borderStyle: "dashed",
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
  },
  centerText: {
    textAlign: "center",
  },
});
