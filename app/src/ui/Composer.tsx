import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { AudioModule, setAudioModeAsync, useAudioStream } from "expo-audio";
import { useFocusEffect } from "expo-router";
import { useBeMe } from "../state/BeMeProvider";
import { voiceLevel, deliverSpeech } from "../domain/voice-input";
import { Button, IconButton, showError } from "./Controls";
import { colors, shared } from "./theme";
import type { AttachmentData, StoredRecord } from "../domain/types";
export function Composer({ onSent }: { onSent?: () => void }) {
  const state = useBeMe(),
    [text, setText] = useState(""),
    [local, setLocal] = useState(false),
    [extras, setExtras] = useState(false);
  const [attachments, setAttachments] = useState<
    StoredRecord<AttachmentData>[]
  >([]);
  const [listening, setListening] = useState(false),
    [processing, setProcessing] = useState(false),
    [working, setWorking] = useState(false),
    [seconds, setSeconds] = useState(0),
    [error, setError] = useState("");
  const focused = useRef(true);
  const cancelled = useRef(false),
    peak = useRef(0),
    starting = useRef(false),
    foreground = useRef(true);
  const [bars, setBars] = useState<number[]>(() => Array(32).fill(0));
  const { stream } = useAudioStream({
    sampleRate: 16000,
    channels: 1,
    encoding: "int16",
    onBuffer: ({ data }) => {
      peak.current = Math.max(peak.current, voiceLevel(data));
    },
  });
  const recording = useRef(false),
    started = useRef(""),
    abort = useRef<AbortController | null>(null),
    finishing = useRef(false);
  const finishRef = useRef<(transcribe: boolean) => Promise<void>>(
    async () => {},
  );
  const finish = async (transcribe: boolean) => {
    if (!recording.current || finishing.current) return;
    cancelled.current = false;
    finishing.current = true;
    setProcessing(true);
    setWorking(true);
    try {
      const result = await stream.stopFileRecordingAsync();
      stream.stop();
      recording.current = false;
      setListening(false);
      const saved = await state.saveRecording(
        result.uri,
        result.duration,
        started.current,
      );
      if (
        transcribe &&
        !local &&
        focused.current &&
        foreground.current &&
        !cancelled.current
      ) {
        const controller = new AbortController();
        abort.current = controller;
        const timeout = setTimeout(() => controller.abort(), 90000);
        try {
          await deliverSpeech(
            controller.signal,
            () => state.transcribe(saved, controller.signal),
            async (transcript) => {
              await state.sendVoice(saved, transcript, false, true);
              onSent?.();
            },
          );
          if (controller.signal.aborted)
            setError("Audio saved privately. Retry from History.");
        } finally {
          clearTimeout(timeout);
          abort.current = null;
        }
      } else {
        setError("Saved privately in History. Nothing sent.");
      }
    } catch (e) {
      setError(
        abort.current?.signal.aborted || cancelled.current
          ? "Stopped. Check History for saved audio."
          : e instanceof Error
            ? e.message
            : "Your recording could not be processed.",
      );
    } finally {
      stream.stop();
      recording.current = false;
      finishing.current = false;
      setProcessing(false);
      setListening(false);
      setWorking(false);
      await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    }
  };
  useEffect(() => {
    finishRef.current = finish;
  });
  useFocusEffect(
    React.useCallback(() => {
      focused.current = true;
      return () => {
        focused.current = false;
        cancelled.current = true;
        abort.current?.abort();
        void finishRef.current(false);
      };
    }, []),
  );
  useEffect(() => {
    foreground.current = true;
    const sub = AppState.addEventListener("change", (s) => {
      foreground.current = s === "active";
      if (s !== "active") {
        cancelled.current = true;
        abort.current?.abort();
        void finishRef.current(false);
      }
    });
    return () => {
      foreground.current = false;
      sub.remove();
      abort.current?.abort();
      stream.stop();
    };
  }, [stream]);
  useEffect(() => {
    if (!listening) return;
    const interval = setInterval(() => {
      const level = peak.current;
      peak.current = 0;
      setBars((b) => [...b.slice(1), level]);
      const elapsed = Math.floor(
        (Date.now() - Date.parse(started.current)) / 1000,
      );
      setSeconds(elapsed);
      if (elapsed >= 120) void finishRef.current(false);
    }, 85);
    return () => clearInterval(interval);
  }, [listening]);
  const start = async () => {
    if (starting.current || recording.current || finishing.current) return;
    starting.current = true;
    setWorking(true);
    setExtras(false);
    try {
      if (!local && !state.hasKey)
        throw new Error(
          "Add your OpenRouter key in Settings to transcribe speech.",
        );
      if (!(await AudioModule.requestRecordingPermissionsAsync()).granted)
        throw new Error(
          "Microphone access was not granted. You can still type.",
        );
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      if (!foreground.current || !focused.current) {
        await setAudioModeAsync({ allowsRecording: false });
        return;
      }
      await stream.start();
      await stream.startFileRecordingAsync({
        format: "wav",
        directory: "cache",
      });
      started.current = new Date().toISOString();
      recording.current = true;
      setSeconds(0);
      setListening(true);
      setBars(Array(32).fill(0));
      peak.current = 0;
      if (!foreground.current || !focused.current)
        void finishRef.current(false);
      setError("");
    } catch (e) {
      stream.stop();
      await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
      showError(e);
    } finally {
      starting.current = false;
      if (!finishing.current) setWorking(false);
    }
  };
  const mic = () => void start();
  const send = async () => {
    if (!text.trim() && !attachments.length) return;
    const perform = async (allow: boolean) => {
      setWorking(true);
      try {
        await state.send(
          text,
          attachments.map((r) => r.id),
          local,
          allow,
        );
        setText("");

        setAttachments([]);
        setExtras(false);
        onSent?.();
      } catch (e) {
        showError(e);
      } finally {
        setWorking(false);
      }
    };
    if (attachments.length && !local)
      Alert.alert(
        "Analyze attachments?",
        "Send these selected files to OpenRouter for this message? Unsupported formats stay saved without analysis.",
        [
          { text: "Save without analysis", onPress: () => void perform(false) },
          { text: "Approve upload", onPress: () => void perform(true) },
          { text: "Cancel", style: "cancel" },
        ],
      );
    else void perform(false);
  };
  const attach = (origin: "files" | "camera" | "library") =>
    void state
      .attach(origin)
      .then((r) => {
        if (r) setAttachments((a) => [...a, r]);
      })
      .catch(showError);
  return (
    <View style={styles.wrap}>
      {Boolean(error) && (
        <Pressable onPress={() => setError("")}>
          <Text style={[shared.muted, { paddingBottom: 8 }]}>{error}</Text>
        </Pressable>
      )}
      {/^\/goal(?:\s|$)/i.test(text) && (
        <View style={styles.extras}>
          <Text style={shared.muted}>Choose a goal for this update</Text>
          {state.featureRecords
            .filter(
              (r) =>
                r.kind === "Goal" &&
                r.data.state === "active" &&
                r.text
                  .toLowerCase()
                  .includes(text.replace(/^\/goal\s*/i, "").toLowerCase()),
            )
            .slice(0, 6)
            .map((r) => (
              <Button
                key={r.id}
                title={r.text}
                secondary
                onPress={() => {
                  state.setGoal(r.id);
                  setText("");
                }}
              />
            ))}
        </View>
      )}
      {Boolean(state.goalId) && (
        <Pressable onPress={() => state.setGoal(undefined)}>
          <Text style={styles.context}>
            /goal{" "}
            {state.featureRecords.find((r) => r.id === state.goalId)?.text ??
              "Selected goal"}{" "}
            ×
          </Text>
        </Pressable>
      )}
      {attachments.length > 0 && (
        <Pressable onPress={() => setAttachments([])}>
          <Text numberOfLines={2} style={shared.muted}>
            {attachments.map((r) => r.text).join(", ")} · tap to remove
          </Text>
        </Pressable>
      )}
      {extras && (
        <View style={styles.extras}>
          <View style={shared.row}>
            <IconButton
              name="camera"
              label="Take a photo"
              onPress={() => attach("camera")}
            />
            <IconButton
              name="image"
              label="Choose photo or video"
              onPress={() => attach("library")}
            />
            <IconButton
              name="paperclip"
              label="Choose a file"
              onPress={() => attach("files")}
            />
          </View>
          <View style={shared.row}>
            <Text style={shared.muted}>Keep entry on this phone only</Text>
            <Switch
              accessibilityLabel="Phone only entry"
              value={local}
              onValueChange={setLocal}
            />
          </View>
          <Button
            title="Choose goal context"
            secondary
            onPress={() =>
              Alert.alert("Link this conversation to a goal", undefined, [
                ...state.featureRecords
                  .filter((r) => r.kind === "Goal" && r.data.state === "active")
                  .slice(0, 6)
                  .map((r) => ({
                    text: r.text,
                    onPress: () => state.setGoal(r.id),
                  })),
                { text: "None", onPress: () => state.setGoal(undefined) },
              ])
            }
          />
        </View>
      )}
      {listening && (
        <Text style={[shared.muted, { paddingBottom: 5 }]}>
          {local
            ? "Phone only · up to 2 min"
            : "↑ Send via MAI · × Save privately · 2 min max"}
        </Text>
      )}
      <View style={styles.composer}>
        {listening ? (
          <>
            <IconButton
              name="x"
              label="Stop and keep privately"
              disabled={working}
              onPress={() => void finish(false)}
            />
            <View style={styles.meter}>
              <Text style={styles.clock}>
                {Math.floor(seconds / 60)}:
                {String(seconds % 60).padStart(2, "0")}
              </Text>
              <View
                style={styles.wave}
                accessible
                accessibilityLabel="Recording voice"
              >
                {bars.map((level, i) => (
                  <View
                    key={i}
                    style={{
                      flex: 1,
                      borderRadius: 4,
                      height: 4 + level * 30,
                      backgroundColor: i > 25 ? colors.coral : colors.blue,
                    }}
                  />
                ))}
              </View>
            </View>
            <IconButton
              name={local ? "check" : "arrow-up"}
              label={local ? "Save privately" : "Transcribe and send"}
              disabled={working}
              filled
              onPress={() => void finish(!local)}
            />
          </>
        ) : processing ? (
          <View style={styles.meter}>
            <ActivityIndicator color={colors.coral} />
            <Text style={[shared.muted, { flex: 1 }]}>
              {local ? "Saving…" : "Processing voice…"}
            </Text>
            <IconButton
              name="x"
              label="Cancel sending"
              onPress={() => {
                cancelled.current = true;
                abort.current?.abort();
              }}
            />
          </View>
        ) : (
          <>
            <IconButton
              name={extras ? "x" : "plus"}
              label="Attachment and entry options"
              onPress={() => setExtras((v) => !v)}
              disabled={working || state.busy}
            />
            <TextInput
              value={text}
              onChangeText={setText}
              multiline
              maxLength={16000}
              placeholder="Say anything…"
              accessibilityLabel="Message BeMe"
              placeholderTextColor={colors.muted}
              style={styles.input}
            />
            {working ? (
              <ActivityIndicator color={colors.coral} />
            ) : state.busy ? (
              <IconButton
                name="square"
                label="Stop response"
                onPress={state.stop}
                filled
              />
            ) : text.trim() || attachments.length ? (
              <IconButton
                name="arrow-up"
                label="Send message"
                onPress={() => void send()}
                filled
                disabled={!state.ready}
              />
            ) : (
              <IconButton
                name="mic"
                label="Speak to BeMe"
                onPress={mic}
                filled
                disabled={!state.ready}
              />
            )}
          </>
        )}
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  wrap: { padding: 12, paddingBottom: 8, backgroundColor: colors.paper },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    borderWidth: 1,
    borderColor: "#BEB7AE",
    borderRadius: 28,
    padding: 3,
    gap: 3,
    backgroundColor: "#FFFFFF",
  },
  input: {
    flex: 1,
    minHeight: 48,
    maxHeight: 140,
    fontSize: 16,
    lineHeight: 23,
    color: colors.ink,
    paddingVertical: 12,
  },
  extras: { padding: 10, gap: 8 },
  context: { color: colors.blue, padding: 8 },
  meter: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
    gap: 10,
    paddingHorizontal: 6,
  },
  wave: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    height: 38,
  },
  clock: {
    fontSize: 14,
    fontVariant: ["tabular-nums"],
    color: colors.coral,
    fontWeight: "700",
  },
});
