import React, { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, View } from "react-native";
import Svg, { Circle, Ellipse, G, Path } from "react-native-svg";

export function Companion({
  size = 220,
  mood = "hello",
}: {
  size?: number;
  mood?: "hello" | "listening" | "thinking" | "win";
}) {
  const [motion] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let animation: Animated.CompositeAnimation | undefined,
      live = true;
    const apply = (reduced: boolean) => {
      animation?.stop();
      motion.setValue(0);
      if (!reduced && live) {
        animation = Animated.sequence([
          Animated.timing(motion, {
            toValue: 1,
            duration: 320,
            useNativeDriver: true,
          }),
          Animated.spring(motion, {
            toValue: 0,
            useNativeDriver: true,
            speed: 10,
            bounciness: 5,
          }),
        ]);
        animation.start();
      }
    };
    void AccessibilityInfo.isReduceMotionEnabled().then(apply);
    const sub = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      apply,
    );
    return () => {
      live = false;
      animation?.stop();
      sub.remove();
    };
  }, [mood, motion]);
  return (
    <Animated.View
      accessible
      accessibilityLabel={`BeMe companion${mood === "listening" ? ", microphone active" : ""}`}
      style={{
        width: size,
        height: size,
        transform: [
          {
            translateY: motion.interpolate({
              inputRange: [0, 1],
              outputRange: [0, mood === "win" ? -14 : -5],
            }),
          },
          {
            rotate: motion.interpolate({
              inputRange: [0, 1],
              outputRange: ["0deg", mood === "thinking" ? "-6deg" : "4deg"],
            }),
          },
        ],
      }}
    >
      <Svg width={size} height={size} viewBox="0 0 240 240">
        <Ellipse cx={122} cy={211} rx={85} ry={12} fill="#ECE3D4" />
        <Path
          d="M32 211 Q28 191 20 187 L23 209 M32 211 Q39 191 48 192 L36 213"
          fill="#BFE1CF"
        />
        <Path
          d="M87 169 Q77 189 83 207 M147 169 Q145 190 161 207"
          fill="none"
          stroke="#302E38"
          strokeWidth={6}
          strokeLinecap="round"
        />
        <Path
          d="M78 204 Q65 211 71 217 L100 217 Q101 209 89 203 M153 205 Q151 213 157 217 L185 217 Q186 210 165 203"
          fill="#8792EE"
          stroke="#555CCD"
          strokeWidth={2}
        />
        <Path
          d="M78 210 L91 210 M160 211 L172 211"
          stroke="white"
          strokeWidth={2}
        />
        <Path
          d="M60 118 Q34 124 34 151"
          stroke="#302E38"
          strokeWidth={5}
          fill="none"
          strokeLinecap="round"
        />
        <Circle cx={34} cy={152} r={7} fill="#302E38" />
        <Path
          d={
            mood === "thinking"
              ? "M177 118 Q197 151 148 143"
              : mood === "listening"
                ? "M178 116 Q209 109 193 78"
                : "M179 113 Q212 109 211 67"
          }
          stroke="#302E38"
          strokeWidth={5}
          fill="none"
          strokeLinecap="round"
        />
        <Path
          d="M69 54 Q60 52 58 66 L51 157 Q51 173 68 175 L164 174 Q181 173 183 157 L187 76 L154 43 Z"
          fill="#FFF2CE"
          stroke="#302E38"
          strokeWidth={4}
          strokeLinejoin="round"
        />
        <Path
          d="M154 44 L151 65 Q151 79 185 76 Z"
          fill="#929BF0"
          stroke="#302E38"
          strokeWidth={3}
          strokeLinejoin="round"
        />
        <Path
          d="M84 91 Q93 84 101 89 M128 86 Q140 80 148 88"
          stroke="#302E38"
          strokeWidth={3.5}
          strokeLinecap="round"
          fill="none"
        />
        {mood === "win" ? (
          <G>
            <Path
              d="M87 110 Q94 100 102 109 M130 107 Q137 98 144 108"
              stroke="#302E38"
              strokeWidth={3}
              fill="none"
            />
          </G>
        ) : (
          <G>
            <Ellipse cx={96} cy={109} rx={4.5} ry={8} fill="#302E38" />
            <Ellipse cx={138} cy={106} rx={4.5} ry={8} fill="#302E38" />
          </G>
        )}
        <Path
          d="M107 129 Q118 143 130 126"
          fill="none"
          stroke="#302E38"
          strokeWidth={3}
          strokeLinecap="round"
        />
        <Path
          d="M77 123 L73 130 M84 123 L80 131 M91 124 L87 132"
          stroke="#F17B65"
          strokeWidth={3}
          strokeLinecap="round"
        />
        {mood !== "thinking" && (
          <Path
            d="M210 69 L207 58 M212 66 L217 55 M215 68 L224 60"
            stroke="#302E38"
            strokeWidth={4}
            strokeLinecap="round"
          />
        )}
        <Path
          d="M34 55 L27 46 M39 49 L36 37 M197 39 L205 30 M203 47 L217 43"
          stroke="#F17B65"
          strokeWidth={4}
          strokeLinecap="round"
        />
      </Svg>
    </Animated.View>
  );
}
export function DoodleLine() {
  return (
    <View
      style={{
        width: 85,
        height: 4,
        backgroundColor: "#F17B65",
        borderRadius: 5,
        transform: [{ rotate: "-3deg" }],
        marginTop: 4,
      }}
    />
  );
}
