import { Feather } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { ActivityCard } from "@/src/components/activity-card";
import { BetaPill, SimulasiBanner } from "@/src/components/simulasi-badge";
import { api, type Activity, type Category, type DateFilter } from "@/src/lib/api";
import { useAuth } from "@/src/lib/auth";
import { storage } from "@/src/utils/storage";
import { chip, colors, radius, spacing, text } from "@/src/theme/tokens";

type DateChip = { key: DateFilter; label: string };

const DATE_CHIPS: DateChip[] = [
  { key: "all", label: "Semua" },
  { key: "today", label: "Hari ini" },
  { key: "tomorrow", label: "Besok" },
  { key: "weekend", label: "Akhir pekan" },
  { key: "week", label: "Minggu ini" },
  { key: "custom", label: "Pilih tanggal" },
];

const BANNER_KEY = "circleup.beta_banner_dismissed";

export default function HomeFeed() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();

  const [categories, setCategories] = useState<Category[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [dateFilter, setDateFilter] = useState<DateFilter>("all");
  const [customDate, setCustomDate] = useState<string | undefined>(undefined);
  const [primaryCategory, setPrimaryCategory] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [searchDebounced, setSearchDebounced] = useState("");
  const [pickerVisible, setPickerVisible] = useState(false);
  const [tempDate, setTempDate] = useState<Date>(new Date());
  const [bannerDismissed, setBannerDismissed] = useState(false);

  useEffect(() => {
    storage.getItem<string>(BANNER_KEY, "").then((v) => setBannerDismissed(v === "1")).catch(() => undefined);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setSearchDebounced(search.trim()), 280);
    return () => clearTimeout(t);
  }, [search]);

  const primaryCats = useMemo(
    () => categories.filter((c) => !c.parent_id).sort((a, b) => a.sort_order - b.sort_order),
    [categories]
  );

  const dateChipLabel = useCallback(
    (k: DateFilter): string => {
      if (k === "custom" && customDate) {
        const d = new Date(customDate);
        return `${d.getDate()}/${d.getMonth() + 1}`;
      }
      return DATE_CHIPS.find((c) => c.key === k)?.label ?? "Pilih tanggal";
    },
    [customDate]
  );

  const load = useCallback(async () => {
    setErr(null);
    try {
      const items = await api.activities({
        dateFilter,
        customDate,
        primaryCategory: primaryCategory === "all" ? undefined : primaryCategory,
        q: searchDebounced || undefined,
      });
      setActivities(items);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, [dateFilter, customDate, primaryCategory, searchDebounced]);

  useEffect(() => {
    (async () => {
      try {
        const cats = await api.categories();
        setCategories(cats);
      } catch (e) {
        setErr((e as Error).message);
      }
    })();
  }, []);

  useEffect(() => {
    if (!session) return;
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [session, load]);

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  function onPickDate(d?: Date) {
    setPickerVisible(false);
    if (!d) return;
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    setCustomDate(iso);
    setDateFilter("custom");
  }

  function openDatePicker() {
    const init = customDate ? new Date(customDate) : new Date();
    setTempDate(init);
    setPickerVisible(true);
  }

  async function dismissBanner() {
    setBannerDismissed(true);
    try { await storage.setItem(BANNER_KEY, "1"); } catch { /* ignore */ }
  }

  const Header = (
    <View style={[styles.header, { paddingTop: insets.top + spacing.lg }]}>
      <View style={styles.titleRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.greeting}>Halo,</Text>
          <Text style={styles.title}>Temukan aktivitas{"\n"}yang terasa pas.</Text>
        </View>
        <BetaPill />
      </View>

      {/* Search bar */}
      <View style={styles.searchWrap} testID="search-wrap">
        <Feather name="search" size={16} color={colors.onSurfaceTertiary} />
        <TextInput
          testID="search-input"
          style={styles.searchInput}
          placeholder="Cari badminton, ngopi, Senayan..."
          placeholderTextColor={colors.mutedSoft}
          value={search}
          onChangeText={setSearch}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
        />
        {search ? (
          <Pressable hitSlop={6} onPress={() => setSearch("")} testID="search-clear">
            <Feather name="x-circle" size={16} color={colors.onSurfaceTertiary} />
          </Pressable>
        ) : null}
      </View>

      {!bannerDismissed ? (
        <View style={{ marginTop: spacing.md }}>
          <SimulasiBanner onDismiss={dismissBanner}>
            Beta terbatas. Pembayaran, GPS dan KTP masih simulasi.
          </SimulasiBanner>
        </View>
      ) : null}
    </View>
  );

  const ChipRow = (
    <View style={styles.chipRowWrap} testID="chip-row">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipScroll}>
        {DATE_CHIPS.map((c) => {
          const active = dateFilter === c.key;
          return (
            <Pressable
              key={c.key}
              testID={`date-chip-${c.key}`}
              onPress={() => {
                if (c.key === "custom") openDatePicker();
                else { setCustomDate(undefined); setDateFilter(c.key); }
              }}
              style={[styles.chip, active && styles.chipActive]}
            >
              {c.key === "custom" ? (
                <Feather name="calendar" size={13} color={active ? colors.onBrandPrimary : colors.onSurface} />
              ) : null}
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{dateChipLabel(c.key)}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipScroll}>
        <Pressable
          testID="cat-chip-all"
          onPress={() => setPrimaryCategory("all")}
          style={[styles.chip, primaryCategory === "all" && styles.chipActive]}
        >
          <Text style={[styles.chipText, primaryCategory === "all" && styles.chipTextActive]}>Semua kategori</Text>
        </Pressable>
        {primaryCats.map((c) => {
          const active = primaryCategory === c.id;
          return (
            <Pressable
              key={c.id}
              testID={`cat-chip-${c.id}`}
              onPress={() => setPrimaryCategory(c.id)}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{c.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );

  const isEmpty = !loading && !err && activities.length === 0;

  return (
    <SafeAreaView style={styles.safe} edges={[]}>
      <FlatList
        data={activities}
        keyExtractor={(it) => it.id}
        contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.xxxl }}
        ItemSeparatorComponent={() => <View style={{ height: spacing.lg }} />}
        ListHeaderComponent={
          <View>
            {Header}
            {ChipRow}
          </View>
        }
        renderItem={({ item }) => (
          <ActivityCard activity={item} onPress={() => router.push(`/activity/${item.id}`)} />
        )}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}
        ListEmptyComponent={
          loading ? (
            <View style={styles.center} testID="home-loading">
              <ActivityIndicator color={colors.brand} />
              <Text style={styles.dim}>Memuat aktivitas...</Text>
            </View>
          ) : err ? (
            <View style={styles.center} testID="home-error">
              <Feather name="cloud-off" size={28} color={colors.onSurfaceTertiary} />
              <Text style={styles.dim}>Gagal memuat aktivitas</Text>
              <Text style={styles.dimSmall}>{err}</Text>
              <Pressable
                style={styles.retry}
                onPress={() => { setLoading(true); load().finally(() => setLoading(false)); }}
                testID="home-retry"
              >
                <Text style={styles.retryText}>Coba lagi</Text>
              </Pressable>
            </View>
          ) : isEmpty ? (
            <View style={styles.center} testID="home-empty">
              <Feather name="coffee" size={28} color={colors.onSurfaceTertiary} />
              <Text style={styles.dim}>
                {searchDebounced
                  ? `Tidak ada activity yang cocok dengan "${searchDebounced}".`
                  : "Belum ada aktivitas yang cocok."}
              </Text>
              <Text style={styles.dimSmall}>Coba ubah filter, atau jadi yang pertama bikin satu.</Text>
              <Pressable style={styles.retry} onPress={() => router.push("/(tabs)/create")} testID="home-create-cta">
                <Text style={styles.retryText}>Bikin aktivitas</Text>
              </Pressable>
            </View>
          ) : null
        }
      />

      <Modal
        visible={pickerVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setPickerVisible(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setPickerVisible(false)}>
          <Pressable style={styles.modalSheet} onPress={() => {}}>
            <Text style={styles.modalTitle}>Pilih tanggal</Text>
            <DateTimePicker
              testID="date-picker"
              value={tempDate}
              mode="date"
              display={Platform.OS === "ios" ? "spinner" : "default"}
              minimumDate={new Date()}
              onChange={(_, d) => {
                if (Platform.OS === "android") onPickDate(d);
                else if (d) setTempDate(d);
              }}
            />
            {Platform.OS === "ios" ? (
              <View style={styles.modalActions}>
                <Pressable style={styles.modalCancel} onPress={() => setPickerVisible(false)}>
                  <Text style={styles.modalCancelText}>Batal</Text>
                </Pressable>
                <Pressable style={styles.modalConfirm} onPress={() => onPickDate(tempDate)} testID="date-picker-confirm">
                  <Text style={styles.modalConfirmText}>Pilih</Text>
                </Pressable>
              </View>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  header: { paddingHorizontal: 0, paddingBottom: spacing.md },
  titleRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md },
  greeting: { ...text.bodyLg, color: colors.onSurfaceTertiary },
  title: { fontFamily: "InstrumentSerif-Regular", fontSize: 30, color: colors.onSurface, lineHeight: 36, marginTop: spacing.xs },

  searchWrap: {
    marginTop: spacing.lg,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchInput: { ...text.body, color: colors.onSurface, flex: 1, paddingVertical: 0 },

  chipRowWrap: { marginTop: spacing.md, marginHorizontal: -spacing.lg },
  chipScroll: {
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    alignItems: "center",
    height: chip.rowHeight,
  },
  chip: {
    height: chip.height,
    paddingHorizontal: spacing.md,
    flexShrink: 0,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  chipActive: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
  chipText: { ...text.bodyMed, color: colors.onSurface, fontSize: 13 },
  chipTextActive: { color: colors.onBrandPrimary },

  center: { alignItems: "center", paddingVertical: spacing.xxxl, gap: spacing.md },
  dim: { ...text.bodyMed, color: colors.onSurfaceTertiary, textAlign: "center", paddingHorizontal: spacing.lg },
  dimSmall: { ...text.small, color: colors.muted, textAlign: "center", paddingHorizontal: spacing.lg },
  retry: {
    marginTop: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.brandPrimary,
  },
  retryText: { ...text.bodyMed, color: colors.onBrandPrimary },

  modalBackdrop: { flex: 1, backgroundColor: "rgba(43,41,39,0.45)", justifyContent: "flex-end" },
  modalSheet: { backgroundColor: colors.surfaceSecondary, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: spacing.lg, paddingBottom: spacing.xxl },
  modalTitle: { ...text.h2, color: colors.onSurface, marginBottom: spacing.md },
  modalActions: { flexDirection: "row", gap: spacing.md, marginTop: spacing.lg },
  modalCancel: { flex: 1, paddingVertical: spacing.md, alignItems: "center", borderRadius: radius.md, backgroundColor: colors.surfaceTertiary },
  modalCancelText: { ...text.bodyMed, color: colors.onSurfaceTertiary },
  modalConfirm: { flex: 1, paddingVertical: spacing.md, alignItems: "center", borderRadius: radius.md, backgroundColor: colors.brandPrimary },
  modalConfirmText: { ...text.bodyMed, color: colors.onBrandPrimary },
});
