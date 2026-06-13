import { Feather } from "@expo/vector-icons";
import { Link, useRouter } from "expo-router";
import { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAuth } from "@/src/lib/auth";
import { colors, radius, spacing, text } from "@/src/theme/tokens";

export default function SignUp() {
  const router = useRouter();
  const { signUp, signIn } = useAuth();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function onSubmit() {
    if (busy) return;
    setErr(null);
    if (displayName.trim().length < 2) {
      setErr("Tulis namamu (min. 2 karakter)");
      return;
    }
    if (password.length < 6) {
      setErr("Kata sandi minimal 6 karakter");
      return;
    }
    setBusy(true);
    const { error } = await signUp(email, password, displayName);
    if (error) {
      setBusy(false);
      setErr(error);
      return;
    }
    // sign-in setelah daftar
    const r = await signIn(email, password);
    setBusy(false);
    if (r.error) {
      router.replace("/(auth)/sign-in");
    } else {
      router.replace("/(tabs)");
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Text style={styles.brand}>Halo,{"\n"}senang ketemu.</Text>
            <Text style={styles.tag}>Buat akun gratis untuk mulai gabung aktivitas.</Text>
          </View>

          <View style={styles.form}>
            <View>
              <Text style={styles.label}>Nama panggilan</Text>
              <TextInput
                testID="auth-name-input"
                style={styles.input}
                placeholder="Mis. Dimas"
                placeholderTextColor={colors.mutedSoft}
                value={displayName}
                onChangeText={setDisplayName}
              />
            </View>
            <View>
              <Text style={styles.label}>Email</Text>
              <TextInput
                testID="auth-email-input"
                style={styles.input}
                autoCapitalize="none"
                keyboardType="email-address"
                placeholder="kamu@email.com"
                placeholderTextColor={colors.mutedSoft}
                value={email}
                onChangeText={setEmail}
              />
            </View>
            <View>
              <Text style={styles.label}>Kata sandi</Text>
              <TextInput
                testID="auth-password-input"
                style={styles.input}
                secureTextEntry
                autoCapitalize="none"
                placeholder="Minimal 6 karakter"
                placeholderTextColor={colors.mutedSoft}
                value={password}
                onChangeText={setPassword}
              />
            </View>

            {err ? (
              <View style={styles.errorBox} testID="auth-error">
                <Feather name="alert-triangle" size={14} color={colors.error} />
                <Text style={styles.errorText}>{err}</Text>
              </View>
            ) : null}

            <Pressable
              testID="auth-submit-button"
              style={[styles.cta, busy && { opacity: 0.6 }]}
              onPress={onSubmit}
              disabled={busy}
            >
              <Text style={styles.ctaText}>{busy ? "Memproses..." : "Daftar"}</Text>
            </Pressable>

            <View style={styles.alt}>
              <Text style={styles.altText}>Sudah punya akun?</Text>
              <Link href="/(auth)/sign-in" asChild>
                <Pressable testID="auth-switch-signin">
                  <Text style={styles.altLink}>Masuk</Text>
                </Pressable>
              </Link>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  scroll: { padding: spacing.xl, flexGrow: 1, justifyContent: "center" },
  header: { marginBottom: spacing.xl },
  brand: { fontFamily: "InstrumentSerif-Regular", fontSize: 36, color: colors.onSurface, marginBottom: spacing.sm, lineHeight: 42 },
  tag: { ...text.bodyLg, color: colors.onSurfaceTertiary },
  form: { gap: spacing.lg },
  label: { ...text.label, color: colors.onSurfaceTertiary, marginBottom: spacing.xs, textTransform: "uppercase" },
  input: {
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    ...text.bodyLg,
    color: colors.onSurface,
  },
  cta: {
    backgroundColor: colors.brandPrimary,
    borderRadius: radius.md,
    paddingVertical: spacing.md + 2,
    alignItems: "center",
    marginTop: spacing.sm,
  },
  ctaText: { ...text.h2, color: colors.onBrandPrimary, fontFamily: "PlusJakartaSans-SemiBold" },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: "#FAEDED",
    padding: spacing.md,
    borderRadius: radius.md,
  },
  errorText: { ...text.body, color: colors.error, flex: 1 },
  alt: { flexDirection: "row", justifyContent: "center", gap: spacing.xs, marginTop: spacing.sm },
  altText: { ...text.body, color: colors.onSurfaceTertiary },
  altLink: { ...text.bodyMed, color: colors.brand },
});
