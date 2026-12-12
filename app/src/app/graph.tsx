import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Stack, router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { repository } from "../state/BeMeProvider";
import { loadVisualGraph, type VisualGraph } from "../domain/visual-graph";
import type { Kind, StoredRecord } from "../domain/types";
import { GraphCanvas, graphColors } from "../ui/GraphCanvas";
import { Button, IconButton, Tabs } from "../ui/Controls";
import { colors, shared } from "../ui/theme";
export default function Graph() {
  const [graph, setGraph] = useState<VisualGraph>({
      records: [],
      edges: [],
      matched: 0,
      truncated: false,
    }),
    [query, setQuery] = useState(""),
    [selected, setSelected] = useState<StoredRecord>(),
    [focus, setFocus] = useState<string>(),
    [hops, setHops] = useState("1 hop"),
    [full, setFull] = useState(false),
    [loading, setLoading] = useState(true),
    [filter, setFilter] = useState("All"),
    [offset, setOffset] = useState(0),
    [error, setError] = useState(""),
    [list, setList] = useState(false);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      setLoading(true);
      loadVisualGraph(repository.store, "all", query, focus, {
        hops: hops === "1 hop" ? 1 : 2,
        offset,
        kind: filter === "All" ? undefined : (filter as Kind),
      })
        .then((r) => {
          if (live) {
            setGraph(r);
            setError("");
          }
        })
        .catch((e) => {
          if (live) setError(e.message);
        })
        .finally(() => {
          if (live) setLoading(false);
        });
    }, 180);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query, focus, hops, offset, filter]);
  const content = (
    <>
      <Stack.Screen options={{ headerShown: !full }} />
      {full && <StatusBar style="light" />}
      <View style={[shared.row, { paddingHorizontal: 16, paddingVertical: 8 }]}>
        <Text
          style={[
            shared.title,
            { fontSize: 24, color: full ? "#FFFFFF" : colors.ink },
          ]}
        >
          Memory graph
        </Text>
        <IconButton
          name={full ? "minimize" : "maximize"}
          tone={full ? "#FFFFFF" : colors.ink}
          label={full ? "Minimize graph" : "Maximize graph"}
          onPress={() => setFull((v) => !v)}
        />
      </View>
      {!full && (
        <View style={{ paddingHorizontal: 16, gap: 8 }}>
          <TextInput
            accessibilityLabel="Search actual graph records"
            placeholder="Find a message or memory"
            value={query}
            onChangeText={(v) => {
              setQuery(v);
              setFocus(undefined);
              setOffset(0);
            }}
            style={shared.input}
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <Tabs
              values={[
                "All",
                "Message",
                "Claim",
                "Goal",
                "Habit",
                "Attachment",
                "Pattern",
                "Review",
              ]}
              value={filter}
              onChange={(v) => {
                setFilter(v);
                setFocus(undefined);
                setOffset(0);
              }}
            />
          </ScrollView>
          <View style={shared.row}>
            <Text style={shared.muted}>
              {graph.records.length} visible nodes · {graph.edges.length} stored
              edges{graph.truncated ? " · partial view" : ""}
            </Text>
            <Pressable
              onPress={() => setList((v) => !v)}
              style={{ paddingVertical: 12 }}
            >
              <Text style={{ color: colors.blue }}>
                {list ? "Graph" : "List"}
              </Text>
            </Pressable>
          </View>
        </View>
      )}
      {Boolean(error) && (
        <Text style={{ color: colors.red, padding: 16 }}>{error}</Text>
      )}
      {loading ? (
        <View style={{ flex: 1, justifyContent: "center" }}>
          <ActivityIndicator color={colors.blue} />
        </View>
      ) : list ? (
        <FlatList
          data={graph.records}
          keyExtractor={(r) => r.id}
          renderItem={({ item }) => (
            <Pressable
              style={{
                padding: 18,
                borderBottomWidth: 1,
                borderBottomColor: colors.line,
              }}
              onPress={() => setSelected(item)}
            >
              <Text style={shared.muted}>
                {item.kind} · {new Date(item.eventAt).toLocaleDateString()}
              </Text>
              <Text numberOfLines={2} style={shared.body}>
                {item.text}
              </Text>
            </Pressable>
          )}
        />
      ) : (
        <GraphCanvas
          graph={graph}
          selected={selected?.id}
          onSelect={setSelected}
        />
      )}
      {!full && (
        <ScrollView
          horizontal
          style={{ maxHeight: 35 }}
          contentContainerStyle={{
            gap: 14,
            paddingHorizontal: 16,
            alignItems: "center",
          }}
        >
          {[...new Set(graph.records.map((r) => r.kind))].map((kind) => (
            <View
              key={kind}
              style={{ flexDirection: "row", gap: 6, alignItems: "center" }}
            >
              <View
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: graphColors[kind],
                }}
              />
              <Text style={shared.muted}>{kind}</Text>
            </View>
          ))}
        </ScrollView>
      )}
      {selected && !full ? (
        <View
          style={{
            padding: 18,
            gap: 10,
            backgroundColor: colors.paper,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
          }}
        >
          <View style={shared.row}>
            <Text style={shared.muted}>
              {selected.kind} · {new Date(selected.eventAt).toLocaleString()}
              {selected.synthetic ? " · Sample" : ""}
            </Text>
            <Pressable
              onPress={() => setSelected(undefined)}
              style={{ padding: 8 }}
            >
              <Text style={{ color: colors.blue }}>Close</Text>
            </Pressable>
          </View>
          <Text numberOfLines={2} style={shared.body}>
            {selected.text}
          </Text>
          <View style={shared.row}>
            <Button
              title="Open record"
              secondary
              onPress={() =>
                router.push({
                  pathname: "/source/[id]",
                  params: { id: selected.id },
                })
              }
            />
            <Button
              title="Focus neighbors"
              onPress={() => {
                setFocus(selected.id);
                setHops("1 hop");
              }}
            />
          </View>
        </View>
      ) : null}
      {focus ? (
        <View style={{ padding: 12, gap: 8, backgroundColor: colors.paper }}>
          <View style={shared.row}>
            <Tabs
              values={["1 hop", "2 hops"]}
              value={hops}
              onChange={setHops}
            />
            <Pressable
              style={{ padding: 12 }}
              onPress={() => {
                setFocus(undefined);
                setSelected(undefined);
              }}
            >
              <Text style={{ color: colors.blue }}>Show all</Text>
            </Pressable>
          </View>
          {full && selected && (
            <Button
              title="Open selected record"
              secondary
              onPress={() =>
                router.push({
                  pathname: "/source/[id]",
                  params: { id: selected.id },
                })
              }
            />
          )}
        </View>
      ) : !full ? (
        <View style={[shared.row, { padding: 12 }]}>
          <Button
            title="← Newer"
            secondary
            disabled={offset === 0}
            onPress={() => setOffset((v) => Math.max(0, v - 220))}
          />
          <Text style={[shared.muted, { flex: 1, textAlign: "center" }]}>
            Pinch, drag and tap to explore.
          </Text>
          <Button
            title="Older →"
            secondary
            disabled={graph.matched < 220}
            onPress={() => setOffset((v) => v + 220)}
          />
        </View>
      ) : selected ? (
        <Button
          title="Expand selected node"
          onPress={() => setFocus(selected.id)}
        />
      ) : null}
    </>
  );
  return full ? (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#101A29" }}>
      {content}
    </SafeAreaView>
  ) : (
    <View style={shared.page}>{content}</View>
  );
}
