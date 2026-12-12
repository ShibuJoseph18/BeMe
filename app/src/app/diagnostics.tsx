import React, { useRef, useState } from "react";
import { ScrollView, Text } from "react-native";
import * as Crypto from "expo-crypto";
import { repository, useBeMe } from "../state/BeMeProvider";
import {
  DiagnosticStore,
  testLiveAgent,
  type CheckResult,
} from "../domain/diagnostics";
import { OpenRouter } from "../adapters/openrouter";
import { secureKey } from "../adapters/secure-key";
import { selectedModel } from "../domain/types";
import { RelateStore } from "../adapters/graph";
import { Button, Note, showError } from "../ui/Controls";
import { colors, shared } from "../ui/theme";
export default function Diagnostics() {
  const state = useBeMe(),
    [running, setRunning] = useState(false),
    [results, setResults] = useState<CheckResult[]>([]),
    [status, setStatus] = useState(""),
    controller = useRef<AbortController | null>(null);
  const start = async () => {
    setRunning(true);
    setResults([]);
    setStatus("Running checks against your selected model…");
    controller.current = new AbortController();
    const timer = setTimeout(() => controller.current?.abort(), 600000);
    try {
      const key = await secureKey.read();
      if (!key) throw new Error("Add your OpenRouter key first.");
      const prefix = `diagnostic:${Crypto.randomUUID()}:`;
      const base = repository.store as RelateStore;
      const scoped = new DiagnosticStore(base, prefix, (ids) =>
        base.removeDiagnostics(ids),
      );
      const results = await testLiveAgent(
        scoped,
        new OpenRouter(key, selectedModel(state.preferences)),
        selectedModel(state.preferences),
        controller.current.signal,
        (r) => setResults((v) => [...v, r]),
      );
      setStatus(
        `${results.filter((r) => r.passed).length}/${results.length} checks passed. Temporary test records removed.`,
      );
    } catch (e) {
      setStatus(
        "Checks interrupted or failed. Cleanup was attempted; no personal history was used.",
      );
      showError(e);
    } finally {
      clearTimeout(timer);
      controller.current = null;
      setRunning(false);
      await state.refresh();
    }
  };
  return (
    <ScrollView
      style={shared.page}
      contentContainerStyle={{ padding: 24, gap: 16, paddingBottom: 60 }}
    >
      <Text style={shared.title}>Agent checks</Text>
      <Text style={shared.body}>
        Live checks of understanding, sourced storage, cross-conversation
        retrieval, uncertain emotions, evidence requests and corrections.
      </Text>
      <Text style={shared.muted}>
        Uses your selected model and API credits. Only newly written fictional
        test messages are sent. Tests use an isolated part of the real graph and
        remove those temporary records afterward. Your profile and journal are
        excluded. Keep this screen open while running.
      </Text>
      <Button
        title={running ? "Checking…" : "Run live agent checks"}
        disabled={running || state.busy || !state.hasKey}
        onPress={() => void start()}
      />
      {running && (
        <Button
          title="Stop checks"
          secondary
          onPress={() => controller.current?.abort()}
        />
      )}
      <Text style={shared.body}>{status}</Text>
      {results.map((r, i) => (
        <Note key={i} color={r.passed ? colors.mint : colors.butter}>
          <Text style={shared.body}>
            {r.passed ? "PASS" : "NEEDS ATTENTION"} · {r.name}
          </Text>
          <Text style={shared.muted}>{r.detail}</Text>
        </Note>
      ))}
    </ScrollView>
  );
}
