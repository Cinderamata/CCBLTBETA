import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { api } from "@/src/lib/api";
import { colors, radius, spacing, text } from "@/src/theme/tokens";

const EMOJI_CHOICES = ["\u{1F60C}", "\u{1F60A}", "\u{1F917}", "\u{1F914}", "\u{1F62A}", "\u{1F31F}", "\u{1FAE0}", "\u{1F525}"];

export default function Journal() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [emoji, setEmoji] = useState<string>("");
  const [word, setWord] = useState("");
  const [wantAgain, setWantAgain] = useState(true);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    api.getJournal(String(id)).then((j) => {
      if (j) {
        setEmoji(j.emoji);
        setWord(j.word);
        setWantAgain(j.want_again);
      }
    }).catch(() => undefined);
  }, [id]);

  async function onSubmit() {
    if (busy) return;
    setErr(null);
    if (!emoji) return setErr("Pilih satu emoji yang paling pas.");
    if (!word.trim()) return setErr("Tulis satu kata bebas.");
    setBusy(true);
    try {
      await api.submitJournal(String(id), { emoji, word: word.trim(), want_again: wantAgain });
      setDone(true);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
        <View style={styles.doneWrap}>
          <View style={styles.doneEmoji}><Text style={{ fontSize: 56 }}>{emoji}</Text></View>
          <Text style={styles.doneTitle}>Tersimpan.</Text>
          <Text style={styles.doneSub}>Catatan kecil ini hanya untukmu.</Text>
          <Pressable style={styles.cta} onPress={() => router.back()} testID="journal-back">
            <Text style={styles.ctaText}>Kembali</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Pressable testID="journal-close" onPress={() => router.back()} style={styles.iconBtn}>
          <Feather name="x" size={20} color={colors.onSurface} />
        </Pressable>
      </View>

      <View style={styles.body}>
        <Text style={styles.eyebrow}>Refleksi singkat</Text>
        <Text style={styles.title}>Bagaimana rasanya?</Text>

        <View style={styles.emojiGrid}>
          {EMOJI_CHOICES.map((e) => {
            const on = emoji === e;
            return (
              <Pressable
                key={e}
                testID={`journal-emoji-${e}`}
                onPress={() => setEmoji(e)}
                style={[styles.emoji, on && styles.emojiOn]}
              >
                <Text style={styles.emojiTxt}>{e}</Text>
              </Pressable>
            );
          })}
        </View>

        <View style={{ gap: spacing.xs }}>
          <Text style={styles.label}>Satu kata yang menggambarkannya</Text>
          <TextInput
            testID="journal-word"
            style={styles.input}
            placeholder="Hangat, lega, asing, ..."
            placeholderTextColor={colors.mutedSoft}
            value={word}
            onChangeText={setWord}
            maxLength={40}
          />
        </View>

        <View style={styles.toggleRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.toggleTitle}>Mau ulang seperti ini lagi?</Text>
            <Text style={styles.toggleSub}>Jawaban ini tidak ditampilkan ke orang lain.</Text>
          </View>
          <Switch
            testID="journal-toggle"
            value={wantAgain}
            onValueChange={setWantAgain}
            trackColor={{ true: colors.brand, false: colors.border }}
            thumbColor={colors.surfaceSecondary}
          />
        </View>

        {err ? <Text style={styles.err}>{err}</Text> : null}

        <Pressable testID="journal-submit" onPress={onSubmit} disabled={busy} style={[styles.cta, busy && { opacity: 0.6 }]}>
          {busy ? <ActivityIndicator color={colors.onBrandPrimary} /> : <Text style={styles.ctaText}>Simpan</Text>}
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  header: { padding: spacing.lg },
  iconBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceTertiary },
  body: { flex: 1, padding: spacing.xl, gap: spacing.xl },
  eyebrow: { ...text.smallMed, color: colors.brand, textTransform: "uppercase", letterSpacing: 0.6 },
  title: { fontFamily: "InstrumentSerif-Regular", fontSize: 40, color: colors.onSurface, lineHeight: 46 },

  emojiGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  emoji: { width: 64, height: 64, borderRadius: radius.md, alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border },
  emojiOn: { borderColor: colors.brand, backgroundColor: colors.brandTertiary },
  emojiTxt: { fontSize: 30, lineHeight: 36 },

  label: { ...text.label, color: colors.onSurfaceTertiary, textTransform: "uppercase" },
  input: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.md, ...text.bodyLg, color: colors.onSurface },

  toggleRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.lg, borderRadius: radius.md, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border },
  toggleTitle: { ...text.bodyMed, color: colors.onSurface },
  toggleSub: { ...text.small, color: colors.onSurfaceTertiary, marginTop: 2 },

  err: { ...text.body, color: colors.error },

  cta: { backgroundColor: colors.brandPrimary, paddingVertical: spacing.md + 2, borderRadius: radius.md, alignItems: "center", marginTop: "auto" },
  ctaText: { ...text.h2, color: colors.onBrandPrimary, fontFamily: "PlusJakartaSans-SemiBold" },

  doneWrap: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.xl, gap: spacing.lg },
  doneEmoji: { width: 96, height: 96, borderRadius: 48, backgroundColor: colors.brandTertiary, alignItems: "center", justifyContent: "center" },
  doneTitle: { fontFamily: "InstrumentSerif-Regular", fontSize: 40, color: colors.onSurface },
  doneSub: { ...text.bodyLg, color: colors.onSurfaceTertiary, textAlign: "center" },
});
