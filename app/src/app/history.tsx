import React, { useEffect, useState } from "react";
import { FlatList, Pressable, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { repository, useBeMe } from "../state/BeMeProvider";
import type { StoredRecord } from "../domain/types";
import { IconButton, Tabs, showError } from "../ui/Controls";
import { colors, shared } from "../ui/theme";
export default function History() {
  const state = useBeMe(),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState("All"),
    [records, setRecords] = useState<StoredRecord[]>([]),
    [offset, setOffset] = useState(0),
    [more, setMore] = useState(false),
    [error, setError] = useState("");
  const load = async (page: number) => {
    const data = await repository.store.list({
      kinds: filter === "Files" ? ["Attachment"] : ["Conversation"],
      text: query || undefined,
      descending: true,
      limit: 40,
      offset: page,
    });
    setRecords((r) => (page ? [...r, ...data] : data));
    setOffset(page + data.length);
    setMore(data.length === 40);
  };
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      repository.store
        .list({
          kinds: filter === "Files" ? ["Attachment"] : ["Conversation"],
          text: query || undefined,
          descending: true,
          limit: 40,
        })
        .then((data) => {
          if (live) {
            setRecords(data);
            setOffset(data.length);
            setMore(data.length === 40);
          }
        })
        .catch((e) => setError(e.message));
    }, 180);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query, filter]);
  const shown = records.filter(
    (r) => filter !== "Voice" || r.data.input === "voice",
  );
  return (
    <View style={[shared.page, { padding: 20, gap: 14 }]}>
      <View style={shared.row}>
        <Text style={shared.title}>Conversations</Text>
        <IconButton
          name="edit-3"
          label="New conversation"
          disabled={state.busy}
          onPress={() =>
            void state
              .newConversation()
              .then(() => router.replace("/"))
              .catch(showError)
          }
        />
      </View>
      <TextInput
        accessibilityLabel="Search conversations"
        value={query}
        onChangeText={setQuery}
        placeholder="Search your conversations"
        style={shared.input}
      />
      <Tabs
        values={["All", "Voice", "Files"]}
        value={filter}
        onChange={setFilter}
      />
      {Boolean(error) && <Text style={{ color: colors.red }}>{error}</Text>}
      <FlatList
        data={shown}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{ gap: 8, paddingBottom: 30 }}
        renderItem={({ item, index }) => (
          <View>
            {(index === 0 ||
              new Date(shown[index - 1].eventAt).toDateString() !==
                new Date(item.eventAt).toDateString()) && (
              <Text
                style={[
                  shared.muted,
                  {
                    backgroundColor: colors.butter,
                    alignSelf: "flex-start",
                    paddingHorizontal: 12,
                    paddingVertical: 4,
                    borderRadius: 12,
                    marginVertical: 12,
                  },
                ]}
              >
                {new Date(item.eventAt).toLocaleDateString(undefined, {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                })}
              </Text>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                void (
                  item.kind === "Attachment"
                    ? Promise.resolve(
                        router.push({
                          pathname: "/source/[id]",
                          params: { id: item.id },
                        }),
                      )
                    : state
                        .openConversation(item.id)
                        .then(() => router.replace("/"))
                ).catch(showError)
              }
              style={{
                paddingVertical: 16,
                borderBottomWidth: 1,
                borderBottomColor: colors.line,
                gap: 6,
              }}
            >
              <Text
                numberOfLines={2}
                style={[
                  shared.body,
                  { fontFamily: "Nunito_800ExtraBold", fontSize: 18 },
                ]}
              >
                {item.text}
              </Text>
              <Text numberOfLines={2} style={shared.muted}>
                {String(
                  item.data.preview ??
                    (item.kind === "Attachment"
                      ? "Saved on this phone"
                      : "Open conversation"),
                )}
              </Text>
              <Text style={shared.muted}>
                {new Date(item.eventAt).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
                {item.synthetic ? " · Sample history" : ""}
                {item.data.input === "voice" ? " · Voice" : ""}
              </Text>
            </Pressable>
          </View>
        )}
        ListEmptyComponent={
          <Text style={shared.muted}>
            No conversations in this view. Try another filter, or begin a fresh
            conversation.
          </Text>
        }
        ListFooterComponent={
          more ? (
            <Pressable
              style={shared.button}
              onPress={() => void load(offset).catch(showError)}
            >
              <Text style={shared.buttonText}>Load older</Text>
            </Pressable>
          ) : undefined
        }
      />
    </View>
  );
}
