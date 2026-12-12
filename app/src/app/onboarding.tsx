import React, { useState } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { life, repository, useBeMe } from "../state/BeMeProvider";
import { asRecord, selectedModel } from "../domain/types";
import { discoverModels } from "../adapters/openrouter";
import { Companion, DoodleLine } from "../ui/Companion";
import { Button, Note, showError } from "../ui/Controls";
import { colors, shared } from "../ui/theme";
export default function Onboarding() {
  const state = useBeMe(),
    [name, setName] = useState(state.profile?.text ?? ""),
    [age, setAge] = useState(String(state.profile?.data.age ?? "")),
    [city, setCity] = useState(String(state.profile?.data.city ?? "")),
    [language, setLanguage] = useState(
      String(state.profile?.data.language ?? "English"),
    ),
    [saving, setSaving] = useState(false),
    [connection, setConnection] = useState(state.onboarding === "connection"),
    [key, setKey] = useState(""),
    [model, setModel] = useState(selectedModel(state.preferences));
  const details = async () => {
    setSaving(true);
    try {
      if (age && (!/^\d{1,3}$/.test(age) || Number(age) > 120))
        throw new Error("Enter a valid age or leave it blank.");
      await life.basicProfile(
        {
          name: name.trim() || "You",
          age: age || undefined,
          city: city.trim() || undefined,
          language: language.trim() || "English",
        },
        "local",
      );
      await repository.store.commit([
        asRecord("onboarding", "Settings", "", { state: "connection" }),
      ]);
      await state.refresh();
      setConnection(true);
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  };
  const begin = async () => {
    setSaving(true);
    try {
      if (!state.hasKey && !key.trim())
        throw new Error("Enter your OpenRouter key to begin the conversation.");
      const catalogue = await discoverModels();
      const info = catalogue.find((m) => m.id === model.trim());
      if (!info)
        throw new Error(
          "This exact model ID is not in the catalogue. Check it and try again.",
        );
      if (!info.supported_parameters.includes("tools"))
        throw new Error(
          "Choose a model with tool calling so BeMe can use your graph.",
        );
      await state.saveSettings(
        {
          ...state.preferences,
          model: model.trim(),
          modelA: model.trim(),
          modelB: "",
          selected: "A",
          approvedContext: true,
          contextTokens: Math.min(info.context_length ?? 32000, 200000),
        },
        key,
      );
      setKey("");
      await life.basicProfile(
        {
          name: name.trim() || state.profile?.text || "You",
          age: age || undefined,
          city: city.trim() || undefined,
          language: language.trim() || "English",
        },
        "approved",
      );
      await state.newConversation(true);
      router.replace("/");
      void state.ask(
        "Begin the one-time introductory conversation now. Ask one short, natural question about what an ordinary day is like. Follow their answers for a few exchanges, then propose an editable Profile summary using organizeLife. Do not repeat the basic details already provided.",
      );
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  };
  return (
    <ScrollView
      style={shared.page}
      contentContainerStyle={{ padding: 26, paddingBottom: 60, gap: 16 }}
      keyboardShouldPersistTaps="handled"
    >
      <View style={shared.row}>
        <View>
          <Text style={[shared.title, { fontSize: 32 }]}>BeMe</Text>
          <DoodleLine />
        </View>
        <Companion size={105} />
      </View>
      {connection ? (
        <>
          <Text style={[shared.title, { fontSize: 32 }]}>
            Let’s connect your companion.
          </Text>
          <Text style={shared.body}>
            One key. One model. Then we can get to know each other.
          </Text>
          <Note color={colors.lilac}>
            <Text style={shared.body}>OpenRouter API key</Text>
            <TextInput
              accessibilityLabel="Onboarding OpenRouter API key"
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              value={key}
              onChangeText={setKey}
              placeholder={
                state.hasKey
                  ? "Key already saved · enter to replace"
                  : "Paste your key privately"
              }
              style={shared.input}
            />
            <Text style={shared.body}>Model ID</Text>
            <TextInput
              accessibilityLabel="Onboarding selected model ID"
              autoCapitalize="none"
              autoCorrect={false}
              value={model}
              onChangeText={setModel}
              style={shared.input}
            />
            <Text style={shared.muted}>
              Use an OpenRouter model with tool calling. Audio and other
              attachments need matching input capabilities.
            </Text>
          </Note>
          <Text style={shared.muted}>
            Starting the chat allows your basic details, messages and relevant
            saved context to be processed through OpenRouter and your selected
            provider. Your key stays in secure storage. You can change sharing
            later in Settings.
          </Text>
          <Button
            title="Start our first conversation"
            disabled={saving || state.busy}
            onPress={() => void begin()}
          />
          <Button
            title="Back to my details"
            secondary
            disabled={saving}
            onPress={() => setConnection(false)}
          />
        </>
      ) : (
        <>
          <Text style={[shared.title, { fontSize: 34 }]}>
            A little about you
          </Text>
          <Text style={shared.body}>A few basics, then let’s have a chat.</Text>
          {[
            ["What should I call you?", name, setName],
            ["Age · optional", age, setAge],
            ["City · optional", city, setCity],
            ["Conversation language", language, setLanguage],
          ].map(([label, value, set]) => (
            <View key={String(label)} style={{ gap: 8 }}>
              <Text style={shared.body}>{String(label)}</Text>
              <TextInput
                accessibilityLabel={String(label)}
                value={String(value)}
                onChangeText={set as (v: string) => void}
                style={shared.input}
                maxLength={label === "Age · optional" ? 3 : 100}
                keyboardType={
                  label === "Age · optional" ? "number-pad" : "default"
                }
              />
            </View>
          ))}
          <Text style={shared.muted}>
            You can update these later. Age and city are optional.
          </Text>
          <Button
            title="Continue to connection"
            onPress={() => void details()}
            disabled={saving || state.busy}
          />
        </>
      )}
      <Text style={[shared.muted, { textAlign: "center" }]}>
        About you → Connection → A first chat
      </Text>
      <Button
        title="Finish for now"
        secondary
        disabled={saving || state.busy}
        onPress={() =>
          void state
            .finishOnboarding()
            .then(() => router.replace("/"))
            .catch(showError)
        }
      />
    </ScrollView>
  );
}
