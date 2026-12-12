import React, { useEffect, useState } from "react";
import { Alert, Image, Pressable, ScrollView, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { repository, useBeMe } from "../../state/BeMeProvider";
import { attachmentFile } from "../../adapters/media";
import type { AttachmentData, StoredRecord } from "../../domain/types";
import { colors, shared } from "../../ui/theme";
import { AudioClip } from "../../ui/AudioClip";
export default function Source() {
  const { id } = useLocalSearchParams<{ id: string }>(),
    state = useBeMe();
  const [record, setRecord] = useState<StoredRecord>(),
    [sources, setSources] = useState<StoredRecord[]>([]),
    [usage, setUsage] = useState<StoredRecord>();
  useEffect(() => {
    let live = true;
    repository.store
      .get(id)
      .then(async (r) => {
        if (!r || !live) return;
        setRecord(r);
        const attached = Array.isArray(r.data.attachmentIds)
          ? (r.data.attachmentIds as string[])
          : [];
        const sourceRecords = await Promise.all(
          [
            ...new Set([
              ...r.sourceIds,
              ...attached,
              ...(Array.isArray(r.data.counterexampleIds)
                ? (r.data.counterexampleIds as string[])
                : []),
            ]),
          ].map((key) => repository.store.get(key)),
        );
        if (live) setSources(sourceRecords.filter(Boolean) as StoredRecord[]);
      })
      .catch((e) => Alert.alert("Record unavailable", e.message));
    return () => {
      live = false;
    };
  }, [id]);
  useEffect(() => {
    let live = true;
    const pending =
      typeof record?.data.runId === "string"
        ? repository.store.get(record.data.runId)
        : Promise.resolve(undefined);
    void pending
      .then((r) => {
        if (live) setUsage(r);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [record]);
  if (!record)
    return (
      <View style={[shared.page, { padding: 24 }]}>
        <Text style={shared.body}>
          This record is loading or has been deleted.
        </Text>
      </View>
    );
  const preview = (r: StoredRecord) =>
    r.kind !== "Attachment" ? null : String(r.data.mime).startsWith(
        "audio/",
      ) ? (
      <AudioClip
        uri={attachmentFile(r as unknown as StoredRecord<AttachmentData>).uri}
      />
    ) : ["image/jpeg", "image/png"].includes(String(r.data.mime)) ? (
      <Image
        accessibilityLabel="Attached photo"
        source={{
          uri: attachmentFile(r as unknown as StoredRecord<AttachmentData>).uri,
        }}
        style={{ width: "100%", height: 240, borderRadius: 12 }}
        resizeMode="contain"
      />
    ) : null;
  return (
    <ScrollView
      style={shared.page}
      contentContainerStyle={{ padding: 22, gap: 18, paddingBottom: 60 }}
    >
      <Text style={shared.muted}>
        {record.kind === "Claim"
          ? String(record.data.epistemicStatus).replace("_", " ")
          : record.kind}{" "}
        ·{" "}
        {record.sharing === "local" ? "Phone only" : "Shared context permitted"}
      </Text>
      <Text selectable style={[shared.body, { fontSize: 20, lineHeight: 30 }]}>
        {record.text}
      </Text>
      {preview(record)}
      {record.data.inputMethod === "voice" && (
        <Text style={shared.muted}>
          Voice entry ·{" "}
          {record.data.automaticTranscript
            ? "Automatically transcribed"
            : "Reviewed transcript"}
          . The private recording is linked below.
        </Text>
      )}
      {record.kind === "Attachment" && record.data.origin === "recording" && (
        <View style={{ gap: 12 }}>
          {Boolean(record.data.transcriptDraft) && (
            <>
              <Text style={shared.muted}>
                Machine transcript draft ·{" "}
                {String(record.data.transcriptionModel)}
              </Text>
              <Text selectable style={shared.body}>
                {String(record.data.transcriptDraft)}
              </Text>
            </>
          )}
          <Pressable
            accessibilityRole="button"
            style={shared.button}
            onPress={() =>
              router.push({ pathname: "/voice", params: { id: record.id } })
            }
          >
            <Text style={shared.buttonText}>Open voice entry</Text>
          </Pressable>
        </View>
      )}
      {record.synthetic && (
        <Text style={shared.muted}>
          Synthetic persona entry. This invented record uses the normal history
          graph, but does not establish an actual event in your life.
        </Text>
      )}
      <Text style={shared.muted}>
        Recorded {new Date(record.recordedAt).toLocaleString()} (
        {record.timezone})
      </Text>
      {usage && (
        <View style={{ gap: 6 }}>
          <Text style={shared.muted}>Model: {String(usage.data.model)}</Text>
          <Text style={shared.muted}>
            {String(usage.data.tokens)} tokens ·{" "}
            {Math.round(Number(usage.data.elapsedMs ?? 0) / 1000)} seconds ·{" "}
            {usage.data.costKnown
              ? `$${Number(usage.data.cost).toFixed(5)}`
              : "Cost not returned by provider"}
          </Text>
        </View>
      )}
      {record.kind === "Claim" && (
        <View style={{ gap: 12 }}>
          <Text style={shared.muted}>
            Event time:{" "}
            {record.data.occurredAt
              ? new Date(String(record.data.occurredAt)).toLocaleString()
              : "Unknown; timeline position uses source time"}{" "}
            · {String(record.data.precision)}
          </Text>
          <Text selectable style={shared.body}>
            Original words: “{String(record.data.quote)}”
          </Text>
          {!record.current && (
            <Text style={shared.muted}>
              This interpretation has been superseded.
            </Text>
          )}
        </View>
      )}
      {sources.length > 0 && (
        <Text style={{ fontSize: 18, fontWeight: "600", color: colors.ink }}>
          {record.kind === "Message" && record.data.role === "assistant"
            ? "Records consulted"
            : "Supporting records"}
        </Text>
      )}
      {sources.map((source) => (
        <Pressable
          accessibilityRole="button"
          key={source.id}
          onPress={() =>
            router.push({ pathname: "/source/[id]", params: { id: source.id } })
          }
          style={{
            borderLeftWidth: 2,
            borderLeftColor: colors.line,
            paddingLeft: 14,
            paddingVertical: 10,
          }}
        >
          <Text style={shared.muted}>
            {new Date(source.recordedAt).toLocaleString()}
          </Text>
          <Text style={shared.body}>{source.text}</Text>
          {preview(source)}
        </Pressable>
      ))}
      {record.kind === "Reflection" && (
        <Pressable
          accessibilityRole="button"
          disabled={state.busy}
          onPress={() => {
            void state
              .send(
                `I'd like to explore this reflection and its supporting history: ${record.text}`,
              )
              .then(() => router.replace("/"));
          }}
          style={shared.button}
        >
          <Text style={shared.buttonText}>Talk about this</Text>
        </Pressable>
      )}
      {record.kind !== "Attachment" && record.sharing !== "local" && (
        <Pressable
          accessibilityRole="button"
          disabled={state.busy}
          onPress={() => {
            void repository
              .keepLocal(record.id)
              .then(() => {
                setRecord({ ...record, sharing: "local" });
                return state.refresh();
              })
              .catch((e) => Alert.alert("Could not change sharing", e.message));
          }}
        >
          <Text style={{ color: colors.blue, paddingVertical: 12 }}>
            Keep this record on my phone only
          </Text>
        </Pressable>
      )}
    </ScrollView>
  );
}
