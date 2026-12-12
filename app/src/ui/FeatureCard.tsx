import { Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { life, useBeMe } from "../state/BeMeProvider";
import { localDay } from "../domain/life";
import type { StoredRecord } from "../domain/types";
import { Button, Note, showError } from "./Controls";
import { colors, shared } from "./theme";
export function FeatureCard({ record: r }: { record: StoredRecord }) {
  const state = useBeMe();
  const change = async (s: string) => {
    if (
      r.kind === "Action" &&
      s === "active" &&
      typeof r.data.targetId === "string"
    ) {
      await life.checkIn(
        r.data.targetId,
        r.text,
        String(r.data.outcome ?? "unknown"),
        String(r.data.day ?? localDay(new Date(r.eventAt))),
        Boolean(state.preferences.pointsEnabled),
      );
      await life.accept(r.id, "confirmed");
    } else await life.accept(r.id, s);
    await state.refresh();
  };
  return (
    <Note
      color={
        r.data.state === "proposed"
          ? colors.butter
          : r.kind === "Habit"
            ? colors.mint
            : colors.lilac
      }
    >
      <Text style={shared.muted}>
        {r.kind} · {String(r.data.state ?? "recorded").replaceAll("_", " ")}
        {r.synthetic ? " · Sample history" : ""}
      </Text>
      <Text
        style={[
          shared.body,
          { fontSize: 19, fontFamily: "Nunito_800ExtraBold" },
        ]}
      >
        {String(r.data.title ?? r.text)}
      </Text>
      {Boolean(r.data.title) && <Text style={shared.body}>{r.text}</Text>}
      {[
        "why",
        "start",
        "end",
        "cue",
        "replacement",
        "plan",
        "outcome",
        "mood",
        "energy",
        "from",
        "to",
      ].map((key) =>
        r.data[key] !== undefined ? (
          <Text key={key} style={shared.body}>
            {key[0].toUpperCase() + key.slice(1)}: {String(r.data[key])}
          </Text>
        ) : null,
      )}
      {Array.isArray(r.data.resources) &&
        (r.data.resources as string[]).map((text, i) => (
          <Text key={i} selectable style={shared.body}>
            {text}
          </Text>
        ))}
      {r.data.state === "proposed" ? (
        <View style={{ gap: 8 }}>
          <Button
            title={
              r.kind === "Pattern"
                ? "Fits my experience"
                : r.kind === "Action"
                  ? "Confirm this update"
                  : r.kind === "Reminder"
                    ? "Approve reminder"
                    : "Keep this"
            }
            disabled={state.busy}
            onPress={() => void change("active").catch(showError)}
          />
          <Button
            title="Not quite"
            secondary
            disabled={state.busy}
            onPress={() => void change("dismissed").catch(showError)}
          />
        </View>
      ) : null}
      {["Goal", "Habit", "Step"].includes(r.kind) &&
        r.data.state === "active" && (
          <View style={{ gap: 8 }}>
            <Button
              title="Add an update"
              onPress={() =>
                router.push({
                  pathname: "/life",
                  params: { id: r.id, update: "yes" },
                })
              }
              disabled={state.busy}
            />
            <View style={shared.row}>
              <Pressable
                style={{ paddingVertical: 12 }}
                disabled={state.busy}
                onPress={() => void change("paused").catch(showError)}
              >
                <Text style={{ color: colors.blue }}>Pause</Text>
              </Pressable>
              <Pressable
                style={{ paddingVertical: 12 }}
                disabled={state.busy}
                onPress={() => void change("completed").catch(showError)}
              >
                <Text style={{ color: colors.blue }}>Mark complete</Text>
              </Pressable>
            </View>
          </View>
        )}
      {r.data.state === "paused" && (
        <Button
          title="Resume"
          secondary
          disabled={state.busy}
          onPress={() => void change("active").catch(showError)}
        />
      )}
      <View style={shared.row}>
        <Pressable
          accessibilityRole="button"
          style={{ paddingVertical: 12 }}
          onPress={() =>
            router.push({ pathname: "/source/[id]", params: { id: r.id } })
          }
        >
          <Text style={{ color: colors.blue, fontWeight: "600" }}>
            Sources & details →
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          style={{ paddingVertical: 12 }}
          disabled={state.busy}
          onPress={() =>
            void state
              .send(
                `I'd like to revise this ${r.kind.toLowerCase()} (record ${r.id}): ${r.text}. Ask what I would change.`,
              )
              .then(() => router.push("/"))
              .catch(showError)
          }
        >
          <Text style={{ color: colors.blue }}>Discuss</Text>
        </Pressable>
      </View>
      {Array.isArray(r.data.counterexampleIds) &&
        (r.data.counterexampleIds as string[]).length > 0 && (
          <Text style={shared.muted}>
            Includes {(r.data.counterexampleIds as string[]).length} different
            or contrary moment(s), available in details.
          </Text>
        )}
    </Note>
  );
}
