import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { Manrope_300Light } from "@expo-google-fonts/manrope/300Light";
import { Manrope_600SemiBold } from "@expo-google-fonts/manrope/600SemiBold";
import { Manrope_700Bold } from "@expo-google-fonts/manrope/700Bold";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { colors, fonts } from "../lib/theme";

export default function RootLayout() {
  const [loaded, error] = useFonts({
    Inter_400Regular,
    Inter_600SemiBold,
    Manrope_300Light,
    Manrope_600SemiBold,
    Manrope_700Bold,
  });
  // A font that fails to load falls back to the system face.
  if (!loaded && !error) return null;
  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.graphite },
          headerTintColor: colors.paper,
          headerTitleStyle: { fontFamily: fonts.display },
          contentStyle: { backgroundColor: colors.pearl },
          headerBackButtonDisplayMode: "minimal",
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="used-evs/[slug]" options={{ title: "Used EV" }} />
        <Stack.Screen name="evs/[brand]/[model]" options={{ title: "Model" }} />
        <Stack.Screen name="variants/[id]" options={{ title: "Variant" }} />
        <Stack.Screen
          name="accessories/[slug]"
          options={{ title: "Accessory" }}
        />
        <Stack.Screen name="news/[slug]" options={{ title: "Article" }} />
        <Stack.Screen
          name="calculator"
          options={{ title: "Savings calculator" }}
        />
      </Stack>
    </>
  );
}
