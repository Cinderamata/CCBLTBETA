import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { Tabs } from "expo-router";
import { Platform, Pressable, StyleSheet, View } from "react-native";

import { colors, radius, spacing } from "@/src/theme/tokens";

function TabBarIcon({ name, focused }: { name: keyof typeof Feather.glyphMap; focused: boolean }) {
  return (
    <Feather
      name={name}
      size={focused ? 22 : 20}
      color={focused ? colors.brand : colors.muted}
    />
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: true,
        tabBarStyle: styles.tabBar,
        tabBarActiveTintColor: colors.brand,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontFamily: "PlusJakartaSans-Medium", fontSize: 11 },
        tabBarItemStyle: { paddingTop: 4 },
        tabBarButton: (props) => (
          <Pressable
            {...(props as any)}
            android_ripple={null}
            onPress={(e) => {
              if (Platform.OS !== "web") Haptics.selectionAsync();
              props.onPress?.(e);
            }}
          />
        ),
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Beranda",
          tabBarIcon: ({ focused }) => <TabBarIcon name="home" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="my"
        options={{
          title: "Aktivitas",
          tabBarIcon: ({ focused }) => <TabBarIcon name="bookmark" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="create"
        options={{
          title: "Buat",
          tabBarIcon: ({ focused }) => (
            <View style={styles.fab}>
              <Feather name="plus" size={22} color={colors.onBrandPrimary} />
            </View>
          ),
          tabBarLabelStyle: { display: "none" } as any,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Profil",
          tabBarIcon: ({ focused }) => <TabBarIcon name="user" focused={focused} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: colors.surfaceSecondary,
    borderTopColor: colors.border,
    height: 72,
    paddingBottom: 12,
    paddingTop: 8,
  },
  fab: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -spacing.sm,
    shadowColor: colors.brandPrimary,
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
});
