import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { SimulasiBadge } from "@/src/components/simulasi-badge";
import { api, type Activity, type JoinResult } from "@/src/lib/api";
import { useAuth } from "@/src/lib/auth";
import { energyLabel, formatDateID, formatIDR, paymentLabel, relativeWhen } from "@/src/lib/format";
import { colors, radius, spacing, text } from "@/src/theme/tokens";

export default function ActivityDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const [activity, setActivity] = useState<Activity | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [resultModal, setResultModal] = useState<JoinResult | null>(null);
  const [soloModal, setSoloModal] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setErr(null);
    setLoading(true);
    try {
      const a = await api.activity(String(id));
      setActivity(a);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  if (loading) {
    return (<View style={styles.center}><ActivityIndicator color={colors.brand} /></View>);
  }
  if (err || !activity) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <Feather name="cloud-off" size={28} color={colors.onSurfaceTertiary} />
          <Text style={styles.dim}>{err ?? "Aktivitas tidak ditemukan"}</Text>
          <Pressable style={styles.retry} onPress={load}><Text style={styles.retryText}>Coba lagi</Text></Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const date = formatDateID(activity.starts_at);
  const isHost = session?.user.id === activity.host_id;
  const isPast = new Date(activity.starts_at).getTime() < Date.now();
  const my = activity.my_status;
  const alreadyJoined = my === "CONFIRMED";
  const isPending = my === "PENDING";
  const canLeave = !isHost && !isPast && (isPending || alreadyJoined);

  let ctaLabel = "Gabung aktivitas";
  let ctaDisabled = false;
  let ctaVariant: "primary" | "muted" = "primary";
  if (isHost) { ctaLabel = "Kamu host activity ini"; ctaDisabled = true; ctaVariant = "muted"; }
  else if (isPast) { ctaLabel = "Sudah lewat"; ctaDisabled = true; ctaVariant = "muted"; }
  else if (canLeave) { ctaLabel = "Batal ikut"; ctaDisabled = leaving; ctaVariant = "muted"; }
  else if (isPending) { ctaLabel = "Menunggu approval host"; ctaDisabled = true; ctaVariant = "muted"; }
  else if (alreadyJoined) { ctaLabel = "Kamu sudah bergabung"; ctaDisabled = true; ctaVariant = "muted"; }
  else if (activity.is_full) { ctaLabel = "Penuh"; ctaDisabled = true; ctaVariant = "muted"; }
  else if (activity.payment_type === "PAY_UPFRONT") { ctaLabel = "Simulasikan pendaftaran"; }
  else if (activity.payment_type === "PAY_AT_EVENT") { ctaLabel = `Daftar \u00b7 bayar di tempat ${formatIDR(activity.price_amount)}`; }

  async function doJoin(joinedSolo: boolean | null) {
    setJoining(true);
    setSoloModal(false);
    try {
      const r = await api.joinActivity(activity!.id, joinedSolo);
      setResultModal(r);
      if (r.status === "joined" || r.status === "pending_approval") await load();
    } catch {
      setResultModal({ status: "error" });
    } finally {
      setJoining(false);
    }
  }

  async function doLeave() {
    setLeaving(true);
    try {
      await api.leaveActivity(activity!.id);
      await load();
      Alert.alert(
        "Batal ikut aktivitas",
        "Slotmu telah dilepas agar bisa digunakan orang lain.",
      );
    } catch (e) {
      Alert.alert("Gagal batal ikut", (e as Error).message);
    } finally {
      setLeaving(false);
    }
  }

  function confirmLeave() {
    Alert.alert(
      "Batal ikut aktivitas ini?",
      "Slotmu akan dilepas agar bisa digunakan orang lain.",
      [
        { text: "Kembali", style: "cancel" },
        { text: "Ya, batal ikut", onPress: doLeave, style: "destructive" },
      ],
    );
  }

  function onJoinPress() {
    if (ctaDisabled || joining || leaving) return;
    if (canLeave) return void confirmLeave();
    setSoloModal(true); // tanya solo dulu, lalu join
  }

  return (
    <View style={styles.safe}>
      <ScrollView contentContainerStyle={{ paddingBottom: 140 }}>
        <View style={styles.heroWrap}>
          {activity.hero_image_url ? (
            <Image source={{ uri: activity.hero_image_url }} style={styles.hero} contentFit="cover" />
          ) : <View style={[styles.hero, { backgroundColor: colors.surfaceTertiary }]} />}
          <View style={styles.heroOverlay} />
          <Pressable style={[styles.iconBtn, { top: insets.top + spacing.sm, left: spacing.lg }]} onPress={() => router.back()} testID="back-button">
            <Feather name="arrow-left" size={20} color={colors.onSurface} />
          </Pressable>
        </View>

        <View style={styles.body}>
          <View>
            <Text style={styles.eyebrow}>{relativeWhen(activity.starts_at)}</Text>
            <Text style={styles.title} testID="detail-title">{activity.title}</Text>
          </View>

          <Section icon="calendar" title={date.full} subtitle={activity.location} />
          <Section
            icon="users"
            title={`${activity.participant_count ?? 0} / ${activity.capacity} peserta`}
            subtitle={
              activity.is_full
                ? "Activity penuh"
                : `${(activity.capacity ?? 0) - (activity.participant_count ?? 0)} tempat tersedia`
            }
          />

          {(activity.solo_count ?? 0) > 0 ? (
            <View style={styles.soloRow} testID="solo-signal">
              <Feather name="user" size={14} color={colors.brand} />
              <Text style={styles.soloText}>
                {`${activity.solo_count} dari ${activity.participant_count ?? 0} peserta datang sendiri`}
              </Text>
            </View>
          ) : null}

          <View style={styles.card}>
            <Text style={styles.cardLabel}>Tentang activity</Text>
            <Text style={styles.body1}>{activity.description}</Text>
          </View>

          {activity.host ? (
            <View style={styles.card}>
              <Text style={styles.cardLabel}>Host</Text>
              <View style={styles.hostRow}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarTxt}>
                    {(activity.host.display_name || "?").slice(0, 1).toUpperCase()}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.hostName}>{activity.host.display_name}</Text>
                  <Text style={styles.hostMeta}>
                    {activity.host.hosted_count >= 3
                      ? `Sudah host ${activity.host.hosted_count} sesi`
                      : activity.host.is_newcomer
                        ? "Host baru di CircleUp"
                        : "Host"}
                  </Text>
                </View>
              </View>
            </View>
          ) : null}

          {(activity.vibe_tags?.length || activity.energy_level || activity.is_newcomer_friendly) ? (
            <View style={styles.card}>
              <Text style={styles.cardLabel}>Vibe</Text>
              <View style={styles.vibeRow}>
                {activity.is_newcomer_friendly ? (
                  <View style={styles.vibeTag}>
                    <Feather name="user-plus" size={11} color={colors.onBrandTertiary} />
                    <Text style={styles.vibeTxt}>Ramah newcomer</Text>
                  </View>
                ) : null}
                {activity.energy_level ? (
                  <View style={styles.vibeTag}>
                    <Feather name="activity" size={11} color={colors.onBrandTertiary} />
                    <Text style={styles.vibeTxt}>{`Energi ${energyLabel(activity.energy_level).toLowerCase()}`}</Text>
                  </View>
                ) : null}
                {activity.vibe_tags?.map((v, i) => (
                  <View key={`${v}-${i}`} style={styles.vibeTag}>
                    <Feather name="heart" size={11} color={colors.onBrandTertiary} />
                    <Text style={styles.vibeTxt}>{v}</Text>
                  </View>
                ))}
              </View>
              {activity.arrival_tip ? (
                <View style={{ marginTop: spacing.md }}>
                  <Text style={styles.smallLabel}>Tip kedatangan</Text>
                  <Text style={styles.body1}>{activity.arrival_tip}</Text>
                </View>
              ) : null}
            </View>
          ) : null}

          <View style={styles.card}>
            <Text style={styles.cardLabel}>Biaya</Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, flexWrap: "wrap" }}>
              <Text style={styles.price} numberOfLines={1}>
                {activity.payment_type === "FREE" ? "Gratis" : formatIDR(activity.price_amount)}
              </Text>
              <Text style={styles.priceSub}>{paymentLabel(activity.payment_type)}</Text>
            </View>
            {activity.payment_type === "PAY_UPFRONT" ? (
              <View style={{ marginTop: spacing.md }}>
                <SimulasiBadge label={`Simulasi pembayaran \u2014 belum aktif di beta`} />
              </View>
            ) : null}
            {activity.approval_mode === "REQUIRES_APPROVAL" ? (
              <View style={{ marginTop: spacing.sm, flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Feather name="user-check" size={13} color={colors.onSurfaceTertiary} />
                <Text style={styles.dimInline}>Host perlu menyetujui sebelum kamu masuk</Text>
              </View>
            ) : null}
          </View>

          {/* Host-only: pending request approvals */}
          {isHost && (activity.pending_requests?.length ?? 0) > 0 ? (
            <View style={styles.card}>
              <Text style={styles.cardLabel}>Permintaan menunggu approval</Text>
              {activity.pending_requests?.map((r) => (
                <PendingRow
                  key={r.profile_id}
                  profileId={r.profile_id}
                  joinedSolo={r.joined_solo}
                  onDecide={async (decision) => {
                    try {
                      await api.decideRequest(activity.id, r.profile_id, decision);
                      await load();
                    } catch {/* ignore */}
                  }}
                />
              ))}
            </View>
          ) : null}

          {(activity.participants?.length ?? 0) > 0 ? (
            <View style={styles.card}>
              <Text style={styles.cardLabel}>Peserta</Text>
              <View style={styles.partRow}>
                {activity.participants!.slice(0, 6).map((p) => (
                  <View key={p.id} style={styles.partAvatar}>
                    <Text style={styles.partInit}>{(p.display_name || "?").slice(0, 1).toUpperCase()}</Text>
                  </View>
                ))}
                {(activity.participants!.length > 6) ? (
                  <View style={[styles.partAvatar, { backgroundColor: colors.surfaceTertiary }]}>
                    <Text style={styles.partMore}>+{activity.participants!.length - 6}</Text>
                  </View>
                ) : null}
              </View>
            </View>
          ) : (alreadyJoined || isHost) ? null : (
            <View style={[styles.card, { alignItems: "center" }]}>
              <Text style={styles.dim}>Roster lengkap muncul setelah kamu jadi peserta.</Text>
            </View>
          )}

          {/* Post-event: attendance (host) + journal/review (peserta) */}
          {isPast ? (
            <>
              {isHost && (activity.attendance?.length ?? 0) > 0 ? (
                <View style={styles.card}>
                  <Text style={styles.cardLabel}>Tandai kehadiran peserta</Text>
                  {activity.attendance?.map((a) => (
                    <AttendanceRow
                      key={a.profile_id}
                      profileId={a.profile_id}
                      status={a.status}
                      onMark={async (s) => {
                        try {
                          await api.markAttendance(activity.id, a.profile_id, s);
                          await load();
                        } catch {/* ignore */}
                      }}
                    />
                  ))}
                </View>
              ) : null}

              {!isHost && alreadyJoined ? (
                <View style={styles.postRow}>
                  <Pressable
                    testID="open-journal"
                    style={[styles.postCta, activity.my_attendance !== "PRESENT" && { opacity: 0.5 }]}
                    disabled={activity.my_attendance !== "PRESENT"}
                    onPress={() => router.push(`/activity/${activity.id}/journal`)}
                  >
                    <Feather name="book" size={16} color={colors.brand} />
                    <Text style={styles.postCtaText}>Journal pribadi</Text>
                  </Pressable>
                </View>
              ) : null}

              {!isHost && alreadyJoined && activity.my_attendance !== "PRESENT" ? (
                <View style={styles.card}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Feather name="info" size={13} color={colors.onSurfaceTertiary} />
                    <Text style={styles.dimInline}>Host belum menandai kehadiranmu. Journal & review terbuka setelah ditandai hadir.</Text>
                  </View>
                </View>
              ) : null}
            </>
          ) : null}
        </View>
      </ScrollView>

      {/* Sticky bottom CTA */}
      <View style={[styles.ctaBar, { paddingBottom: insets.bottom + spacing.md }]}>
        <Pressable
          testID="join-button"
          onPress={onJoinPress}
          disabled={ctaDisabled || joining || leaving}
          style={[styles.cta, ctaVariant === "muted" && styles.ctaMuted, (ctaDisabled || joining || leaving) && { opacity: 0.55 }]}
        >
          {joining || leaving ? <ActivityIndicator color={colors.onBrandPrimary} /> : (
            <Text style={[styles.ctaText, ctaVariant === "muted" && styles.ctaTextMuted]} numberOfLines={1}>{ctaLabel}</Text>
          )}
        </Pressable>
      </View>

      {/* Solo question modal */}
      <Modal transparent visible={soloModal} animationType="fade" onRequestClose={() => setSoloModal(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setSoloModal(false)}>
          <Pressable style={styles.modalSheet} onPress={() => {}}>
            <Text style={styles.modalTitle}>Kamu datang sendiri?</Text>
            <Text style={styles.modalSub}>Pilihan ini tidak ditampilkan ke peserta lain.</Text>
            <View style={{ gap: spacing.sm, marginTop: spacing.md }}>
              <Pressable style={styles.choiceBtn} onPress={() => doJoin(true)} testID="solo-yes">
                <Feather name="user" size={16} color={colors.brand} />
                <Text style={styles.choiceText}>Iya, sendiri</Text>
              </Pressable>
              <Pressable style={styles.choiceBtn} onPress={() => doJoin(false)} testID="solo-no">
                <Feather name="users" size={16} color={colors.brand} />
                <Text style={styles.choiceText}>Bareng teman</Text>
              </Pressable>
              <Pressable style={styles.choiceBtnGhost} onPress={() => doJoin(null)} testID="solo-skip">
                <Text style={styles.choiceTextGhost}>Lewati</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <ResultModal result={resultModal} onClose={() => setResultModal(null)} />
    </View>
  );
}

function Section({ icon, title, subtitle }: { icon: keyof typeof Feather.glyphMap; title: string; subtitle?: string }) {
  return (
    <View style={styles.sectionRow}>
      <View style={styles.sectionIcon}><Feather name={icon} size={16} color={colors.brand} /></View>
      <View style={{ flex: 1 }}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {subtitle ? <Text style={styles.sectionSub}>{subtitle}</Text> : null}
      </View>
    </View>
  );
}

function PendingRow({ profileId, joinedSolo, onDecide }: { profileId: string; joinedSolo: boolean | null; onDecide: (d: "approve" | "reject") => Promise<void> }) {
  return (
    <View style={styles.pendingRow}>
      <View style={[styles.partAvatar, { backgroundColor: colors.brandTertiary }]}>
        <Text style={styles.partInit}>{profileId.slice(0, 1).toUpperCase()}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.body1}>{`Peserta \u00b7 ${profileId.slice(0, 6)}`}</Text>
        {joinedSolo === true ? <Text style={styles.dim}>Datang sendiri</Text> : joinedSolo === false ? <Text style={styles.dim}>Bareng teman</Text> : null}
      </View>
      <Pressable testID={`approve-${profileId}`} style={styles.approveBtn} onPress={() => onDecide("approve")}>
        <Feather name="check" size={14} color={colors.onSuccess} />
      </Pressable>
      <Pressable testID={`reject-${profileId}`} style={styles.rejectBtn} onPress={() => onDecide("reject")}>
        <Feather name="x" size={14} color={colors.onError} />
      </Pressable>
    </View>
  );
}

