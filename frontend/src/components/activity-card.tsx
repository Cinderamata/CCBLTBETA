import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { Activity } from "@/src/lib/api";
import { energyLabel, formatDateID, formatIDR, paymentLabel } from "@/src/lib/format";
import { colors, radius, spacing, text } from "@/src/theme/tokens";

type Props = {
  activity: Activity;
  onPress: () => void;
};

type SignalKind = "newcomer" | "solo" | "host" | "energy" | "vibe";

const SIGNAL_TONES: Record<SignalKind, { bg: string; fg: string }> = {
  // muted color per makna (lihat saran cofounder)
  newcomer: { bg: "#F4E3DF", fg: "#8A3D2D" },         // soft terracotta
  solo:     { bg: "#FBEAD3", fg: "#7E5512" },         // warm amber
  host:     { bg: "#E1ECDE", fg: "#3B5C44" },         // soft sage
  energy:   { bg: "#E7E3F2", fg: "#564B7C" },         // muted lavender
  vibe:     { bg: "#EFE4DA", fg: "#7A5A3E" },         // warm taupe
};

/**
 * Activity Card — hard signal budget 4 (sesuai DNA CircleUp).
 * Sinyal dipilih berdasarkan data yang TERSEDIA:
 *   1. solo (X datang sendiri, jika solo_count >= 2)
 *   2. newcomer (kalau is_newcomer_friendly)
 *   3. host (hosted_count atau Host baru)
 *   4. energy (Energi: X) -- vibe tidak ditampilkan kalau mirip energy.
 */
export function ActivityCard({ activity, onPress }: Props) {
  const date = formatDateID(activity.starts_at);

  const signals: { kind: SignalKind; icon: keyof typeof Feather.glyphMap; label: string }[] = [];

  const solo = activity.solo_count ?? 0;
  if (solo >= 2) signals.push({ kind: "solo", icon: "user", label: `${solo} datang sendiri` });
  if (activity.is_newcomer_friendly) signals.push({ kind: "newcomer", icon: "user-plus", label: "Ramah newcomer" });

  const hosted = activity.host?.hosted_count ?? 0;
  if (hosted >= 3) signals.push({ kind: "host", icon: "shield", label: `Sudah host ${hosted} sesi` });
  else if (activity.host?.is_newcomer) signals.push({ kind: "host", icon: "compass", label: "Host baru" });

  const eLabel = energyLabel(activity.energy_level);
  const firstVibe = activity.vibe_tags?.[0];
  const overlap = firstVibe && eLabel && firstVibe.toLowerCase() === eLabel.toLowerCase();
  if (eLabel) signals.push({ kind: "energy", icon: "activity", label: `Energi: ${eLabel}` });
  else if (firstVibe && !overlap) signals.push({ kind: "vibe", icon: "heart", label: firstVibe });

  const trimmed = signals.slice(0, 4);

  const seatsLeft = (activity.capacity ?? 0) - (activity.participant_count ?? 0);
  const seatsLabel = activity.is_full ? "Penuh" : `${seatsLeft} tempat tersedia`;

  return (
    <Pressable
      testID={`activity-card-${activity.id}`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      android_ripple={{ color: "rgba(194,94,74,0.08)", borderless: false }}
    >
      {activity.hero_image_url ? (
        <View style={styles.heroWrap}>
          <Image source={{ uri: activity.hero_image_url }} style={styles.hero} contentFit="cover" transition={200} />
          <View style={styles.heroOverlay} />
          <View style={styles.heroBadge}>
            <Text style={styles.heroBadgeText}>
              {`${date.day.toUpperCase()} ${date.date} \u00b7 ${date.time}`}
            </Text>
          </View>
        </View>
      ) : null}

      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={2}>{activity.title}</Text>
          <Feather name="chevron-right" size={18} color={colors.onSurfaceTertiary} style={{ marginTop: 2 }} />
        </View>

        <View style={styles.metaRow}>
          <Feather name="map-pin" size={13} color={colors.onSurfaceTertiary} />
          <Text style={styles.meta} numberOfLines={1}>{activity.location}</Text>
        </View>

        {trimmed.length > 0 ? (
          <View style={styles.signals}>
            {trimmed.map((s, idx) => {
              const tone = SIGNAL_TONES[s.kind];
              return (
                <View key={`${s.label}-${idx}`} style={[styles.signal, { backgroundColor: tone.bg }]}>
                  <Feather name={s.icon} size={11} color={tone.fg} />
                  <Text style={[styles.signalText, { color: tone.fg }]} numberOfLines={1}>{s.label}</Text>
                </View>
              );
            })}
          </View>
        ) : null}

        <View style={styles.footer}>
          <View style={styles.priceCol}>
            <Text style={styles.price} numberOfLines={1} testID={`activity-price-${activity.id}`}>
              {activity.payment_type === "FREE" ? "Gratis" : formatIDR(activity.price_amount)}
            </Text>
            <Text style={styles.priceSub} numberOfLines={1}>{paymentLabel(activity.payment_type)}</Text>
          </View>
          <View style={[styles.seats, activity.is_full && styles.seatsFull]}>
            <Feather name={activity.is_full ? "x-circle" : "users"} size={12} color={activity.is_full ? colors.onError : colors.onSurface} />
            <Text style={[styles.seatsText, activity.is_full && { color: colors.onError }]} numberOfLines={1}>
              {seatsLabel}
            </Text>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.lg,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardPressed: { opacity: 0.86, transform: [{ scale: 0.995 }] },

  heroWrap: { height: 160, width: "100%", position: "relative" },
  hero: { width: "100%", height: "100%" },
  heroOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.12)" },
  heroBadge: {
    position: "absolute",
    left: spacing.md,
    bottom: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: "rgba(253,251,247,0.92)",
  },
  heroBadgeText: { ...text.smallMed, color: colors.onSurface, letterSpacing: 0.4 },

  body: { padding: spacing.lg, gap: spacing.sm },
  titleRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  title: { ...text.h2, color: colors.onSurface, fontFamily: "PlusJakartaSans-SemiBold", flex: 1 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  meta: { ...text.small, color: colors.onSurfaceTertiary, flex: 1 },

  signals: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs, marginTop: spacing.xs },
  signal: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.pill,
    maxWidth: 200,
  },
  signalText: { ...text.smallMed, fontSize: 11 },

  footer: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.sm,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  priceCol: { flex: 1, minWidth: 0 },
  price: { ...text.h2, color: colors.onSurface, fontFamily: "PlusJakartaSans-SemiBold" },
  priceSub: { ...text.small, color: colors.onSurfaceTertiary },

  seats: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    backgroundColor: colors.surfaceTertiary,
    borderRadius: radius.pill,
    flexShrink: 0,
  },
  seatsFull: { backgroundColor: colors.error },
  seatsText: { ...text.smallMed, color: colors.onSurface },
});
