import Ionicons from "@expo/vector-icons/Ionicons";
import { Tabs } from "expo-router";
import type { ComponentProps } from "react";
import { colors, fonts } from "../../lib/theme";

const tabs: [string, string, ComponentProps<typeof Ionicons>["name"]][] = [
  ["index", "Home", "home-outline"],
  ["used", "Used EVs", "car-outline"],
  ["evs", "New EVs", "flash-outline"],
  ["shop", "Accessories", "bag-outline"],
  ["news", "News", "newspaper-outline"],
];

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.graphite },
        headerTintColor: colors.paper,
        headerTitleStyle: { fontFamily: fonts.display },
        tabBarActiveTintColor: colors.ink,
        tabBarInactiveTintColor: colors.secondary,
        sceneStyle: { backgroundColor: colors.pearl },
      }}
    >
      {tabs.map(([name, title, icon]) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title,
            headerTitle: name === "index" ? "EVONE" : title,
            tabBarIcon: ({ color, size }) => (
              <Ionicons name={icon} color={color as string} size={size} />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