function AttendanceRow({ profileId, status, onMark }: { profileId: string; status: string | null; onMark: (s: "PRESENT" | "ABSENT" | "NO_SHOW") => Promise<void> }) {
  const opts: { s: "PRESENT" | "ABSENT" | "NO_SHOW"; label: string }[] = [
    { s: "PRESENT", label: "Hadir" }, { s: "ABSENT", label: "Tidak hadir" }, { s: "NO_SHOW", label: "No-show" },
  ];
  return (
    <View style={styles.pendingRow}>
      <View style={[styles.partAvatar, { backgroundColor: colors.brandSecondary }]}>
        <Text style={styles.partInit}>{profileId.slice(0, 1).toUpperCase()}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.body1}>{`Peserta \u00b7 ${profileId.slice(0, 6)}`}</Text>
        <Text style={styles.dim}>{status ? `Status: ${status}` : "Belum ditandai"}</Text>
      </View>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {opts.map((o) => (
          <Pressable
            key={o.s}
            testID={`attendance-${o.s}-${profileId}`}
            style={[styles.attChip, status === o.s && styles.attChipOn]}
            onPress={() => onMark(o.s)}
          >
            <Text style={[styles.attText, status === o.s && styles.attTextOn]}>{o.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function ResultModal({ result, onClose }: { result: JoinResult | null; onClose: () => void }) {
  if (!result) return null;
  const map: Record<JoinResult["status"], { icon: keyof typeof Feather.glyphMap; title: string; sub: string; color: string }> = {
    joined: { icon: "check-circle", title: "Berhasil bergabung!", sub: "Sampai ketemu di lokasi.", color: colors.success },
    pending_approval: { icon: "clock", title: "Menunggu approval host", sub: "Kamu akan diberi tahu saat disetujui.", color: colors.warning },
    already_joined: { icon: "info", title: "Kamu sudah ikut", sub: "Tidak perlu join dua kali.", color: colors.info },
    full: { icon: "x-circle", title: "Activity sudah penuh", sub: "Coba cari yang lain.", color: colors.error },
    past: { icon: "clock", title: "Activity sudah lewat", sub: "Jadwalnya udah berlalu.", color: colors.warning },
    host_self: { icon: "user", title: "Kamu host", sub: "Host tidak perlu join activity sendiri.", color: colors.info },
    not_found: { icon: "x-circle", title: "Tidak ditemukan", sub: "Activity tidak ada.", color: colors.error },
    error: { icon: "alert-triangle", title: "Gagal memproses", sub: "Coba lagi sebentar lagi.", color: colors.error },
  };
  const v = map[result.status];
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.modalBackdrop} onPress={onClose}>
        <Pressable style={styles.modalSheet} onPress={() => {}} testID={`join-result-${result.status}`}>
          <View style={[styles.resultIcon, { backgroundColor: v.color + "22" }]}>
            <Feather name={v.icon} size={28} color={v.color} />
          </View>
          <Text style={styles.modalTitle}>{v.title}</Text>
          <Text style={styles.modalSub}>{v.sub}</Text>
          <Pressable style={styles.modalConfirm} onPress={onClose}>
            <Text style={styles.modalConfirmText}>Oke</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.md, padding: spacing.lg },
  dim: { ...text.body, color: colors.onSurfaceTertiary, textAlign: "center" },
  retry: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: radius.pill, backgroundColor: colors.brandPrimary },
  retryText: { ...text.bodyMed, color: colors.onBrandPrimary },

  heroWrap: { height: 280, width: "100%", position: "relative" },
  hero: { width: "100%", height: "100%" },
  heroOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.18)" },
  iconBtn: { position: "absolute", width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(253,251,247,0.95)", alignItems: "center", justifyContent: "center" },

  body: { padding: spacing.lg, gap: spacing.lg },
  eyebrow: { ...text.smallMed, color: colors.brand, textTransform: "uppercase", letterSpacing: 0.6 },
  title: { fontFamily: "InstrumentSerif-Regular", fontSize: 32, color: colors.onSurface, lineHeight: 38, marginTop: spacing.xs },

  sectionRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  sectionIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.brandTertiary, alignItems: "center", justifyContent: "center" },
  sectionTitle: { ...text.bodyMed, color: colors.onSurface, fontSize: 15 },
  sectionSub: { ...text.small, color: colors.onSurfaceTertiary },

  soloRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, padding: spacing.md, backgroundColor: colors.brandTertiary, borderRadius: radius.md },
  soloText: { ...text.bodyMed, color: colors.onBrandTertiary, flex: 1, fontSize: 13 },

  card: { backgroundColor: colors.surfaceSecondary, borderRadius: radius.lg, padding: spacing.lg, borderWidth: 1, borderColor: colors.border, gap: spacing.sm },
  cardLabel: { ...text.label, color: colors.onSurfaceTertiary, textTransform: "uppercase", marginBottom: 2 },
  smallLabel: { ...text.label, color: colors.onSurfaceTertiary, textTransform: "uppercase", marginBottom: 4 },
  body1: { ...text.bodyLg, color: colors.onSurface, lineHeight: 22 },

  hostRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.brandTertiary, alignItems: "center", justifyContent: "center" },
  avatarTxt: { fontFamily: "InstrumentSerif-Regular", fontSize: 22, color: colors.brand },
  hostName: { ...text.bodyMed, color: colors.onSurface, fontSize: 15 },
  hostMeta: { ...text.small, color: colors.onSurfaceTertiary, marginTop: 2 },

  vibeRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  vibeTag: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: spacing.sm, paddingVertical: 4, backgroundColor: colors.brandTertiary, borderRadius: radius.pill },
  vibeTxt: { ...text.smallMed, color: colors.onBrandTertiary, fontSize: 11 },

  price: { ...text.h1, color: colors.onSurface, fontFamily: "PlusJakartaSans-SemiBold" },
  priceSub: { ...text.small, color: colors.onSurfaceTertiary },
  dimInline: { ...text.small, color: colors.onSurfaceTertiary, flex: 1 },

  partRow: { flexDirection: "row", gap: 6, marginTop: 4 },
  partAvatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.brandSecondary, alignItems: "center", justifyContent: "center" },
  partInit: { ...text.bodyMed, color: colors.onSurface, fontSize: 13 },
  partMore: { ...text.smallMed, color: colors.onSurfaceTertiary, fontSize: 11 },

  pendingRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.sm },
  approveBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.success, alignItems: "center", justifyContent: "center" },
  rejectBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.error, alignItems: "center", justifyContent: "center" },

  attChip: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSecondary },
  attChipOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  attText: { ...text.smallMed, color: colors.onSurface, fontSize: 11 },
  attTextOn: { color: colors.onBrandPrimary },

  postRow: { flexDirection: "row", gap: spacing.md },
  postCta: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, padding: spacing.md, backgroundColor: colors.brandTertiary, borderRadius: radius.md },
  postCtaText: { ...text.bodyMed, color: colors.brand },

  ctaBar: { position: "absolute", left: 0, right: 0, bottom: 0, padding: spacing.lg, backgroundColor: colors.surfaceSecondary, borderTopWidth: 1, borderTopColor: colors.divider },
  cta: { backgroundColor: colors.brandPrimary, paddingVertical: spacing.md + 2, borderRadius: radius.md, alignItems: "center" },
  ctaMuted: { backgroundColor: colors.surfaceTertiary },
  ctaText: { ...text.h2, color: colors.onBrandPrimary, fontFamily: "PlusJakartaSans-SemiBold" },
  ctaTextMuted: { color: colors.onSurfaceTertiary },

  modalBackdrop: { flex: 1, backgroundColor: "rgba(43,41,39,0.5)", alignItems: "center", justifyContent: "center", padding: spacing.lg },
  modalSheet: { backgroundColor: colors.surfaceSecondary, borderRadius: radius.lg, padding: spacing.xl, alignItems: "center", gap: spacing.md, width: "100%", maxWidth: 380 },
  resultIcon: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center" },
  modalTitle: { ...text.h1, color: colors.onSurface, textAlign: "center" },
  modalSub: { ...text.body, color: colors.onSurfaceTertiary, textAlign: "center" },
  modalConfirm: { width: "100%", backgroundColor: colors.brandPrimary, paddingVertical: spacing.md, borderRadius: radius.md, alignItems: "center", marginTop: spacing.sm },
  modalConfirmText: { ...text.bodyMed, color: colors.onBrandPrimary },

  choiceBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, paddingVertical: spacing.md + 2, borderRadius: radius.md, backgroundColor: colors.brandTertiary },
  choiceText: { ...text.bodyMed, color: colors.brand, fontFamily: "PlusJakartaSans-SemiBold" },
  choiceBtnGhost: { padding: spacing.sm, alignItems: "center" },
  choiceTextGhost: { ...text.body, color: colors.onSurfaceTertiary },
});
