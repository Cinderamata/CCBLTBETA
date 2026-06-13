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

export default function SignIn() {
  const router = useRouter();
  const { signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function onSubmit() {
    if (busy) return;
    setErr(null);
    setBusy(true);
    const { error } = await signIn(email, password);
    setBusy(false);
    if (error) setErr(error);
    else router.replace("/(tabs)");
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Text style={styles.brand}>CircleUp</Text>
            <Text style={styles.tag}>Aktivitas yang terasa hangat,{"\n"}tanpa harus berusaha keras.</Text>
          </View>

          <View style={styles.form}>
            <View>
              <Text style={styles.label}>Email</Text>
              <TextInput
                testID="auth-email-input"
                style={styles.input}
                autoCapitalize="none"
                autoComplete="email"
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
              <Text style={styles.ctaText}>{busy ? "Memproses..." : "Masuk"}</Text>
            </Pressable>

            <View style={styles.alt}>
              <Text style={styles.altText}>Belum punya akun?</Text>
              <Link href="/(auth)/sign-up" asChild>
                <Pressable testID="auth-switch-signup">
                  <Text style={styles.altLink}>Daftar</Text>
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
  header: { marginBottom: spacing.xxl },
  brand: { fontFamily: "InstrumentSerif-Regular", fontSize: 44, color: colors.brand, marginBottom: spacing.md },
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
