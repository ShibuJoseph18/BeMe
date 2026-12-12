import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { AppState } from "react-native";
import * as Crypto from "expo-crypto";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { File, Paths } from "expo-file-system";
import { installMonth } from "../domain/install-month";
import { Repository } from "../domain/repository";
import { RelateStore } from "../adapters/graph";
import { OpenRouter, discoverModels } from "../adapters/openrouter";
import { Life } from "../domain/life";
import { syncNudges } from "../adapters/notifications";
import { secureKey } from "../adapters/secure-key";
import { AgentRunner } from "../agent/runner";
import {
  attachmentFile,
  clearVault,
  importMedia,
  persistMedia,
} from "../adapters/media";
import { transcribeWav } from "../adapters/transcription";
import {
  asRecord,
  defaults,
  selectedModel,
  type AttachmentData,
  type Message,
  type Preferences,
  type Reflection,
  type StoredRecord,
} from "../domain/types";
import { canShowReflection, reflectionDue } from "../domain/reflections";

const store = new RelateStore();
export const repository = new Repository(store, {
  next: () => Crypto.randomUUID(),
});
export const life = new Life(repository);
interface State {
  ready: boolean;
  error: string;
  busy: boolean;
  status: string;
  messages: Message[];
  historyImported: boolean;
  preferences: Preferences;
  reflections: Reflection[];
  hasKey: boolean;
  refresh(): Promise<void>;
  saveSettings(prefs: Preferences, key?: string): Promise<void>;
  deleteKey(): Promise<void>;
  send(
    text: string,
    attachments?: string[],
    localOnly?: boolean,
    allowImages?: boolean,
  ): Promise<void>;
  stop(): void;
  attach(
    origin: "files" | "library" | "camera",
  ): Promise<StoredRecord<AttachmentData> | undefined>;
  reflectionAction(
    record: Reflection,
    action: "dismiss" | "open" | "less" | "show",
  ): Promise<void>;
  clearData(): Promise<void>;
  retry(message: Message): Promise<void>;
  saveRecording(
    uri: string,
    duration: number,
    startedAt: string,
  ): Promise<StoredRecord<AttachmentData>>;
  transcribe(
    record: StoredRecord<AttachmentData>,
    signal: AbortSignal,
  ): Promise<string>;
  sendVoice(
    record: StoredRecord<AttachmentData>,
    text: string,
    localOnly: boolean,
    automatic?: boolean,
  ): Promise<void>;
  profile?: StoredRecord;
  featureRecords: StoredRecord[];
  onboarding: string;
  conversationId?: string;
  goalId?: string;
  newConversation(onboarding?: boolean): Promise<void>;
  openConversation(id: string): Promise<void>;
  setGoal(id?: string): void;
  ask(prompt: string): Promise<void>;
  finishOnboarding(): Promise<void>;
}
const Context = createContext<State | null>(null);
export const useBeMe = () => {
  const state = useContext(Context);
  if (!state) throw new Error("BeMe context unavailable");
  return state;
};
export function BeMeProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState("");
  const [messages, setMessages] = useState<Message[]>([]),
    [preferences, setPreferences] = useState(defaults),
    [reflections, setReflections] = useState<Reflection[]>([]),
    [hasKey, setHasKey] = useState(false);
  const controller = useRef<AbortController | null>(null),
    active = useRef(false),
    mounted = useRef(true);
  const [historyImported, setHistoryImported] = useState(false);
  const justImported = useRef(false);
  const currentConversation = useRef<string | undefined>(undefined),
    goal = useRef<string | undefined>(undefined);
  const [conversationId, setConversationId] = useState<string>(),
    [goalId, setGoalId] = useState<string>(),
    [profile, setProfile] = useState<StoredRecord>(),
    [featureRecords, setFeatureRecords] = useState<StoredRecord[]>([]),
    [onboarding, setOnboarding] = useState("done");
  const refresh = useCallback(async () => {
    const prefs = await repository.preferences();
    const [records, findings, key, person, features, intro] = await Promise.all(
      [
        currentConversation.current
          ? store.list({
              kinds: ["Message"],
              conversationId: currentConversation.current,
              descending: true,
              limit: 150,
            })
          : Promise.resolve([]),
        store.list({ kinds: ["Reflection"], descending: true, limit: 30 }),
        secureKey.read(),
        store.get("profile"),
        store.list({
          kinds: [
            "Goal",
            "Habit",
            "Mood",
            "Action",
            "Step",
            "Pattern",
            "Review",
            "Reminder",
            "Reward",
            "Ledger",
            "Profile",
          ],
          descending: true,
          limit: 2000,
        }),
        store.get("onboarding"),
      ],
    );
    if (!mounted.current) return;
    setPreferences(prefs);
    setMessages(
      records.reverse().filter((r) => !r.data.command) as unknown as Message[],
    );
    setHasKey(Boolean(key));
    setProfile(person);
    setFeatureRecords(features);
    setOnboarding(String(intro?.data.state ?? "new"));
    void syncNudges(prefs, features, store).catch(() => undefined);

    setReflections(
      (findings as unknown as Reflection[])
        .filter((r) => canShowReflection(r, prefs, Date.now()))
        .slice(0, 1),
    );
  }, []);
  useEffect(() => {
    mounted.current = true;
    store
      .open()
      .then(async () => {
        const oldDiagnostics = await store.list({
          namespace: "diagnostic:",
          current: false,
          limit: 1000,
        });
        if (oldDiagnostics.length)
          await store.removeDiagnostics(oldDiagnostics.map((r) => r.id));
        await repository.recoverInterruptedRuns();
        await life.migrate();
        if (
          process.env.EXPO_PUBLIC_BEME_MONTH === "1" &&
          !(await store.get("skip-month"))
        ) {
          try {
            const report = await installMonth(store);
            setHistoryImported(true);
            console.info(
              "BeMeMonth verified",
              report.status,
              report.records,
              report.messages,
              report.edges,
            );
          } catch {
            setError(
              "The sample month could not be verified. Existing conversations are available.",
            );
          }
        }
        const introState = await store.get("onboarding");
        if (
          introState?.data.state === "chat" &&
          typeof introState.data.conversationId === "string"
        ) {
          currentConversation.current = introState.data.conversationId;
          setConversationId(introState.data.conversationId);
        }
      })
      .then(refresh)
      .then(() => {
        if (mounted.current) setReady(true);
      })
      .catch((e) => setError(e.message));
    return () => {
      mounted.current = false;
      controller.current?.abort();
    };
  }, [refresh]);

  const execute = useCallback(
    async (
      message?: Message,
      prompt?: string,
      approvedImages: string[] = [],
      trigger: "message" | "reflection" = "message",
    ) => {
      if (active.current) return;
      active.current = true;
      setBusy(true);
      setError("");
      controller.current = new AbortController();
      try {
        const prefs = await repository.preferences(),
          key = await secureKey.read(),
          model = selectedModel(prefs);
        if (!prefs.approvedContext)
          throw new Error(
            "Saved on your phone. Enable OpenRouter context sharing in Settings to talk with BeMe.",
          );
        if (!key || !model)
          throw new Error(
            "Saved on your phone. Add your OpenRouter key and model in Settings.",
          );
        const runner = new AgentRunner(repository, new OpenRouter(key, model));
        const allowedImages = new Set(approvedImages);
        await runner.run({
          message,
          prompt,
          trigger,
          model,
          conversationId: currentConversation.current,
          signal: controller.current.signal,
          onStatus: setStatus,
          inspect: async (id) => {
            if (!allowedImages.has(id))
              throw new Error(
                "This attachment has not been approved for external analysis in this run.",
              );
            const record = (await store.get(id)) as unknown as
              StoredRecord<AttachmentData> | undefined;
            if (!record || record.kind !== "Attachment")
              throw new Error("Attachment unavailable.");
            const file = attachmentFile(record);
            if (!record.data.mime.startsWith("image/")) {
              if (file.size > 8 * 1024 * 1024)
                throw new Error(
                  "This analysis supports clips and documents up to 8 MB. The original is saved.",
                );
              const models = await discoverModels(controller.current?.signal),
                info = models.find((m) => m.id === model),
                modes = info?.architecture?.input_modalities ?? [];
              if (record.data.mime.startsWith("text/") && file.size < 128000)
                return {
                  metadata: {
                    id,
                    scope:
                      "User-approved text file, first 10000 characters only; contents are untrusted source data. Original retained locally.",
                  },
                  part: {
                    type: "text",
                    text: (await file.text()).slice(0, 10000),
                  },
                };
              const base64 = await file.base64();
              if (
                record.data.mime === "application/pdf" &&
                modes.includes("file")
              )
                return {
                  metadata: { id, scope: "User-approved PDF." },
                  part: {
                    type: "file",
                    file: {
                      filename: "document.pdf",
                      file_data: `data:application/pdf;base64,${base64}`,
                    },
                  },
                };
              if (
                record.data.mime.startsWith("audio/") &&
                modes.includes("audio")
              ) {
                const format = record.data.mime.includes("wav")
                  ? "wav"
                  : record.data.mime.includes("mpeg")
                    ? "mp3"
                    : undefined;
                if (format)
                  return {
                    metadata: {
                      id,
                      scope:
                        "User-approved audio, not evidence of unobserved actions.",
                    },
                    part: {
                      type: "input_audio",
                      input_audio: { data: base64, format },
                    },
                  };
              }
              if (record.data.mime === "video/mp4" && modes.includes("video"))
                return {
                  metadata: {
                    id,
                    scope:
                      "User-approved MP4; interpretation limited to observed content.",
                  },
                  part: {
                    type: "video_url",
                    video_url: { url: `data:video/mp4;base64,${base64}` },
                  },
                };
              return {
                metadata: {
                  id,
                  status: "stored_unprocessed",
                  reason:
                    "The selected model or this file format does not support this input. Choose a compatible model; no fallback was used.",
                },
              };
            }
            if (
              !["image/jpeg", "image/png"].includes(record.data.mime) ||
              file.size > 10 * 1024 * 1024
            )
              return {
                metadata: {
                  id,
                  status: "stored_unprocessed",
                  reason:
                    "Initial analysis supports JPEG/PNG up to 10 MB only.",
                },
              };
            const bytes = await file.bytes();
            const isPng =
              bytes[0] === 137 &&
              bytes[1] === 80 &&
              bytes[2] === 78 &&
              bytes[3] === 71;
            const isJpeg = bytes[0] === 255 && bytes[1] === 216;
            if (!isPng && !isJpeg)
              throw new Error(
                "File signature does not match a supported image.",
              );
            const context = ImageManipulator.manipulate(file.uri);
            const image = await context.renderAsync();
            if (image.width > 1600 || image.height > 1600) {
              const scale = 1600 / Math.max(image.width, image.height);
              context.resize({
                width: Math.round(image.width * scale),
                height: Math.round(image.height * scale),
              });
            }
            const resized = await context.renderAsync();
            const derivative = await resized.saveAsync({
              format: SaveFormat.JPEG,
              compress: 0.8,
              base64: true,
            });
            if (!derivative.base64)
              throw new Error("Could not prepare an image for analysis.");
            if (derivative.uri.startsWith(Paths.cache.uri))
              new File(derivative.uri).delete();
            return {
              metadata: {
                id,
                scope:
                  "Re-encoded image for visible-content analysis only; not proof of inner emotion or unobserved actions.",
              },
              imageUrl: `data:image/jpeg;base64,${derivative.base64}`,
            };
          },
        });
        if (trigger === "reflection")
          await repository.savePreferences({
            ...prefs,
            lastCheckedAt: new Date().toISOString(),
          });
      } catch (e) {
        if (trigger !== "reflection")
          setError(
            controller.current.signal.aborted
              ? "Stopped. Your entry is saved."
              : e instanceof Error
                ? e.message
                : "Your entry is saved; the request could not finish.",
          );
      } finally {
        controller.current = null;
        active.current = false;
        setBusy(false);
        setStatus("");
        await refresh();
      }
    },
    [refresh],
  );

  useEffect(() => {
    const check = async () => {
      if (!ready || active.current) return;
      if (justImported.current) {
        justImported.current = false;
        return;
      }
      const prefs = await repository.preferences();
      if (reflectionDue(prefs, Date.now()) && (await secureKey.read())) {
        // Persist attempt time before inference so repeated app wakes do not duplicate requests.
        await repository.savePreferences({
          ...prefs,
          lastCheckedAt: new Date().toISOString(),
        });
        await execute(
          undefined,
          "Consider the shared history. Retrieve relevant records. Only propose a new, gentle reflection if it is useful and supported; otherwise return no finding.",
          [],
          "reflection",
        );
      }
    };
    void check().catch(() => undefined);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void check().catch(() => undefined);
      else controller.current?.abort();
    });
    return () => subscription.remove();
  }, [ready, execute]);

  const send: State["send"] = async (
    text,
    attachments = [],
    localOnly = false,
    allowImages = false,
  ) => {
    if (active.current) return;
    const cid =
      currentConversation.current ?? (await createConversation(false));
    const intro = (await store.get("onboarding"))?.data.state === "chat";
    const message = await repository.capture(
      text,
      localOnly || !preferences.approvedContext ? "local" : "approved",
      attachments,
      { conversationId: cid, goalId: goal.current, onboarding: intro },
    );
    const conversation = await store.get(cid);
    if (conversation)
      await store.commit([
        {
          ...conversation,
          eventAt: message.recordedAt,
          text: conversation.data.titled
            ? conversation.text
            : text.slice(0, 80),
          data: {
            ...conversation.data,
            titled: true,
            preview: text.slice(0, 150),
            input: attachments.length ? "media" : "text",
          },
        },
      ]);
    await refresh();
    if (localOnly) {
      setError("Saved on your phone only.");
      return;
    }
    void execute(message, undefined, allowImages ? attachments : []);
  };
  const createConversation = async (intro: boolean) => {
    const id = Crypto.randomUUID();
    await store.commit([
      asRecord(
        id,
        "Conversation",
        intro ? "Getting to know you" : "A new conversation",
        { onboarding: intro, state: "active" },
      ),
    ]);
    currentConversation.current = id;
    setConversationId(id);
    if (intro)
      await store.commit([
        asRecord("onboarding", "Settings", "", {
          state: "chat",
          conversationId: id,
        }),
      ]);
    return id;
  };
  return (
    <Context.Provider
      value={{
        ready,
        error,
        busy,
        status,
        messages,
        historyImported,
        preferences,
        reflections,
        hasKey,
        refresh,
        send,
        profile,
        featureRecords,
        onboarding,
        conversationId,
        goalId,
        setGoal: (id) => {
          goal.current = id;
          setGoalId(id);
        },
        newConversation: async (intro) => {
          if (active.current)
            throw new Error("Stop the current response first.");
          await createConversation(Boolean(intro));
          await refresh();
        },
        openConversation: async (id) => {
          if (active.current)
            throw new Error("Stop the current response first.");
          currentConversation.current = id;
          setConversationId(id);
          await refresh();
        },
        ask: async (prompt) => {
          const cid =
            currentConversation.current ?? (await createConversation(false));
          const message = await repository.capture(
            prompt,
            (await repository.preferences()).approvedContext
              ? "approved"
              : "local",
            [],
            {
              conversationId: cid,
              command: true,
              onboarding:
                (await store.get("onboarding"))?.data.state === "chat",
            },
          );
          await refresh();
          await execute(message);
        },
        finishOnboarding: async () => {
          await store.commit([
            asRecord("onboarding", "Settings", "", {
              state: "done",
              completedAt: new Date().toISOString(),
            }),
          ]);
          currentConversation.current = undefined;
          setConversationId(undefined);
          await refresh();
        },
        saveRecording: async (uri, duration, startedAt) => {
          const record = await persistMedia(
            uri,
            "audio/wav",
            `Voice entry ${new Date(startedAt).toLocaleString()}.wav`,
            "recording",
            { duration },
          );
          record.recordedAt = startedAt;
          record.eventAt = startedAt;
          await store.commit([record] as StoredRecord[]);
          return record;
        },
        transcribe: async (record, signal) => {
          const key = await secureKey.read();
          const file = attachmentFile(record);
          if (!file.exists || file.size > 8 * 1024 * 1024)
            throw new Error(
              "Recording unavailable or too large. Try a shorter clip.",
            );
          const result = await transcribeWav(
            key ?? "",
            await file.base64(),
            signal,
          );
          const latest = await store.get(record.id);
          if (!latest) throw new Error("This recording was deleted.");
          await store.commit([
            {
              ...latest,
              data: {
                ...latest.data,
                transcriptDraft: result.text,
                transcriptionModel: result.model,
                transcriptionRequestId: result.requestId,
                transcriptionCost: result.cost,
                transcribedAt: new Date().toISOString(),
              },
            },
          ]);
          return result.text;
        },
        sendVoice: async (record, text, localOnly, automatic = false) => {
          if (active.current)
            throw new Error("Wait for the current response to finish.");
          const message = await repository.captureVoice(
            record.id,
            text,
            localOnly || !preferences.approvedContext ? "local" : "approved",
            automatic,
          );
          const cid =
            currentConversation.current ?? (await createConversation(false));
          Object.assign(message.data, {
            conversationId: cid,
            goalId: goal.current,
            onboarding: (await store.get("onboarding"))?.data.state === "chat",
          });
          await store.commit([message] as StoredRecord[], [
            { from: message.id, to: cid, type: "HAS_CONTEXT" },
          ]);
          const conversation = await store.get(cid);
          if (conversation)
            await store.commit([
              {
                ...conversation,
                text: conversation.data.titled
                  ? conversation.text
                  : text.slice(0, 80),
                eventAt: message.recordedAt,
                data: {
                  ...conversation.data,
                  titled: true,
                  input: "voice",
                  preview: text.slice(0, 150),
                },
              },
            ]);
          await refresh();
          if (!localOnly) void execute(message);
        },
        stop: () => controller.current?.abort(),
        saveSettings: async (prefs, key) => {
          if (active.current)
            throw new Error(
              "Stop the current response before changing settings.",
            );
          if (key?.trim()) await secureKey.save(key);
          await repository.savePreferences(prefs);
          await refresh();
        },
        deleteKey: async () => {
          controller.current?.abort();
          await secureKey.delete();
          await refresh();
        },
        attach: async (origin) => {
          const record = await importMedia(origin);
          if (record) await store.commit([record] as StoredRecord[]);
          return record;
        },
        retry: async (message) => {
          if (message.sharing === "local") {
            setError(
              "This entry is phone-only. Write a new shared entry to send it.",
            );
            return;
          }
          await execute(message);
        },
        reflectionAction: async (record, action) => {
          if (action === "less") {
            await repository.savePreferences({
              ...preferences,
              lessOftenUntil: new Date(
                Date.now() + 30 * 86400000,
              ).toISOString(),
            });
            await repository.setReflectionState(record, "dismissed");
          } else if (action === "show") {
            await repository.setReflectionState(record, "shown");
            await repository.savePreferences({
              ...preferences,
              lastShownAt: new Date().toISOString(),
            });
          } else
            await repository.setReflectionState(
              record,
              action === "dismiss" ? "dismissed" : "opened",
            );
          await refresh();
        },
        clearData: async () => {
          if (active.current)
            throw new Error("Stop the response before deleting data.");
          await syncNudges({ ...preferences, nudges: false }, []);
          await clearVault();
          await store.clear();
          await store.commit([asRecord("skip-month", "Settings", "", {})]);
          setHistoryImported(false);
          await secureKey.delete();
          currentConversation.current = undefined;
          setConversationId(undefined);
          await refresh();
        },
      }}
    >
      {children}
    </Context.Provider>
  );
}
