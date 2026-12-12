import React, { useState } from "react";
import {
  Alert,
  Linking,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { router } from "expo-router";
import { useBeMe } from "../state/BeMeProvider";
import { discoverModels, type ModelInfo } from "../adapters/openrouter";
import { selectedModel } from "../domain/types";
import { notificationPermission } from "../adapters/notifications";
import { Button, Note, showError } from "../ui/Controls";
import { colors, shared } from "../ui/theme";
export default function Settings() {
  const state = useBeMe(),
    [prefs, setPrefs] = useState(state.preferences),
    [key, setKey] = useState(""),
    [visible, setVisible] = useState(false),
    [model, setModel] = useState(selectedModel(state.preferences)),
    [models, setModels] = useState<ModelInfo[]>([]),
    [info, setInfo] = useState<ModelInfo>(),
    [status, setStatus] = useState(""),
    [saving, setSaving] = useState(false);
  const verify = async () => {
    setStatus("Checking OpenRouter…");
    try {
      const catalogue = await discoverModels();
      setModels(catalogue);
      const current = catalogue.find((m) => m.id === model.trim());
      if (!current)
        throw new Error(
          "Exact model ID not found. Search below or paste another ID.",
        );
      setInfo(current);
      setPrefs((p) => ({
        ...p,
        contextTokens: Math.min(current.context_length ?? 32000, 200000),
      }));
      setStatus(
        current.supported_parameters.includes("tools")
          ? "Tool calling listed. Formats, endpoint availability and key still need a live request."
          : "This model does not advertise tools. Choose one with tool calling for the BeMe agent.",
      );
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Catalogue unavailable.");
    }
  };
  const save = async () => {
    setSaving(true);
    try {
      if (!model.trim()) throw new Error("Choose a model.");
      if (
        info?.id === model.trim() &&
        !info.supported_parameters.includes("tools")
      )
        throw new Error("BeMe needs a model with tool calling.");
      await state.saveSettings(
        {
          ...prefs,
          model: model.trim(),
          modelA: model.trim(),
          modelB: "",
          selected: "A",
        },
        key,
      );
      setKey("");
      router.back();
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  };
  const toggle = (field: string, label: string, detail?: string) => (
    <View style={{ gap: 6 }}>
      <View style={shared.row}>
        <Text style={[shared.body, { flex: 1 }]}>{label}</Text>
        <Switch
          accessibilityLabel={label}
          value={Boolean(prefs[field])}
          onValueChange={(v) => setPrefs((p) => ({ ...p, [field]: v }))}
        />
      </View>
      {detail && <Text style={shared.muted}>{detail}</Text>}
    </View>
  );
  return (
    <ScrollView
      style={shared.page}
      contentContainerStyle={{ padding: 22, paddingBottom: 60, gap: 22 }}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={shared.title}>Your connection, kept simple.</Text>
      <Button
        title="My details & first conversation"
        secondary
        onPress={() => router.push("/onboarding")}
      />
      <Note color={colors.butter}>
        <Text style={[shared.body, { fontWeight: "700" }]}>
          OpenRouter API key
        </Text>
        <TextInput
          accessibilityLabel="OpenRouter API key"
          secureTextEntry={!visible}
          value={key}
          onChangeText={setKey}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder={
            state.hasKey
              ? "Key saved · enter to replace"
              : "Paste your key privately"
          }
          style={shared.input}
        />
        <Button
          title={visible ? "Hide key" : "Show entered key"}
          secondary
          onPress={() => setVisible((v) => !v)}
        />
        <Text style={shared.muted}>
          Saved in secure key storage, never in chat or prompts.
        </Text>
        <Button
          title="Get an OpenRouter key"
          secondary
          onPress={() =>
            void Linking.openURL("https://openrouter.ai/settings/keys")
          }
        />
        {state.hasKey && (
          <Button
            title="Remove saved key"
            secondary
            onPress={() =>
              Alert.alert(
                "Remove key?",
                "Your journal remains on this phone.",
                [
                  { text: "Cancel" },
                  {
                    text: "Remove",
                    onPress: () => void state.deleteKey().catch(showError),
                  },
                ],
              )
            }
          />
        )}
      </Note>
      <View style={shared.section}>
        <Text style={shared.title}>One model for BeMe</Text>
        <TextInput
          accessibilityLabel="Selected OpenRouter model ID"
          value={model}
          onChangeText={(v) => {
            setModel(v);
            setInfo(undefined);
          }}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="Search or paste a model ID"
          style={shared.input}
        />
        <Button
          title="Check model capabilities"
          secondary
          onPress={() => void verify()}
        />
        {Boolean(status) && <Text style={shared.muted}>{status}</Text>}
        {info && (
          <Note>
            <Text style={shared.body}>{info.name}</Text>
            <Text style={shared.muted}>
              Inputs:{" "}
              {(info.architecture?.input_modalities ?? ["text"]).join(", ")}
              {info.context_length
                ? ` · ${info.context_length.toLocaleString()} context tokens`
                : ""}
            </Text>
            <Text style={shared.muted}>
              Text, image, audio and video depend on model support. PDF needs a
              compatible file route; plain text files can be read. BeMe
              currently accepts approved JPEG/PNG, WAV/MP3, MP4, PDF and text
              files within upload limits. Other formats stay stored.
            </Text>
          </Note>
        )}
        {models
          .filter(
            (m) =>
              m.id !== model &&
              m.supported_parameters.includes("tools") &&
              (m.id.includes(model) ||
                m.name.toLowerCase().includes(model.toLowerCase())),
          )
          .slice(0, 8)
          .map((m) => (
            <Button
              key={m.id}
              title={m.id}
              secondary
              onPress={() => {
                setModel(m.id);
                setInfo(m);
                setPrefs((p) => ({
                  ...p,
                  contextTokens: Math.min(m.context_length ?? 32000, 200000),
                }));
              }}
            />
          ))}
      </View>
      {toggle(
        "approvedContext",
        "Allow shared context",
        "Approved messages, relevant profile and retrieved history go to OpenRouter and the chosen provider. Phone-only data stays excluded. Attachments require separate approval; no silent model fallback.",
      )}
      {toggle(
        "reflections",
        "Occasional in-chat reflections",
        "A useful sourced reflection may appear when you return. No finding is fine too.",
      )}
      {toggle(
        "pointsEnabled",
        "Points & personal rewards",
        "10 points for an agreed goal/habit action you report trying or completing, at most once per target/day. No penalties for missing days.",
      )}
      <Note color={colors.mint}>
        <Text style={shared.title}>Gentle nudges</Text>
        <View style={shared.row}>
          <Text style={shared.body}>Allow notifications</Text>
          <Switch
            accessibilityLabel="Enable notifications"
            value={Boolean(prefs.nudges)}
            onValueChange={(v) => {
              if (!v) setPrefs((p) => ({ ...p, nudges: false }));
              else
                void notificationPermission()
                  .then((granted) => {
                    setPrefs((p) => ({ ...p, nudges: granted }));
                    if (!granted)
                      Alert.alert(
                        "Notifications are off",
                        "Enable BeMe notifications in your phone settings when you want nudges.",
                      );
                  })
                  .catch(showError);
            }}
          />
        </View>
        {toggle("nudgeGoals", "Goal follow-ups")}
        {toggle("nudgeHabits", "Habit check-ins")}
        {toggle("nudgeReviews", "Weekly & monthly review reminders")}
        {[
          ["nudgeHour", "Check-in hour (0–23)", 20],
          ["quietStart", "Quiet hours start (0–23)", 22],
          ["quietEnd", "Quiet hours end (0–23)", 8],
        ].map(([field, label, fallback]) => (
          <View key={String(field)}>
            <Text style={shared.muted}>{String(label)}</Text>
            <TextInput
              accessibilityLabel={String(label)}
              keyboardType="number-pad"
              maxLength={2}
              value={String(prefs[String(field)] ?? fallback)}
              onChangeText={(v) => {
                const n = Number(v);
                if (Number.isInteger(n) && n >= 0 && n < 24)
                  setPrefs((p) => ({ ...p, [String(field)]: n }));
              }}
              style={shared.input}
            />
          </View>
        ))}
        <Text style={shared.muted}>
          At most one nudge a day; generic lock-screen text. Check-ins occur
          around :30. OS delivery may be delayed. No background AI or continuous
          listening.
        </Text>
        <Button
          title="Snooze nudges for 7 days"
          secondary
          onPress={() =>
            setPrefs((p) => ({
              ...p,
              snoozeUntil: new Date(Date.now() + 7 * 86400000).toISOString(),
            }))
          }
        />
        {prefs.snoozeUntil && (
          <Text style={shared.muted}>
            Snoozed until {new Date(prefs.snoozeUntil).toLocaleDateString()}
          </Text>
        )}
      </Note>
      <Button
        title={saving ? "Saving…" : "Save changes"}
        disabled={saving || state.busy}
        onPress={() => void save()}
      />
      <Button
        title="Test the live agent"
        secondary
        disabled={state.busy}
        onPress={() => router.push("/diagnostics")}
      />
      <Text style={shared.muted}>
        The app requests ZDR and restricted data collection. Ineligible routes
        fail explicitly. Media limits and provider policies vary.
      </Text>
      <Button
        title="Delete all local data"
        secondary
        disabled={state.busy}
        onPress={() =>
          Alert.alert(
            "Permanently delete all BeMe data?",
            "This removes the journal, files, settings, scheduled nudges and key. It cannot retract prior provider processing.",
            [
              { text: "Cancel", style: "cancel" },
              {
                text: "Delete",
                style: "destructive",
                onPress: () =>
                  void state
                    .clearData()
                    .then(() => router.replace("/"))
                    .catch(showError),
              },
            ],
          )
        }
      />
    </ScrollView>
  );
}
