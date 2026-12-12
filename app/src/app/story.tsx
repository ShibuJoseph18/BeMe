import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import Svg, { Circle, Line, Text as SvgText } from "react-native-svg";
import { router } from "expo-router";
import { life, repository, useBeMe } from "../state/BeMeProvider";
import { periodRange } from "../domain/life";
import type { StoredRecord } from "../domain/types";
import { Button, Note, Tabs, showError } from "../ui/Controls";
import { FeatureCard } from "../ui/FeatureCard";
import { colors, shared } from "../ui/theme";
function MoodChart({
  records,
  field,
  from,
  to,
}: {
  records: StoredRecord[];
  field: "moodScore" | "energyScore";
  from: string;
  to: string;
}) {
  const points = records
    .filter((r) => typeof r.data[field] === "number")
    .sort((a, b) => a.eventAt.localeCompare(b.eventAt));
  const start = Date.parse(from),
    end = Date.parse(to),
    x = (r: StoredRecord) =>
      45 + (250 * (Date.parse(r.eventAt) - start)) / (end - start),
    y = (r: StoredRecord) => 135 - 25 * (Number(r.data[field]) - 1);
  return (
    <View style={{ gap: 4 }}>
      <Text style={[shared.body, { fontFamily: "Nunito_800ExtraBold" }]}>
        {field === "moodScore" ? "Mood" : "Energy"}
      </Text>
      {!points.length ? (
        <Text style={shared.muted}>
          No numeric check-ins in this period. Your words are shown below.
        </Text>
      ) : (
        <Svg width="100%" height={175} viewBox="0 0 320 175">
          <Line x1={42} y1={10} x2={42} y2={140} stroke="#BEB7AE" />
          <Line x1={42} y1={140} x2={300} y2={140} stroke="#BEB7AE" />
          <SvgText x={1} y={36} fill={colors.muted} fontSize={11}>
            {field === "moodScore" ? "Lighter" : "Higher"}
          </SvgText>
          <SvgText x={1} y={137} fill={colors.muted} fontSize={11}>
            {field === "moodScore" ? "Heavier" : "Lower"}
          </SvgText>
          {points.map((r, i) => (
            <React.Fragment key={r.id}>
              {i > 0 &&
                Date.parse(r.eventAt) - Date.parse(points[i - 1].eventAt) <
                  36 * 3600000 && (
                  <Line
                    x1={x(points[i - 1])}
                    y1={y(points[i - 1])}
                    x2={x(r)}
                    y2={y(r)}
                    stroke={colors.blue}
                    strokeWidth={2}
                  />
                )}
              <Circle
                cx={x(r)}
                cy={y(r)}
                r={6}
                fill={field === "moodScore" ? colors.blue : "#4D9D7A"}
                onPress={() =>
                  router.push({
                    pathname: "/source/[id]",
                    params: { id: r.id },
                  })
                }
                accessibilityLabel={`${new Date(r.eventAt).toLocaleString()}: ${r.text}`}
              />
            </React.Fragment>
          ))}
          <SvgText x={43} y={162} fill={colors.muted} fontSize={11}>
            {new Date(from).toLocaleDateString()}
          </SvgText>
          <SvgText x={230} y={162} fill={colors.muted} fontSize={11}>
            {new Date(Date.parse(to) - 1).toLocaleDateString()}
          </SvgText>
        </Svg>
      )}
      <Text style={shared.muted}>
        Only your own ratings are plotted. Gaps remain unknown.
      </Text>
    </View>
  );
}
export default function Story() {
  const state = useBeMe(),
    [tab, setTab] = useState("Moods"),
    [mode, setMode] = useState<"week" | "month">("week"),
    [offset, setOffset] = useState(0),
    [records, setRecords] = useState<StoredRecord[]>([]),
    [check, setCheck] = useState(false),
    [text, setText] = useState(""),
    [mood, setMood] = useState("3"),
    [energy, setEnergy] = useState("3"),
    [custom, setCustom] = useState(false),
    [fromText, setFromText] = useState(""),
    [toText, setToText] = useState(""),
    [rangeError, setRangeError] = useState("");
  const range = periodRange(mode, offset);
  let from = range.from,
    to = range.to;
  if (
    custom &&
    /^\d{4}-\d{2}-\d{2}$/.test(fromText) &&
    /^\d{4}-\d{2}-\d{2}$/.test(toText)
  ) {
    const a = new Date(`${fromText}T00:00:00`),
      b = new Date(`${toText}T00:00:00`);
    b.setDate(b.getDate() + 1);
    if (Number.isFinite(+a) && Number.isFinite(+b) && a < b) {
      from = a.toISOString();
      to = b.toISOString();
    }
  }
  useEffect(() => {
    let live = true;
    void repository.store
      .list({
        kinds: ["Mood", "Claim", "Action", "Review", "Pattern"],
        from,
        to,
        descending: true,
        limit: 2000,
      })
      .then((r) => {
        if (live) setRecords(r);
      })
      .catch(showError);
    return () => {
      live = false;
    };
  }, [from, to, state.featureRecords]);
  const ask = async (prompt: string) => {
    await state.send(prompt);
    router.push("/");
  };
  const reviews = state.featureRecords.filter(
    (r) =>
      r.kind === "Review" &&
      r.data.period === mode &&
      r.data.from === from &&
      r.data.to === to &&
      r.data.state !== "dismissed",
  );
  return (
    <ScrollView
      style={shared.page}
      contentContainerStyle={{ padding: 22, paddingBottom: 60, gap: 18 }}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={shared.title}>Your story, so far.</Text>
      <Tabs
        values={["Moods", "Changes", "Patterns", "Reviews"]}
        value={tab}
        onChange={setTab}
      />
      <Tabs
        values={["Week", "Month"]}
        value={mode === "week" ? "Week" : "Month"}
        onChange={(v) => {
          setMode(v === "Week" ? "week" : "month");
          setOffset(0);
          setCustom(false);
        }}
      />
      <View style={shared.row}>
        <Button
          title="‹ Earlier"
          secondary
          onPress={() => setOffset((v) => v - 1)}
        />
        <Text style={[shared.muted, { flex: 1, textAlign: "center" }]}>
          {custom ? "Custom dates" : range.label}
        </Text>
        <Button
          title="Later ›"
          secondary
          disabled={offset >= 0}
          onPress={() => setOffset((v) => v + 1)}
        />
      </View>
      <Pressable onPress={() => setCustom((v) => !v)}>
        <Text style={{ color: colors.blue, paddingVertical: 10 }}>
          {custom ? "Use calendar period" : "Choose custom dates"}
        </Text>
      </Pressable>
      {custom && (
        <View style={{ gap: 8 }}>
          <TextInput
            accessibilityLabel="Period from date"
            value={fromText}
            onChangeText={(v) => {
              setFromText(v);
              setRangeError("");
            }}
            placeholder="From YYYY-MM-DD"
            style={shared.input}
          />
          <TextInput
            accessibilityLabel="Period through date"
            value={toText}
            onChangeText={(v) => {
              setToText(v);
              setRangeError("");
            }}
            placeholder="Through YYYY-MM-DD"
            style={shared.input}
          />
          <Text style={shared.muted}>
            Valid dates replace the calendar range above.
          </Text>
        </View>
      )}
      {tab === "Moods" ? (
        <>
          <Note color="#F8F2E7">
            <MoodChart
              records={records.filter((r) => r.kind === "Mood")}
              field="moodScore"
              from={from}
              to={to}
            />
            <MoodChart
              records={records.filter((r) => r.kind === "Mood")}
              field="energyScore"
              from={from}
              to={to}
            />
          </Note>
          <Button
            title={check ? "Close check-in" : "Add a check-in"}
            secondary
            onPress={() => setCheck((v) => !v)}
          />
          {check && (
            <Note color={colors.butter}>
              <Text style={shared.body}>How is it for you right now?</Text>
              <TextInput
                accessibilityLabel="Mood check-in words"
                value={text}
                onChangeText={setText}
                placeholder="Your own words"
                style={shared.input}
              />
              <Text style={shared.muted}>Mood: 1 heavier → 5 lighter</Text>
              <Tabs
                values={["1", "2", "3", "4", "5"]}
                value={mood}
                onChange={setMood}
              />
              <Text style={shared.muted}>Energy: 1 lower → 5 higher</Text>
              <Tabs
                values={["1", "2", "3", "4", "5"]}
                value={energy}
                onChange={setEnergy}
              />
              <Button
                title="Save my check-in"
                disabled={state.busy}
                onPress={() =>
                  void life
                    .create(
                      "Mood",
                      text || `My mood: ${mood}/5; energy: ${energy}/5`,
                      {
                        moodScore: Number(mood),
                        energyScore: Number(energy),
                        epistemicStatus: "self_report",
                      },
                      state.preferences.approvedContext ? "approved" : "local",
                    )
                    .then(state.refresh)
                    .then(() => {
                      setCheck(false);
                      setText("");
                    })
                    .catch(showError)
                }
              />
            </Note>
          )}
          {records
            .filter(
              (r) =>
                r.kind === "Mood" ||
                (r.kind === "Claim" && r.data.category === "emotion"),
            )
            .map((r) => (
              <Pressable
                key={r.id}
                onPress={() =>
                  router.push({
                    pathname: "/source/[id]",
                    params: { id: r.id },
                  })
                }
                style={{
                  padding: 16,
                  borderLeftWidth: 3,
                  borderLeftColor: colors.blue,
                  gap: 6,
                }}
              >
                <Text style={shared.muted}>
                  {new Date(r.eventAt).toLocaleString()} ·{" "}
                  {r.synthetic ? "Sample · " : ""}
                  {String(r.data.epistemicStatus ?? "self_report").replaceAll(
                    "_",
                    " ",
                  )}
                </Text>
                <Text style={shared.body}>{r.text}</Text>
                <Text style={shared.muted}>
                  {r.data.energy
                    ? `Energy: ${r.data.energy}`
                    : "Open original →"}
                </Text>
              </Pressable>
            ))}
        </>
      ) : null}
      {tab === "Changes" ? (
        <>
          <Note color={colors.mint}>
            <Text style={shared.title}>Then → now</Text>
            <Text style={shared.body}>
              Compare this {mode} with the previous one. BeMe retrieves both
              periods and explains meaningful changes with sources.
            </Text>
            <Button
              title="Explore what changed"
              disabled={state.busy}
              onPress={() => {
                const previous = periodRange(mode, offset - 1);
                void ask(
                  `Compare my recorded experiences from ${previous.from} up to ${previous.to} with ${from} up to ${to}, timezone ${Intl.DateTimeFormat().resolvedOptions().timeZone}. Traverse relevant decisions, actions, goals and feelings. Explain what changed, what did not, sources and gaps. Save a source-linked Review with period comparison and these dates. Do not assume improvement.`,
                ).catch(showError);
              }}
            />
          </Note>
          {state.featureRecords
            .filter(
              (r) =>
                r.kind === "Review" &&
                r.data.period === "comparison" &&
                r.data.state !== "dismissed",
            )
            .map((r) => (
              <FeatureCard key={r.id} record={r} />
            ))}
        </>
      ) : null}
      {tab === "Patterns" ? (
        <>
          <Text style={shared.body}>
            Possible patterns, grounded in your recorded words.
          </Text>
          {state.featureRecords
            .filter((r) => r.kind === "Pattern" && r.data.state !== "dismissed")
            .map((r) => (
              <FeatureCard key={r.id} record={r} />
            ))}
          <Button
            title="Explore patterns in this period"
            disabled={state.busy}
            onPress={() =>
              void ask(
                `Look for useful recurring patterns in my recorded history from ${from} to ${to}. Search and traverse the actual graph, include exceptions and unknown days, keep explanations tentative, and propose a Pattern only when supported by multiple separate moments. No fixed lifestyle categories or causal claims.`,
              ).catch(showError)
            }
          />
          <Button
            title="Open the actual memory graph"
            secondary
            onPress={() => router.push("/graph")}
          />
        </>
      ) : null}
      {tab === "Reviews" ? (
        <>
          <Note color={colors.lilac}>
            <Text style={shared.title}>My {mode}</Text>
            <Text style={shared.body}>
              A concise catch-up: what stood out, what felt difficult, what
              helped according to you, and goal/habit updates.
            </Text>
            <Button
              title={
                state.busy ? "BeMe is working…" : `Create this ${mode}'s review`
              }
              disabled={state.busy}
              onPress={() =>
                void ask(
                  `Prepare my ${mode} status review for ${from} up to but not including ${to}, in ${Intl.DateTimeFormat().resolvedOptions().timeZone}. Paginate the period history and traverse related goals, habits, actions and moods. Save an organizeLife Review with period=${mode}, from=${from}, to=${to}, concise sections for meaningful moments, difficulties, reported helpful things and unfinished threads. Cite sources and disclose missing days. Never invent a progress percentage. Suggest one optional next step only if useful.`,
                ).catch(showError)
              }
            />
          </Note>
          {reviews.map((r) => (
            <FeatureCard key={r.id} record={r} />
          ))}
          <Text style={shared.title}>Other saved reviews</Text>
          {state.featureRecords
            .filter(
              (r) =>
                r.kind === "Review" &&
                !reviews.some((x) => x.id === r.id) &&
                r.data.state !== "dismissed",
            )
            .slice(0, 12)
            .map((r) => (
              <FeatureCard key={r.id} record={r} />
            ))}
        </>
      ) : null}
      {!records.length && (
        <Text style={shared.muted}>
          No recorded moments in this range. Missing records do not mean nothing
          happened.
        </Text>
      )}
      {Boolean(rangeError) && (
        <Text style={{ color: colors.red }}>{rangeError}</Text>
      )}
      <Text style={shared.muted}>
        Up to 2,000 records shown per selected period. BeMe can retrieve
        additional pages in conversation.
      </Text>
    </ScrollView>
  );
}
