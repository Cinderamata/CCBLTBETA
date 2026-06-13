import { Feather } from "@expo/vector-icons";
import { useRouter, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { ActivityCard } from "@/src/components/activity-card";
import { api, type Activity } from "@/src/lib/api";
import { colors, radius, spacing, text } from "@/src/theme/tokens";

type RoleTab = "participant" | "host";

export default function MyActivities() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [role, setRole] = useState<RoleTab>("participant");
  const [data, setData] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const items = await api.myActivities(role);
      setData(items);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [role]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <SafeAreaView style={styles.safe} edges={[]}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.lg }]}>
        <Text style={styles.title}>Aktivitas saya</Text>

        <View style={styles.tabs} testID="my-tabs">
          {(["participant", "host"] as RoleTab[]).map((r) => {
            const active = role === r;
            return (
              <Pressable
                key={r}
                testID={`my-tab-${r}`}
                onPress={() => setRole(r)}
                style={[styles.tab, active && styles.tabActive]}
              >
                <Text style={[styles.tabText, active && styles.tabTextActive]}>
                  {r === "participant" ? "Sebagai peserta" : "Sebagai host"}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <FlatList
        data={data}
        keyExtractor={(i) => i.id}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxxl }}
        ItemSeparatorComponent={() => <View style={{ height: spacing.lg }} />}
        renderItem={({ item }) => (
          <ActivityCard activity={item} onPress={() => router.push(`/activity/${item.id}`)} />
        )}
        ListEmptyComponent={
          loading ? (
            <View style={styles.center}>
              <ActivityIndicator color={colors.brand} />
            </View>
          ) : err ? (
            <View style={styles.center} testID="my-error">
              <Feather name="cloud-off" size={24} color={colors.onSurfaceTertiary} />
              <Text style={styles.dim}>{err}</Text>
            </View>
          ) : (
            <View style={styles.center} testID="my-empty">
              <Feather name="inbox" size={28} color={colors.onSurfaceTertiary} />
              <Text style={styles.dim}>
                {role === "host"
                  ? "Belum ada aktivitas yang kamu host."
                  : "Belum ada aktivitas yang kamu ikuti."}
              </Text>
              <Pressable
                style={styles.cta}
                onPress={() => router.push(role === "host" ? "/(tabs)/create" : "/(tabs)")}
              >
                <Text style={styles.ctaText}>{role === "host" ? "Bikin aktivitas" : "Lihat aktivitas"}</Text>
              </Pressable>
            </View>
          )
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  title: { fontFamily: "InstrumentSerif-Regular", fontSize: 30, color: colors.onSurface, lineHeight: 36 },
  tabs: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.lg },
  tab: {
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
  },
  tabActive: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
  tabText: { ...text.bodyMed, color: colors.onSurface, fontSize: 13 },
  tabTextActive: { color: colors.onBrandPrimary },
  center: { alignItems: "center", paddingVertical: spacing.xxxl, gap: spacing.md },
  dim: { ...text.bodyMed, color: colors.onSurfaceTertiary, textAlign: "center", paddingHorizontal: spacing.lg },
  cta: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: radius.pill, backgroundColor: colors.brandPrimary },
  ctaText: { ...text.bodyMed, color: colors.onBrandPrimary },
});
