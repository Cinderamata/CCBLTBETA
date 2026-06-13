import { Feather } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { SimulasiBanner } from "@/src/components/simulasi-badge";
import { api, type Profile } from "@/src/lib/api";
import { useAuth } from "@/src/lib/auth";
import { colors, radius, spacing, text } from "@/src/theme/tokens";

export default function ProfileTab() {
  const { signOut, session } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = await api.profile();
      setProfile(p);
    } catch {
      setProfile(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.title}>Profil</Text>
      </View>

      {loading ? (
        <View style={styles.center}><ActivityIndicator color={colors.brand} /></View>
      ) : profile ? (
        <View style={styles.body}>
          <View style={styles.card}>
            <View style={styles.avatar}>
              <Text style={styles.avatarTxt}>{(profile.display_name || "?").slice(0, 1).toUpperCase()}</Text>
            </View>
            <Text style={styles.name} testID="profile-name">{profile.display_name || "Tanpa nama"}</Text>
            <Text style={styles.email}>{session?.user.email}</Text>
            <View style={styles.statsRow}>
              <Stat label="Aktivitas dihost" value={profile.hosted_count} />
              <View style={styles.statDivider} />
              <Stat label="Peran" value={profile.role === "host" ? "Host" : profile.role === "admin" ? "Admin" : "Anggota"} />
            </View>
          </View>

          <SimulasiBanner>
            Verifikasi KTP dan trust score masih simulasi di beta ini.
          </SimulasiBanner>

          <Pressable testID="logout-button" style={styles.logout} onPress={signOut}>
            <Feather name="log-out" size={16} color={colors.error} />
            <Text style={styles.logoutText}>Keluar</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.center}>
          <Text style={styles.dim}>Tidak bisa memuat profil.</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <View style={{ flex: 1, alignItems: "center" }}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  header: { padding: spacing.lg },
  title: { fontFamily: "InstrumentSerif-Regular", fontSize: 30, color: colors.onSurface, lineHeight: 36 },
  body: { padding: spacing.lg, gap: spacing.lg },
  card: { backgroundColor: colors.surfaceSecondary, borderRadius: radius.lg, padding: spacing.lg, alignItems: "center", borderWidth: 1, borderColor: colors.border },
  avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.brandTertiary, alignItems: "center", justifyContent: "center", marginBottom: spacing.md },
  avatarTxt: { fontFamily: "InstrumentSerif-Regular", fontSize: 36, color: colors.brand },
  name: { ...text.h1, color: colors.onSurface },
  email: { ...text.body, color: colors.onSurfaceTertiary, marginTop: 2 },
  statsRow: { flexDirection: "row", marginTop: spacing.lg, width: "100%", paddingTop: spacing.lg, borderTopWidth: 1, borderTopColor: colors.divider },
  statDivider: { width: 1, backgroundColor: colors.divider },
  statValue: { ...text.h2, color: colors.onSurface },
  statLabel: { ...text.small, color: colors.onSurfaceTertiary, marginTop: 2 },
  logout: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surfaceTertiary },
  logoutText: { ...text.bodyMed, color: colors.error },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  dim: { ...text.body, color: colors.onSurfaceTertiary },
});
