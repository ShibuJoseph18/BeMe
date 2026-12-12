import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { AudioModule, setAudioModeAsync, useAudioStream } from "expo-audio";
import { router, usePreventRemove, useLocalSearchParams } from "expo-router";
import { useBeMe, repository } from "../state/BeMeProvider";
import { attachmentFile } from "../adapters/media";
import { AudioClip } from "../ui/AudioClip";
import { colors, shared } from "../ui/theme";
import type { AttachmentData, StoredRecord } from "../domain/types";

export default function Voice() {
  const state = useBeMe();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { stream } = useAudioStream({
    sampleRate: 16000,
    channels: 1,
    encoding: "int16",
  });
  const [recording, setRecording] = useState(false),
    [working, setWorking] = useState(false),
    [transcribing, setTranscribing] = useState(false),
    [seconds, setSeconds] = useState(0);
  const [clip, setClip] = useState<StoredRecord<AttachmentData>>(),
    [text, setText] = useState(""),
    [error, setError] = useState(""),
    [local, setLocal] = useState(false);
  const startedAt = useRef(""),
    active = useRef(false),
    finishing = useRef(false),
    request = useRef<AbortController | null>(null),
    mounted = useRef(true);
  const finishRef = useRef<() => Promise<void>>(async () => {});
  const allowNavigation = usePreventRemove(recording || working, () => {
    request.current?.abort();
    void finishRef.current();
  });
  useEffect(() => {
    if (!id) return;
    let live = true;
    void repository.store.get(id).then((r) => {
      if (live && r?.kind === "Attachment" && r.data.origin === "recording") {
        setClip(r as unknown as StoredRecord<AttachmentData>);
        setSeconds(Number(r.data.duration ?? 0));
        setText(String(r.data.transcriptDraft ?? ""));
      }
    });
    return () => {
      live = false;
    };
  }, [id]);
  const finish = async () => {
    if (!active.current || finishing.current) return;
    finishing.current = true;
    setWorking(true);
    try {
      const result = await stream.stopFileRecordingAsync();
      stream.stop();
      active.current = false;
      setRecording(false);
      const saved = await state.saveRecording(
        result.uri,
        result.duration,
        startedAt.current,
      );
      if (mounted.current) {
        setClip(saved);
        setSeconds(Math.round(result.duration));
      }
    } catch {
      if (mounted.current)
        setError("The recording could not be saved. Please try again.");
    } finally {
      stream.stop();
      active.current = false;
      finishing.current = false;
      if (mounted.current) {
        setRecording(false);
        setWorking(false);
      }
      await setAudioModeAsync({ allowsRecording: false });
    }
  };
  useEffect(() => {
    finishRef.current = finish;
  });
  useEffect(() => {
    mounted.current = true;
    const sub = AppState.addEventListener("change", (s) => {
      if (s !== "active") {
        request.current?.abort();
        void finishRef.current();
      }
    });
    return () => {
      mounted.current = false;
      sub.remove();
      request.current?.abort();
      stream.stop();
    };
  }, [stream]);
  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => {
      const elapsed = Math.floor(
        (Date.now() - Date.parse(startedAt.current)) / 1000,
      );
      setSeconds(elapsed);
      if (elapsed >= 120) void finishRef.current();
    }, 250);
    return () => clearInterval(timer);
  }, [recording]);
  const start = async () => {
    setError("");
    setWorking(true);
    try {
      if (!(await AudioModule.requestRecordingPermissionsAsync()).granted)
        throw new Error(
          "Allow microphone access in Android settings to record. Text chat still works.",
        );
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      await stream.start();
      await stream.startFileRecordingAsync({
        format: "wav",
        directory: "cache",
      });
      startedAt.current = new Date().toISOString();
      active.current = true;
      setRecording(true);
      setSeconds(0);
      setClip(undefined);
      setText("");
    } catch (e) {
      stream.stop();
      setError(e instanceof Error ? e.message : "Microphone unavailable.");
    } finally {
      setWorking(false);
    }
  };
  const transcribe = async () => {
    if (!clip) return;
    setWorking(true);
    setTranscribing(true);
    setError("");
    const controller = new AbortController();
    request.current = controller;
    const timeout = setTimeout(() => controller.abort(), 90000);
    try {
      const transcript = await state.transcribe(clip, controller.signal);
      if (mounted.current) setText(transcript);
    } catch (e) {
      if (mounted.current)
        setError(
          controller.signal.aborted
            ? "Transcription stopped. Your recording is saved; retry when ready."
            : e instanceof Error
              ? e.message
              : "Transcription unavailable. Your recording is saved.",
        );
    } finally {
      clearTimeout(timeout);
      request.current = null;
      if (mounted.current) {
        setWorking(false);
        setTranscribing(false);
      }
    }
  };
  const send = async () => {
    if (!clip) return;
    setWorking(true);
    // Capture and navigate before inference completes so the normal chat shows the response.
    const task = state.sendVoice(clip, text, local);
    try {
      await task;
      setWorking(false);
      allowNavigation();
      router.replace("/");
    } catch (e) {
      Alert.alert(
        "Entry could not be saved",
        e instanceof Error ? e.message : "Try again.",
      );
    } finally {
      setWorking(false);
    }
  };
  return (
    <ScrollView
      style={shared.page}
      contentContainerStyle={styles.page}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.eyebrow}>A LITTLE SPACE TO SPEAK</Text>
      <Text style={styles.title}>
        {recording ? "I’m listening." : "Say it as it is."}
      </Text>
      <Text style={shared.body}>
        Speak in your own words. Nothing needs to be polished.
      </Text>
      <View style={styles.stage}>
        <Text accessibilityLiveRegion="polite" style={styles.time}>
          {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            recording ? "Stop and save recording" : "Start recording"
          }
          disabled={working || state.busy}
          onPress={() => void (recording ? finish() : start())}
          style={[
            styles.record,
            recording && { backgroundColor: "#A43745" },
            (working || state.busy) && { opacity: 0.5 },
          ]}
        >
          <Text style={styles.recordText}>
            {recording ? "Stop" : clip ? "Record again" : "Record"}
          </Text>
        </Pressable>
        <Text style={shared.muted}>
          {recording
            ? "Microphone on · stops at 2 minutes"
            : "Microphone off · records only when you tap"}
        </Text>
      </View>
      {clip && (
        <>
          <AudioClip uri={attachmentFile(clip).uri} />
          <Text style={shared.muted}>
            Recording saved privately on your phone. “Transcribe” sends this
            clip to Microsoft MAI-Transcribe 2.5 via OpenRouter. Only the text
            goes to your chat model.
          </Text>
          {!text && (
            <Pressable
              accessibilityRole="button"
              disabled={working}
              style={shared.button}
              onPress={() => void transcribe()}
            >
              <Text style={shared.buttonText}>Transcribe with OpenRouter</Text>
            </Pressable>
          )}
          {Boolean(text) && (
            <>
              <Text style={styles.label}>Your words</Text>
              <Text style={shared.muted}>
                Check the transcript, then send. Editing is optional.
              </Text>
              <TextInput
                accessibilityLabel="Review voice transcript"
                multiline
                value={text}
                onChangeText={setText}
                maxLength={16000}
                style={styles.transcript}
                editable={!working}
              />
              <View style={shared.row}>
                <Text style={shared.muted}>Save text on my phone only</Text>
                <Switch
                  accessibilityLabel="Save transcript on phone only"
                  value={local}
                  onValueChange={setLocal}
                  disabled={working}
                />
              </View>
              <Pressable
                accessibilityRole="button"
                disabled={working || !text.trim()}
                style={shared.button}
                onPress={() => void send()}
              >
                <Text style={shared.buttonText}>
                  {local ? "Save entry" : "Send to BeMe"}
                </Text>
              </Pressable>
            </>
          )}
          {!working && (
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                router.push({
                  pathname: "/source/[id]",
                  params: { id: clip.id },
                })
              }
            >
              <Text style={styles.link}>View saved recording</Text>
            </Pressable>
          )}
        </>
      )}
      {working && (
        <View style={shared.row}>
          <ActivityIndicator color={colors.blue} />
          <Text style={shared.muted}>
            {recording ? "Saving recording…" : "Working…"}
          </Text>
          {transcribing && (
            <Pressable
              accessibilityRole="button"
              onPress={() => request.current?.abort()}
            >
              <Text style={styles.link}>Cancel</Text>
            </Pressable>
          )}
        </View>
      )}
      {Boolean(error) && (
        <Text
          accessibilityLiveRegion="polite"
          style={{ color: "#9A3344", lineHeight: 22 }}
        >
          {error}
        </Text>
      )}
      <Text style={shared.muted}>
        You can leave without transcribing. Saved recordings are in History.
        BeMe does not listen in the background.
      </Text>
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  page: { padding: 24, gap: 18, paddingBottom: 64 },
  eyebrow: {
    color: colors.blue,
    fontSize: 12,
    letterSpacing: 1.8,
    fontWeight: "700",
  },
  title: { fontFamily: "serif", fontSize: 36, color: colors.ink },
  stage: { alignItems: "center", paddingVertical: 22, gap: 20 },
  time: { fontSize: 38, fontVariant: ["tabular-nums"], color: colors.ink },
  record: {
    width: 126,
    height: 126,
    borderRadius: 63,
    backgroundColor: colors.blue,
    justifyContent: "center",
    alignItems: "center",
  },
  recordText: { color: "#FFFFFF", fontSize: 17, fontWeight: "600" },
  label: { fontSize: 20, color: colors.ink, fontWeight: "600" },
  transcript: {
    minHeight: 140,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 16,
    fontSize: 17,
    lineHeight: 26,
    textAlignVertical: "top",
    color: colors.ink,
  },
  link: { color: colors.blue, paddingVertical: 12, fontWeight: "600" },
});
