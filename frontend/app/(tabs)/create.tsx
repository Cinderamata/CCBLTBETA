import { Feather } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { SimulasiBanner } from "@/src/components/simulasi-badge";
import { api, type Category } from "@/src/lib/api";
import { formatIDR } from "@/src/lib/format";
import { colors, radius, spacing, text } from "@/src/theme/tokens";

type Energy = "quiet" | "chill" | "social";
type Payment = "FREE" | "PAY_UPFRONT" | "PAY_AT_EVENT";
const VIBE_OPTIONS = ["santai", "welcoming", "ngobrol pelan", "energik", "kreatif", "no skill judgment", "kompetitif sehat"];
const ENERGY_OPTIONS: { key: Energy; label: string }[] = [
  { key: "quiet", label: "Tenang" },
  { key: "chill", label: "Santai" },
  { key: "social", label: "Ramai" },
];

export default function CreateActivity() {
  const router = useRouter();
  const [categories, setCategories] = useState<Category[]>([]);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [primaryCategory, setPrimaryCategory] = useState<string>("");
  const [subcategory, setSubcategory] = useState<string>("");
  const [location, setLocation] = useState("");
  const [capacity, setCapacity] = useState("6");
  const [startsAt, setStartsAt] = useState<Date>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(19, 0, 0, 0);
    return d;
  });
  const [showDate, setShowDate] = useState(false);
  const [showTime, setShowTime] = useState(false);

  const [paymentType, setPaymentType] = useState<Payment>("FREE");
  const [priceText, setPriceText] = useState("");
  const [energy, setEnergy] = useState<Energy | null>(null);
  const [vibes, setVibes] = useState<string[]>([]);
  const [arrivalTip, setArrivalTip] = useState("");
  const [newcomerFriendly, setNewcomerFriendly] = useState(false);
  const [approval, setApproval] = useState<"OPEN" | "REQUIRES_APPROVAL">("OPEN");

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    api.categories().then(setCategories).catch(() => setCategories([]));
  }, []);

  const primaryCats = useMemo(() => categories.filter((c) => !c.parent_id).sort((a, b) => a.sort_order - b.sort_order), [categories]);
  const subCats = useMemo(() => categories.filter((c) => c.parent_id === primaryCategory).sort((a, b) => a.sort_order - b.sort_order), [categories, primaryCategory]);

  const priceAmount = useMemo(() => {
    const cleaned = priceText.replace(/[^0-9]/g, "");
    return cleaned ? parseInt(cleaned, 10) : 0;
  }, [priceText]);

  function toggleVibe(v: string) {
    setVibes((prev) => (prev.includes(v) ? prev.filter((x) => x !== v) : [...prev, v]));
  }

  function validate(): boolean {
    const e: Record<string, string> = {};
    if (title.trim().length < 2) e.title = "Judul minimal 2 karakter.";
    if (!description.trim()) e.description = "Deskripsi wajib diisi.";
    if (!primaryCategory) e.primary_category = "Pilih kategori utama.";
    if (!subcategory) e.subcategory = "Pilih subkategori.";
    if (!location.trim()) e.location = "Lokasi wajib diisi.";
    const cap = parseInt(capacity, 10);
    if (!cap || cap < 2) e.capacity = "Kapasitas minimal 2 orang.";
    if (startsAt.getTime() < Date.now() + 60_000) e.starts_at = "Tanggal mulai harus di masa depan.";
    if (paymentType !== "FREE" && priceAmount <= 0) e.price = "Activity berbayar harus punya nominal lebih dari 0.";
    if (paymentType === "FREE" && priceAmount > 0) e.price = "Activity gratis harus 0.";
    if (!energy) e.energy = "Pilih energi sosial.";
    if (vibes.length === 0) e.vibe = "Pilih minimal 1 vibe tag.";
    if (!arrivalTip.trim()) e.arrival_tip = "Tulis tip kedatangan singkat.";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function onSubmit() {
    setServerError(null);
    if (!validate()) return;
    setBusy(true);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        starts_at: startsAt.toISOString(),
        location: location.trim(),
        primary_category: primaryCategory,
        subcategory,
        capacity: parseInt(capacity, 10),
        price_amount: priceAmount,
        currency: "IDR",
        payment_type: paymentType,
        vibe_tags: vibes,
        energy_level: energy,
        arrival_tip: arrivalTip.trim(),
        is_newcomer_friendly: newcomerFriendly,
        approval_mode: approval,
      };
      const created = await api.createActivity(payload);
      router.replace(`/activity/${created.id}`);
    } catch (e) {
      const detail = (e as any).detail;
      if (detail && typeof detail === "object") setErrors(detail);
      else setServerError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const dateStr = `${startsAt.getDate()}/${startsAt.getMonth() + 1}/${startsAt.getFullYear()}`;
  const timeStr = `${String(startsAt.getHours()).padStart(2, "0")}:${String(startsAt.getMinutes()).padStart(2, "0")}`;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <Pressable testID="back-button" onPress={() => router.back()} style={styles.iconBtn}>
          <Feather name="x" size={20} color={colors.onSurface} />
        </Pressable>
        <Text style={styles.title}>Bikin aktivitas</Text>
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Field label="Judul" error={errors.title}>
            <TextInput
              testID="create-title"
              style={styles.input}
              placeholder="Mis. Coffee Talk Senin Pagi"
              placeholderTextColor={colors.mutedSoft}
              value={title}
              onChangeText={setTitle}
            />
          </Field>

          <Field label="Deskripsi" error={errors.description}>
            <TextInput
              testID="create-description"
              style={[styles.input, { minHeight: 80, textAlignVertical: "top" }]}
              multiline
              placeholder="Ceritakan singkat: apa yang akan terjadi, cocoknya untuk siapa."
              placeholderTextColor={colors.mutedSoft}
              value={description}
              onChangeText={setDescription}
            />
          </Field>

          <Field label="Kategori utama" error={errors.primary_category}>
            <ChipPicker
              items={primaryCats.map((c) => ({ key: c.id, label: c.label }))}
              value={primaryCategory}
              onChange={(k) => { setPrimaryCategory(k); setSubcategory(""); }}
              prefix="primary"
            />
          </Field>

          {primaryCategory ? (
            <Field label="Subkategori" error={errors.subcategory}>
              {subCats.length === 0 ? (
                <Text style={styles.dim}>Tidak ada subkategori. Tetap bisa dipublish kalau dipilih induknya saja.</Text>
              ) : (
                <ChipPicker
                  items={subCats.map((c) => ({ key: c.id, label: c.label }))}
                  value={subcategory}
                  onChange={setSubcategory}
                  prefix="sub"
                />
              )}
            </Field>
          ) : null}

          <Field label="Lokasi" error={errors.location}>
            <TextInput
              testID="create-location"
              style={styles.input}
              placeholder="Mis. Sejiwa Coffee, Dago Bandung"
              placeholderTextColor={colors.mutedSoft}
              value={location}
              onChangeText={setLocation}
            />
          </Field>

          <Field label="Kapasitas" error={errors.capacity}>
            <TextInput
              testID="create-capacity"
              style={styles.input}
              keyboardType="numeric"
              value={capacity}
              onChangeText={setCapacity}
            />
          </Field>

          <Field label="Tanggal & waktu mulai" error={errors.starts_at}>
            <View style={{ flexDirection: "row", gap: spacing.sm }}>
              <Pressable testID="create-pick-date" style={[styles.input, styles.pickerRow]} onPress={() => setShowDate(true)}>
                <Feather name="calendar" size={14} color={colors.onSurfaceTertiary} />
                <Text style={styles.pickerText}>{dateStr}</Text>
              </Pressable>
              <Pressable testID="create-pick-time" style={[styles.input, styles.pickerRow]} onPress={() => setShowTime(true)}>
                <Feather name="clock" size={14} color={colors.onSurfaceTertiary} />
                <Text style={styles.pickerText}>{timeStr}</Text>
              </Pressable>
            </View>
          </Field>

          <Field label="Cara pembayaran" error={errors.price_amount || errors.price}>
            <ChipPicker
              items={[
                { key: "FREE", label: "Gratis" },
                { key: "PAY_AT_EVENT", label: "Bayar di tempat" },
              ]}
              value={paymentType}
              onChange={(k) => { setPaymentType(k as Payment); if (k === "FREE") setPriceText(""); }}
              prefix="pay"
            />
            {paymentType !== "FREE" ? (
              <View style={{ marginTop: spacing.sm }}>
                <TextInput
                  testID="create-price"
                  style={styles.input}
                  keyboardType="numeric"
                  placeholder="Mis. 50000"
                  placeholderTextColor={colors.mutedSoft}
                  value={priceText}
                  onChangeText={(t) => setPriceText(t.replace(/[^0-9]/g, ""))}
                />
                <Text style={styles.dim}>{priceAmount > 0 ? `Akan ditampilkan sebagai ${formatIDR(priceAmount)}` : "Masukkan nominal dalam rupiah"}</Text>
                <View style={{ marginTop: spacing.sm }}>
                  <SimulasiBanner>Pembayaran upfront belum aktif di beta. Peserta bayar langsung ke host saat ketemuan.</SimulasiBanner>
                </View>
              </View>
            ) : null}
          </Field>

          <Field label="Energi sosial" error={errors.energy || errors.energy_level}>
            <ChipPicker
              items={ENERGY_OPTIONS.map((e) => ({ key: e.key, label: e.label }))}
              value={energy ?? ""}
              onChange={(k) => setEnergy(k as Energy)}
              prefix="energy"
            />
          </Field>

          <Field label="Vibe tag (pilih 1-3)" error={errors.vibe || errors.vibe_tags}>
            <View style={styles.vibeWrap}>
              {VIBE_OPTIONS.map((v) => {
                const on = vibes.includes(v);
                return (
                  <Pressable
                    key={v}
                    testID={`vibe-${v}`}
                    onPress={() => toggleVibe(v)}
                    style={[styles.chip, on && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, on && styles.chipTextActive]}>{v}</Text>
                  </Pressable>
                );
              })}
            </View>
          </Field>

          <Field label="Tip kedatangan untuk peserta" error={errors.arrival_tip}>
            <TextInput
              testID="create-arrival"
              style={styles.input}
              placeholder="Mis. Cari meja pojok dekat jendela."
              placeholderTextColor={colors.mutedSoft}
              value={arrivalTip}
              onChangeText={setArrivalTip}
            />
          </Field>

          <Field label="Pengaturan join">
            <View style={{ gap: spacing.sm }}>
              <ChipPicker
                items={[
                  { key: "OPEN", label: "Langsung join" },
                  { key: "REQUIRES_APPROVAL", label: "Perlu approval host" },
                ]}
                value={approval}
                onChange={(k) => setApproval(k as any)}
                prefix="approval"
              />
              <Pressable
                onPress={() => setNewcomerFriendly((v) => !v)}
                style={[styles.toggle, newcomerFriendly && styles.toggleActive]}
                testID="newcomer-toggle"
              >
                <Feather name={newcomerFriendly ? "check-square" : "square"} size={18} color={newcomerFriendly ? colors.brand : colors.onSurfaceTertiary} />
                <Text style={styles.toggleText}>Ramah newcomer (yang baru pertama join)</Text>
              </Pressable>
            </View>
          </Field>

          {serverError ? (
            <View style={styles.errorBox} testID="create-server-error">
              <Feather name="alert-triangle" size={14} color={colors.error} />
              <Text style={styles.errorText}>{serverError}</Text>
            </View>
          ) : null}

          <Pressable testID="create-submit" style={[styles.cta, busy && { opacity: 0.6 }]} onPress={onSubmit} disabled={busy}>
            {busy ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.ctaText}>Publish aktivitas</Text>}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>

      {showDate ? (
        <Modal transparent animationType="fade" onRequestClose={() => setShowDate(false)}>
          <Pressable style={styles.modalBackdrop} onPress={() => setShowDate(false)}>
            <Pressable style={styles.modalSheet} onPress={() => {}}>
              <Text style={styles.modalTitle}>Pilih tanggal</Text>
              <DateTimePicker
                value={startsAt}
                mode="date"
                display={Platform.OS === "ios" ? "spinner" : "default"}
                minimumDate={new Date()}
                onChange={(_, d) => {
                  if (Platform.OS === "android") setShowDate(false);
                  if (d) {
                    const next = new Date(startsAt);
                    next.setFullYear(d.getFullYear(), d.getMonth(), d.getDate());
                    setStartsAt(next);
                  }
                }}
              />
              {Platform.OS === "ios" ? (
                <Pressable style={styles.modalConfirm} onPress={() => setShowDate(false)}>
                  <Text style={styles.modalConfirmText}>Selesai</Text>
                </Pressable>
              ) : null}
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}

      {showTime ? (
        <Modal transparent animationType="fade" onRequestClose={() => setShowTime(false)}>
          <Pressable style={styles.modalBackdrop} onPress={() => setShowTime(false)}>
            <Pressable style={styles.modalSheet} onPress={() => {}}>
              <Text style={styles.modalTitle}>Pilih waktu</Text>
              <DateTimePicker
                value={startsAt}
                mode="time"
                is24Hour
                display={Platform.OS === "ios" ? "spinner" : "default"}
                onChange={(_, d) => {
                  if (Platform.OS === "android") setShowTime(false);
                  if (d) {
                    const next = new Date(startsAt);
                    next.setHours(d.getHours(), d.getMinutes(), 0, 0);
                    setStartsAt(next);
                  }
                }}
              />
              {Platform.OS === "ios" ? (
                <Pressable style={styles.modalConfirm} onPress={() => setShowTime(false)}>
                  <Text style={styles.modalConfirmText}>Selesai</Text>
                </Pressable>
              ) : null}
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}
    </SafeAreaView>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: spacing.xs }}>
      <Text style={styles.label}>{label}</Text>
      {children}
      {error ? <Text style={styles.errorInline}>{error}</Text> : null}
    </View>
  );
}

