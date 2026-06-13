import { Feather } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";

import { colors, radius, spacing, text } from "@/src/theme/tokens";

/**
 * Muted badge yang menandai fitur masih SIMULASI dan belum aktif di beta.
 * Wajib dipakai di samping klaim trust/escrow/GPS/KTP/wallet.
 */
export function SimulasiBadge({ style, label }: { style?: ViewStyle; label?: string }) {
  return (
    <View style={[styles.badge, style]} testID="simulasi-badge">
      <Feather name="alert-circle" size={11} color={colors.onSurfaceTertiary} />
      <Text style={styles.text}>{label ?? `Simulasi \u2014 belum aktif di beta`}</Text>
    </View>
  );
}

export function SimulasiBanner({
  children, onPress, onDismiss,
}: {
  children: string;
  onPress?: () => void;
  onDismiss?: () => void;
}) {
  const Wrap = onPress ? Pressable : View;
  return (
    <Wrap onPress={onPress} style={styles.banner} testID="simulasi-banner">
      <Feather name="info" size={14} color={colors.onSurfaceTertiary} />
      <Text style={styles.bannerText}>{children}</Text>
      {onDismiss ? (
        <Pressable hitSlop={8} onPress={onDismiss} testID="simulasi-banner-dismiss">
          <Feather name="x" size={14} color={colors.onSurfaceTertiary} />
        </Pressable>
      ) : null}
    </Wrap>
  );
}

/** Tag kecil "Beta terbatas" untuk dipasang di header tanpa banner besar. */
export function BetaPill() {
  return (
    <View style={styles.pill} testID="beta-pill">
      <Feather name="circle" size={6} color={colors.brand} />
      <Text style={styles.pillText}>Beta terbatas</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceTertiary,
    alignSelf: "flex-start",
  },
  text: { ...text.small, color: colors.onSurfaceTertiary },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceTertiary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  bannerText: { ...text.small, color: colors.onSurfaceTertiary, flex: 1 },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.brandTertiary,
    alignSelf: "flex-start",
  },
  pillText: { ...text.smallMed, color: colors.brand, fontSize: 11 },
});
