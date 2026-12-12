import React, { useState } from "react";
import { Alert, ScrollView, Text, TextInput, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { life, useBeMe } from "../state/BeMeProvider";
import { localDay } from "../domain/life";
import { Button, Note, Tabs, showError } from "../ui/Controls";
import { FeatureCard } from "../ui/FeatureCard";
import { Companion } from "../ui/Companion";
import { colors, shared } from "../ui/theme";
export default function LifeScreen() {
  const state = useBeMe(),
    params = useLocalSearchParams<{ id?: string; update?: string }>(),
    [tab, setTab] = useState("Goals"),
    [adding, setAdding] = useState(false),
    [text, setText] = useState(""),
    [why, setWhy] = useState(""),
    [cue, setCue] = useState(""),
    [plan, setPlan] = useState(""),
    [cost, setCost] = useState("50"),
    [startDate, setStartDate] = useState(""),
    [endDate, setEndDate] = useState(""),
    [resources, setResources] = useState(""),
    [day, setDay] = useState(localDay()),
    [outcome, setOutcome] = useState("tried"),
    [working, setWorking] = useState(false);
  const target = state.featureRecords.find((r) => r.id === params.id),
    kind = tab === "Habits" ? "Habit" : tab === "Rewards" ? "Reward" : "Goal";
  const records = state.featureRecords.filter(
    (r) => r.kind === kind && r.data.state !== "dismissed",
  );
  const balance = state.featureRecords
    .filter((r) => r.kind === "Ledger")
    .reduce((s, r) => s + Number(r.data.amount ?? 0), 0);
  const save = async () => {
    setWorking(true);
    try {
      if (target && params.update === "yes") {
        if (
          !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
          day > localDay() ||
          Number.isNaN(Date.parse(day))
        )
          throw new Error("Use a valid date up to today.");
        await life.checkIn(
          target.id,
          text.trim() || `${outcome}: ${target.text}`,
          outcome,
          day,
          Boolean(state.preferences.pointsEnabled),
        );
        await state.refresh();
        router.setParams({ id: "", update: "" });
      } else {
        if (
          kind === "Reward" &&
          (!Number.isInteger(Number(cost)) || Number(cost) <= 0)
        )
          throw new Error("Choose a positive whole-number point cost.");
        await life.create(
          kind,
          text,
          {
            why,
            cue,
            plan,
            replacement: plan,
            cost: kind === "Reward" ? Number(cost) : undefined,
            start: startDate || undefined,
            end: endDate || undefined,
            resources: resources
              .split("\n")
              .map((v) => v.trim())
              .filter(Boolean),
            pointRule: "10 per tried/completed target/day when points enabled",
          },
          state.preferences.approvedContext ? "approved" : "local",
        );
        await state.refresh();
        setAdding(false);
      }
      setText("");
      setWhy("");
      setCue("");
      setPlan("");
    } catch (e) {
      showError(e);
    } finally {
      setWorking(false);
    }
  };
  return (
    <ScrollView
      style={shared.page}
      contentContainerStyle={{ padding: 22, paddingBottom: 60, gap: 18 }}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={shared.title}>
        {target && params.update === "yes"
          ? "Your update"
          : "Small steps, your way"}
      </Text>
      {target && params.update === "yes" ? (
        <>
          <Text style={shared.body}>{target.text}</Text>
          <TextInput
            style={shared.input}
            accessibilityLabel="Action date"
            value={day}
            onChangeText={setDay}
            placeholder="YYYY-MM-DD"
          />
          <Tabs
            values={["tried", "completed", "rest", "not_completed", "unknown"]}
            value={outcome}
            onChange={setOutcome}
          />
          <TextInput
            accessibilityLabel="What happened"
            multiline
            value={text}
            onChangeText={setText}
            placeholder="What happened? A few words is enough."
            style={[shared.input, { minHeight: 100 }]}
          />
          <Text style={shared.muted}>
            Your report will be linked to this goal or habit.{" "}
            {state.preferences.pointsEnabled
              ? "Trying or completing it earns 10 points, once per target/day."
              : "Points are off; enable them in Settings if useful."}
          </Text>
          <Button
            title="Save update"
            disabled={working || state.busy}
            onPress={() => void save()}
          />
          <Button
            title="Cancel"
            secondary
            onPress={() => router.setParams({ id: "", update: "" })}
          />
        </>
      ) : (
        <>
          <Tabs
            values={["Goals", "Habits", "Rewards", "Next steps", "Nudges"]}
            value={tab}
            onChange={(v) => {
              setTab(v);
              setAdding(false);
            }}
          />
          {tab === "Rewards" && (
            <Note color={colors.butter}>
              <Text style={[shared.title, { fontSize: 34 }]}>
                {balance} points
              </Text>
              <Text style={shared.muted}>
                For the steps you chose. Rewards are personal plans, not
                purchases.
              </Text>
              {!state.preferences.pointsEnabled && (
                <Button
                  title="Enable points in Settings"
                  secondary
                  onPress={() => router.push("/settings")}
                />
              )}
            </Note>
          )}
          {tab === "Nudges" ? (
            <>
              <Text style={shared.body}>
                Reminders BeMe proposed from your conversations. Approve a time,
                then enable notifications in Settings.
              </Text>
              {state.featureRecords
                .filter(
                  (r) => r.kind === "Reminder" && r.data.state !== "dismissed",
                )
                .map((r) => (
                  <FeatureCard key={r.id} record={r} />
                ))}
              <Button
                title="Notification settings"
                secondary
                onPress={() => router.push("/settings")}
              />
            </>
          ) : tab === "Next steps" ? (
            <>
              {state.featureRecords
                .filter(
                  (r) => r.kind === "Step" && r.data.state !== "dismissed",
                )
                .map((r) => (
                  <FeatureCard key={r.id} record={r} />
                ))}
              <Button
                title="Help me find one small step"
                onPress={() =>
                  void state
                    .send(
                      "Help me choose one manageable next step based on my current goals, circumstances and what has helped before. Retrieve the relevant records, then propose a Step if useful.",
                    )
                    .then(() => router.push("/"))
                    .catch(showError)
                }
              />
            </>
          ) : (
            <>
              {!adding && (
                <Button
                  title={`Add ${kind.toLowerCase()}`}
                  onPress={() => setAdding(true)}
                />
              )}{" "}
              {adding && (
                <Note color={colors.butter}>
                  <Text style={shared.title}>
                    {kind === "Habit"
                      ? "A habit I want to change"
                      : `A new ${kind.toLowerCase()}`}
                  </Text>
                  <TextInput
                    accessibilityLabel={`${kind} name`}
                    value={text}
                    onChangeText={setText}
                    placeholder={
                      kind === "Habit"
                        ? "What would you like to change or strengthen?"
                        : "Give it a name"
                    }
                    style={shared.input}
                  />
                  {kind === "Reward" ? (
                    <>
                      <Text style={shared.body}>Point cost</Text>
                      <TextInput
                        accessibilityLabel="Reward point cost"
                        keyboardType="number-pad"
                        value={cost}
                        onChangeText={setCost}
                        style={shared.input}
                      />
                    </>
                  ) : (
                    <>
                      <TextInput
                        accessibilityLabel="Start date"
                        placeholder="Start date · YYYY-MM-DD (optional)"
                        value={startDate}
                        onChangeText={setStartDate}
                        style={shared.input}
                      />
                      <TextInput
                        accessibilityLabel="Target date"
                        placeholder="Target date · YYYY-MM-DD (optional)"
                        value={endDate}
                        onChangeText={setEndDate}
                        style={shared.input}
                      />
                      <TextInput
                        accessibilityLabel="Resources and links"
                        placeholder="Resources or links · one per line"
                        value={resources}
                        onChangeText={setResources}
                        multiline
                        style={shared.input}
                      />
                      <TextInput
                        accessibilityLabel="Why this matters"
                        value={why}
                        onChangeText={setWhy}
                        placeholder="Why does this matter to you?"
                        style={shared.input}
                      />
                      {kind === "Habit" && (
                        <TextInput
                          accessibilityLabel="Habit cue"
                          value={cue}
                          onChangeText={setCue}
                          placeholder="When does it usually happen?"
                          style={shared.input}
                        />
                      )}
                      <TextInput
                        accessibilityLabel="Small action or replacement plan"
                        value={plan}
                        onChangeText={setPlan}
                        placeholder={
                          kind === "Habit"
                            ? "What could you try instead?"
                            : "One small action or resource link"
                        }
                        style={shared.input}
                      />
                    </>
                  )}
                  <Button
                    title="Save"
                    disabled={working || state.busy}
                    onPress={() => void save()}
                  />
                  <Button
                    title="Cancel"
                    secondary
                    onPress={() => setAdding(false)}
                  />
                </Note>
              )}
              {records.length === 0 && !adding && (
                <View style={{ alignItems: "center", gap: 10, padding: 20 }}>
                  <Companion size={140} />
                  <Text style={shared.body}>
                    Start with something that matters to you.
                  </Text>
                  <Text style={shared.muted}>
                    You can also tell BeMe naturally in conversation.
                  </Text>
                </View>
              )}
              {records.map((r) =>
                r.kind === "Reward" ? (
                  <Note key={r.id} color={colors.mint}>
                    <Text
                      style={[
                        shared.body,
                        { fontFamily: "Nunito_800ExtraBold", fontSize: 20 },
                      ]}
                    >
                      {r.text}
                    </Text>
                    <Text style={shared.muted}>
                      {Number(r.data.cost)} points ·{" "}
                      {balance >= Number(r.data.cost)
                        ? "Available"
                        : "Keep taking small steps"}
                    </Text>
                    <Button
                      title="Choose this reward"
                      disabled={
                        working || state.busy || balance < Number(r.data.cost)
                      }
                      onPress={() =>
                        Alert.alert(
                          "Choose this reward?",
                          `${r.text} · ${r.data.cost} points will be deducted. This records your personal choice; it does not buy anything.`,
                          [
                            { text: "Cancel" },
                            {
                              text: "Choose",
                              onPress: () => {
                                setWorking(true);
                                void life
                                  .redeem(r.id)
                                  .then(state.refresh)
                                  .catch(showError)
                                  .finally(() => setWorking(false));
                              },
                            },
                          ],
                        )
                      }
                    />
                  </Note>
                ) : (
                  <FeatureCard key={r.id} record={r} />
                ),
              )}
              {tab === "Rewards" && (
                <>
                  <Text style={shared.title}>Recent points</Text>
                  {state.featureRecords
                    .filter((r) => r.kind === "Ledger")
                    .slice(0, 30)
                    .map((r) => (
                      <View key={r.id} style={shared.row}>
                        <Text style={[shared.muted, { flex: 1 }]}>
                          {r.text} ·{" "}
                          {new Date(r.recordedAt).toLocaleDateString()}
                        </Text>
                        <Text style={shared.body}>
                          {Number(r.data.amount) > 0 ? "+" : ""}
                          {String(r.data.amount)}
                        </Text>
                      </View>
                    ))}
                </>
              )}
              {tab !== "Rewards" && (
                <>
                  <Text style={shared.title}>Recent updates</Text>
                  {state.featureRecords
                    .filter((r) => r.kind === "Action")
                    .slice(0, 20)
                    .map((r) => (
                      <Note key={r.id} color="#F3EEE6">
                        <Text style={shared.body}>{r.text}</Text>
                        <Text style={shared.muted}>
                          {String(
                            r.data.day ??
                              new Date(r.eventAt).toLocaleDateString(),
                          )}{" "}
                          · {String(r.data.outcome)} · self-reported
                        </Text>
                        {r.data.state === "proposed" ? (
                          <FeatureCard record={r} />
                        ) : (
                          <Button
                            title="Correct: undo this update"
                            secondary
                            disabled={state.busy}
                            onPress={() =>
                              void life
                                .undoAction(r.id)
                                .then(state.refresh)
                                .catch(showError)
                            }
                          />
                        )}
                      </Note>
                    ))}
                </>
              )}
            </>
          )}
        </>
      )}
    </ScrollView>
  );
}