function ChipPicker({
  items, value, onChange, prefix,
}: {
  items: { key: string; label: string }[];
  value: string;
  onChange: (k: string) => void;
  prefix: string;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm, paddingVertical: 2 }}>
      {items.map((it) => {
        const on = value === it.key;
        return (
          <Pressable
            key={it.key}
            testID={`${prefix}-${it.key}`}
            onPress={() => onChange(it.key)}
            style={[styles.chip, on && styles.chipActive]}
          >
            <Text style={[styles.chipText, on && styles.chipTextActive]}>{it.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  header: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.divider, backgroundColor: colors.surfaceSecondary },
  iconBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceTertiary },
  title: { ...text.h1, color: colors.onSurface },
  body: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxxl },
  label: { ...text.label, color: colors.onSurfaceTertiary, textTransform: "uppercase" },
  input: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.md, ...text.bodyLg, color: colors.onSurface },
  chip: { height: 36, paddingHorizontal: spacing.md, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSecondary, flexDirection: "row", alignItems: "center", flexShrink: 0 },
  chipActive: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
  chipText: { ...text.bodyMed, color: colors.onSurface, fontSize: 13 },
  chipTextActive: { color: colors.onBrandPrimary },
  vibeWrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  pickerRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flex: 1 },
  pickerText: { ...text.bodyLg, color: colors.onSurface },
  toggle: { flexDirection: "row", alignItems: "center", gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSecondary },
  toggleActive: { borderColor: colors.brand, backgroundColor: colors.brandTertiary },
  toggleText: { ...text.body, color: colors.onSurface, flex: 1 },
  dim: { ...text.small, color: colors.onSurfaceTertiary, marginTop: 4 },
  errorBox: { flexDirection: "row", alignItems: "center", gap: spacing.sm, padding: spacing.md, backgroundColor: "#FAEDED", borderRadius: radius.md },
  errorText: { ...text.body, color: colors.error, flex: 1 },
  errorInline: { ...text.small, color: colors.error },
  cta: { backgroundColor: colors.brandPrimary, paddingVertical: spacing.md + 2, borderRadius: radius.md, alignItems: "center" },
  ctaText: { ...text.h2, color: colors.onBrandPrimary, fontFamily: "PlusJakartaSans-SemiBold" },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(43,41,39,0.45)", justifyContent: "flex-end" },
  modalSheet: { backgroundColor: colors.surfaceSecondary, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.md },
  modalTitle: { ...text.h2, color: colors.onSurface },
  modalConfirm: { backgroundColor: colors.brandPrimary, padding: spacing.md, borderRadius: radius.md, alignItems: "center" },
  modalConfirmText: { ...text.bodyMed, color: colors.onBrandPrimary },
});
