import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  ScrollView,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { life, useBeMe } from "../state/BeMeProvider";
import { Companion, DoodleLine } from "../ui/Companion";
import { Composer } from "../ui/Composer";
import { FeatureCard } from "../ui/FeatureCard";
import { Button, IconButton, showError } from "../ui/Controls";
import { colors, shared } from "../ui/theme";
import type { Message } from "../domain/types";
export default function Chat() {
  const state = useBeMe(),
    [menu, setMenu] = useState(false);
  const list = useRef<FlatList<Message>>(null);
  useEffect(() => {
    if (state.ready && ["new", "connection"].includes(state.onboarding))
      router.replace("/onboarding");
  }, [state.ready, state.onboarding]);
  const intro = state.onboarding === "chat",
    profileProposal = state.featureRecords.find(
      (r) => r.kind === "Profile" && r.data.state === "proposed",
    );
  const open = (
    path:
      "/history" | "/graph" | "/story" | "/life" | "/settings" | "/onboarding",
  ) => {
    setMenu(false);
    router.push(path);
  };
  const render = ({ item }: { item: Message }) => (
    <View
      style={[
        styles.bubble,
        item.data.role === "user" ? styles.user : styles.assistant,
      ]}
    >
      <Text selectable style={shared.body}>
        {item.text || "Attachment"}
      </Text>
      <View style={shared.row}>
        <Text style={shared.muted}>
          {item.synthetic ? "Sample · " : ""}
          {new Date(item.recordedAt).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          })}
          {item.data.inputMethod === "voice" ? " · Voice" : ""}
          {item.sharing === "local" ? " · Phone only" : ""}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open original message and sources"
          onPress={() =>
            router.push({ pathname: "/source/[id]", params: { id: item.id } })
          }
          style={{ paddingVertical: 12, paddingLeft: 16 }}
        >
          <Text style={styles.link}>Details</Text>
        </Pressable>
      </View>
      {!state.busy &&
        item.data.role === "user" &&
        item.data.processing !== "completed" && (
          <Pressable
            disabled={state.busy}
            onPress={() => void state.retry(item)}
          >
            <Text style={styles.link}>Saved · retry response</Text>
          </Pressable>
        )}
    </View>
  );
  return (
    <SafeAreaView style={shared.page} edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.brand}>
              {intro ? "Getting to know you" : "BeMe"}
            </Text>
            <DoodleLine />
            {intro && (
              <Text style={shared.muted}>A first hello · about 2 minutes</Text>
            )}
          </View>
          {state.conversationId && !intro && (
            <IconButton
              name="edit-3"
              label="Start new conversation"
              disabled={state.busy}
              onPress={() => void state.newConversation().catch(showError)}
            />
          )}
          <IconButton
            name="menu"
            label="Open menu"
            onPress={() => setMenu(true)}
          />
        </View>
        {!state.ready ? (
          <ActivityIndicator color={colors.blue} />
        ) : state.messages.length === 0 && !intro ? (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={styles.welcome}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.greeting}>
              {state.profile?.text
                ? `Hey, ${state.profile.text}.`
                : "Hey, you."}
              {"\n"}Come as you are.
            </Text>
            <Companion size={250} />
            <Text style={[shared.body, { textAlign: "center" }]}>
              Big thoughts. Small things.{"\n"}All welcome.
            </Text>
            <DoodleLine />
            {!state.hasKey && (
              <Pressable onPress={() => open("/settings")}>
                <Text style={styles.link}>Connect BeMe to begin →</Text>
              </Pressable>
            )}
          </ScrollView>
        ) : (
          <FlatList
            ref={list}
            data={state.messages}
            keyExtractor={(m) => m.id}
            renderItem={render}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 24 }}
            onContentSizeChange={() =>
              list.current?.scrollToEnd({ animated: true })
            }
            ListFooterComponent={
              <>
                {state.busy && (
                  <View style={{ alignItems: "center" }}>
                    <Companion size={80} mood="thinking" />
                    <Text style={shared.muted}>{state.status}</Text>
                  </View>
                )}
                {intro && profileProposal && (
                  <View style={styles.summary}>
                    <Text style={shared.title}>What I understood</Text>
                    <Text style={shared.body}>{profileProposal.text}</Text>
                    <Text style={shared.muted}>
                      A starting point. We’ll learn as we go.
                    </Text>
                    <Button
                      title="That’s right. Let’s begin"
                      disabled={state.busy}
                      onPress={() =>
                        void life
                          .accept(profileProposal.id, "confirmed")
                          .then(state.finishOnboarding)
                          .catch(showError)
                      }
                    />
                    <Button
                      title="Change something"
                      secondary
                      onPress={() =>
                        void state
                          .send(
                            "I would like to correct the profile you proposed. Ask me what I would change.",
                          )
                          .catch(showError)
                      }
                    />
                  </View>
                )}
                {state.featureRecords
                  .filter(
                    (r) =>
                      r.data.state === "proposed" &&
                      (!intro || r.kind !== "Profile") &&
                      r.sourceIds.some((id) =>
                        state.messages.some((m) => m.id === id),
                      ),
                  )
                  .slice(0, 6)
                  .map((r) => (
                    <FeatureCard key={r.id} record={r} />
                  ))}
                {intro && (
                  <Button
                    title="Finish for now"
                    secondary
                    disabled={state.busy}
                    onPress={() =>
                      void state.finishOnboarding().catch(showError)
                    }
                  />
                )}
              </>
            }
          />
        )}
        {Boolean(state.error) && (
          <Pressable onPress={() => open("/settings")}>
            <Text
              accessibilityLiveRegion="polite"
              style={{
                paddingHorizontal: 20,
                paddingVertical: 8,
                color: colors.red,
              }}
            >
              {state.error}
            </Text>
          </Pressable>
        )}
        <Composer />
        <Text style={[shared.muted, { textAlign: "center", paddingBottom: 6 }]}>
          {intro
            ? "Speak or type. Either is fine."
            : state.messages.length
              ? "Your words, your pace."
              : "Type a little. Or say it all."}
        </Text>
        <Modal
          visible={menu}
          transparent
          animationType="slide"
          onRequestClose={() => setMenu(false)}
        >
          <Pressable style={styles.scrim} onPress={() => setMenu(false)}>
            <Pressable style={styles.menu} onPress={() => {}}>
              <View style={shared.row}>
                <Text style={shared.title}>Your little corner</Text>
                <IconButton
                  name="x"
                  label="Close menu"
                  onPress={() => setMenu(false)}
                />
              </View>
              {[
                ["Conversations", "/history"],
                ["Your story & reviews", "/story"],
                ["Goals, habits & rewards", "/life"],
                ["Memory graph", "/graph"],
                ["Settings", "/settings"],
              ].map(([label, path]) => (
                <Pressable
                  key={path}
                  style={styles.menuRow}
                  onPress={() => open(path as Parameters<typeof open>[0])}
                >
                  <Text style={shared.body}>{label}</Text>
                  <Text style={styles.link}>→</Text>
                </Pressable>
              ))}
              <Button
                title="A fresh conversation"
                disabled={state.busy}
                onPress={() => {
                  setMenu(false);
                  void state.newConversation().catch(showError);
                }}
              />
              <Text style={shared.muted}>BeMe · Becoming Me</Text>
            </Pressable>
          </Pressable>
        </Modal>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 22,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
  },
  brand: { fontFamily: "Nunito_800ExtraBold", fontSize: 27, color: colors.ink },
  welcome: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  greeting: {
    fontSize: 36,
    lineHeight: 44,
    fontFamily: "Nunito_800ExtraBold",
    color: colors.ink,
    alignSelf: "stretch",
  },
  bubble: { padding: 16, borderRadius: 22, maxWidth: "95%", gap: 5 },
  user: {
    alignSelf: "flex-end",
    backgroundColor: "#E6E4FF",
    borderBottomRightRadius: 5,
  },
  assistant: {
    alignSelf: "flex-start",
    backgroundColor: "#F5EFE5",
    borderBottomLeftRadius: 5,
  },
  link: { color: colors.blue, fontWeight: "600", fontSize: 14 },
  summary: {
    backgroundColor: colors.butter,
    padding: 20,
    borderRadius: 24,
    gap: 14,
    marginTop: 20,
  },
  scrim: { flex: 1, backgroundColor: "#25232B66", justifyContent: "flex-end" },
  menu: {
    backgroundColor: colors.paper,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    padding: 24,
    paddingBottom: 40,
    gap: 16,
  },
  menuRow: {
    minHeight: 52,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
});
