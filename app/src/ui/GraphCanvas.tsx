import React, { useEffect, useMemo, useRef, useState } from "react";
import { PanResponder, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, G, Line, Text as SvgText } from "react-native-svg";
import type { Kind, StoredRecord } from "../domain/types";
import { layoutGraph, type VisualGraph } from "../domain/visual-graph";
export const graphColors: Partial<Record<Kind, string>> = {
  Entity: "#86BCFA",
  Claim: "#EDC88E",
  Message: "#A3A0FF",
  Attachment: "#B4BECF",
  Reflection: "#C8AFF5",
  EvidenceRequest: "#F2ACB2",
  Profile: "#BBDCE6",
  Goal: "#8AD4BC",
  Habit: "#8AD4BC",
  Mood: "#EDC88E",
  Action: "#B8D9EE",
  Step: "#8AD4BC",
  Pattern: "#F2ACB2",
  Review: "#C8AFF5",
  Conversation: "#8297B6",
  Reminder: "#F2ACB2",
  Reward: "#EDC88E",
  Ledger: "#B4BECF",
};
export function GraphCanvas({
  graph,
  selected,
  onSelect,
}: {
  graph: VisualGraph;
  selected?: string;
  onSelect: (r: StoredRecord) => void;
}) {
  const nodes = useMemo(() => layoutGraph(graph.records, graph.edges), [graph]);
  const [view, setView] = useState({ x: 0, y: 0, size: 1000 }),
    [width, setWidth] = useState(360),
    [labels, setLabels] = useState(false);
  const viewRef = useRef(view),
    start = useRef(view),
    pinch = useRef(0);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);
  // PanResponder registers these callbacks; it invokes them only on touch events.
  const pan = useMemo(
    () =>
      // eslint-disable-next-line react-hooks/refs
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          Math.abs(g.dx) + Math.abs(g.dy) > 7 || g.numberActiveTouches > 1,
        onPanResponderGrant: (e) => {
          start.current = viewRef.current;
          const t = e.nativeEvent.touches;
          pinch.current =
            t.length > 1
              ? Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY)
              : 0;
        },
        onPanResponderMove: (e, g) => {
          const t = e.nativeEvent.touches;
          if (t.length > 1) {
            const distance = Math.hypot(
              t[0].pageX - t[1].pageX,
              t[0].pageY - t[1].pageY,
            );
            if (!pinch.current) {
              pinch.current = distance;
              start.current = viewRef.current;
            }
            const size = Math.max(
              180,
              Math.min(
                1800,
                (start.current.size * pinch.current) / Math.max(distance, 1),
              ),
            );
            setView({
              x: start.current.x + (start.current.size - size) / 2,
              y: start.current.y + (start.current.size - size) / 2,
              size,
            });
          } else
            setView({
              ...start.current,
              x: start.current.x - (g.dx * start.current.size) / width,
              y: start.current.y - (g.dy * start.current.size) / width,
            });
        },
      }),
    [width],
  );
  const byId = new Map(nodes.map((n) => [n.record.id, n]));
  const adjacent = new Set(
    graph.edges
      .filter((e) => e.from === selected || e.to === selected)
      .flatMap((e) => [e.from, e.to]),
  );
  const zoom = (factor: number) =>
    setView((v) => {
      const size = Math.max(180, Math.min(1800, v.size * factor));
      return {
        x: v.x + (v.size - size) / 2,
        y: v.y + (v.size - size) / 2,
        size,
      };
    });
  return (
    <View
      style={styles.frame}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      <View style={{ flex: 1 }} {...pan.panHandlers}>
        <Svg
          width="100%"
          height="100%"
          viewBox={`${view.x} ${view.y} ${view.size} ${view.size}`}
        >
          {graph.edges.map((e, i) => {
            const a = byId.get(e.from),
              b = byId.get(e.to);
            if (!a || !b) return null;
            const highlighted = selected === e.from || selected === e.to;
            return (
              <G key={`${e.from}:${e.to}:${e.type}:${i}`}>
                <Line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={highlighted ? "#91BCE9" : "#4B607A"}
                  strokeWidth={highlighted ? 2 : 0.8}
                  opacity={
                    selected && !highlighted ? 0.08 : highlighted ? 0.85 : 0.3
                  }
                  strokeDasharray={e.type === "SUPERSEDES" ? "5 5" : undefined}
                />
                {highlighted && view.size < 650 && (
                  <SvgText
                    x={(a.x + b.x) / 2}
                    y={(a.y + b.y) / 2 - 5}
                    fontSize={9}
                    fill="#BECADF"
                  >
                    {e.type.replaceAll("_", " ").toLowerCase()}
                  </SvgText>
                )}
              </G>
            );
          })}
          {nodes.map((n) => {
            const focused = selected === n.record.id,
              dim = selected && !focused && !adjacent.has(n.record.id);
            const radius =
              n.record.kind === "Entity"
                ? 10 + Math.min(8, n.degree / 10)
                : n.record.kind === "Reflection"
                  ? 11
                  : 6;
            return (
              <G
                key={n.record.id}
                opacity={dim ? 0.25 : 1}
                onPress={() => onSelect(n.record)}
                accessibilityRole="button"
                accessibilityLabel={`${n.record.kind}: ${n.record.text.slice(0, 80)}`}
              >
                <Circle
                  cx={n.x}
                  cy={n.y}
                  r={Math.max(radius + 8, 16)}
                  fill="transparent"
                />
                {focused && (
                  <Circle
                    cx={n.x}
                    cy={n.y}
                    r={radius + 7}
                    stroke="#FFFFFF"
                    strokeWidth={2}
                    fill="none"
                  />
                )}
                <Circle
                  cx={n.x}
                  cy={n.y}
                  r={radius}
                  fill={graphColors[n.record.kind] ?? "#FFFFFF"}
                  opacity={n.record.current ? 1 : 0.4}
                />
                {(labels ||
                  focused ||
                  (view.size < 600 &&
                    (!selected || adjacent.has(n.record.id)))) && (
                  <SvgText
                    x={n.x + radius + 5}
                    y={n.y + 4}
                    fontSize={focused ? 14 : 11}
                    fill="#E5EDF8"
                  >{`${n.record.kind} · ${n.record.text.slice(0, focused ? 40 : 20)}`}</SvgText>
                )}
              </G>
            );
          })}
        </Svg>
      </View>
      {!nodes.length && (
        <Text style={styles.empty}>No records in this view yet.</Text>
      )}
      <View style={styles.controls}>
        {[
          ["−", () => zoom(1.3), "Zoom out"],
          ["+", () => zoom(0.77), "Zoom in"],
          ["Fit", () => setView({ x: 0, y: 0, size: 1000 }), "Fit graph"],
          [
            labels ? "Less text" : "Labels",
            () => setLabels((v) => !v),
            "Toggle graph labels",
          ],
        ].map(([label, action, accessibilityLabel]) => (
          <Pressable
            key={String(label)}
            accessibilityRole="button"
            accessibilityLabel={String(accessibilityLabel)}
            onPress={action as () => void}
            style={styles.control}
          >
            <Text style={styles.controlText}>{String(label)}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  frame: {
    flex: 1,
    minHeight: 250,
    backgroundColor: "#101A29",
    overflow: "hidden",
  },
  controls: {
    position: "absolute",
    bottom: 12,
    left: 12,
    flexDirection: "row",
    gap: 6,
  },
  control: {
    minWidth: 44,
    minHeight: 44,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#25374D",
    borderRadius: 12,
  },
  controlText: { color: "#F0F5FC", fontWeight: "600", fontSize: 14 },
  empty: {
    position: "absolute",
    alignSelf: "center",
    top: "35%",
    color: "#C3CDDA",
  },
});
