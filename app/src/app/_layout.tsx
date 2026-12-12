import React, { useEffect, useState } from "react";
import { Stack, router } from "expo-router";
import { AccessibilityInfo, ActivityIndicator, Text, View } from "react-native";
import * as SplashScreen from "expo-splash-screen";
import { useFonts, Nunito_800ExtraBold } from "@expo-google-fonts/nunito";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { BeMeProvider, useBeMe, repository } from "../state/BeMeProvider";
import { Notifications } from "../adapters/notifications";
import { Companion, DoodleLine } from "../ui/Companion";
import { colors, shared } from "../ui/theme";
void SplashScreen.preventAutoHideAsync();
function Shell() {
  const state = useBeMe(),
    [intro, setIntro] = useState(true),
    [word, setWord] = useState("Becoming Me");
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (active && reduced) {
        setIntro(false);
        setWord("BeMe");
      }
    });
    const a = setTimeout(() => setWord("BeMe"), 350),
      b = setTimeout(() => setIntro(false), 750);
    return () => {
      active = false;
      clearTimeout(a);
      clearTimeout(b);
    };
  }, []);
  const refresh = state.refresh;
  useEffect(() => {
    if (!state.ready || intro) return;
    const handle = async (response: Notifications.NotificationResponse) => {
      if (response.actionIdentifier === "later") {
        await repository.savePreferences({
          ...(await repository.preferences()),
          snoozeUntil: new Date(Date.now() + 86400000).toISOString(),
        });
      } else {
        const route = response.notification.request.content.data?.route;
        router.push(route === "/story" ? "/story" : "/life");
      }
      await Notifications.clearLastNotificationResponseAsync();
      await refresh();
    };
    const sub = Notifications.addNotificationResponseReceivedListener(
      (r) => void handle(r).catch(() => undefined),
    );
    void Notifications.getLastNotificationResponseAsync().then((r) => {
      if (r) void handle(r).catch(() => undefined);
    });
    return () => sub.remove();
  }, [state.ready, intro, refresh]);
  if (!state.ready || intro)
    return (
      <View
        style={[
          shared.page,
          { alignItems: "center", justifyContent: "center", gap: 16 },
        ]}
      >
        <Companion size={210} />
        <Text style={[shared.title, { fontSize: 44 }]}>{word}</Text>
        <DoodleLine />
        {!state.ready && <ActivityIndicator color={colors.blue} />}{" "}
        {Boolean(state.error) && (
          <Text style={{ color: colors.red, padding: 24 }}>{state.error}</Text>
        )}
      </View>
    );
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.paper },
        headerTintColor: colors.ink,
        headerTitleStyle: { fontFamily: "Nunito_800ExtraBold" },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.paper },
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="onboarding" options={{ headerShown: false }} />
      <Stack.Screen
        name="settings"
        options={{ title: "Settings", presentation: "modal" }}
      />
      <Stack.Screen name="diagnostics" options={{ title: "Agent checks" }} />
      <Stack.Screen name="history" options={{ title: "Your conversations" }} />
      <Stack.Screen name="story" options={{ title: "Your story" }} />
      <Stack.Screen name="life" options={{ title: "Goals & habits" }} />
      <Stack.Screen name="graph" options={{ title: "Memory graph" }} />
      <Stack.Screen
        name="voice"
        options={{
          title: "Your voice",
          presentation: "modal",
          gestureEnabled: false,
        }}
      />
      <Stack.Screen name="source/[id]" options={{ title: "Original record" }} />
    </Stack>
  );
}
export default function Layout() {
  const [loaded, error] = useFonts({ Nunito_800ExtraBold });
  useEffect(() => {
    if (loaded || error) void SplashScreen.hideAsync();
  }, [loaded, error]);
  if (!loaded && !error) return null;
  return (
    <SafeAreaProvider>
      <BeMeProvider>
        <StatusBar style="dark" />
        <Shell />
      </BeMeProvider>
    </SafeAreaProvider>
  );
}
