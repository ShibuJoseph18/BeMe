import {
  Alert,
  Pressable,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { colors, shared } from "./theme";
export function Button({
  title,
  onPress,
  secondary = false,
  disabled = false,
}: {
  title: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[
        shared.button,
        secondary && {
          backgroundColor: "transparent",
          borderWidth: 1,
          borderColor: colors.line,
        },
        disabled && { opacity: 0.45 },
      ]}
    >
      <Text style={[shared.buttonText, secondary && { color: colors.ink }]}>
        {title}
      </Text>
    </Pressable>
  );
}
export function IconButton({
  name,
  label,
  onPress,
  filled = false,
  disabled = false,
  tone,
}: {
  name: React.ComponentProps<typeof Feather>["name"];
  label: string;
  onPress: () => void;
  filled?: boolean;
  disabled?: boolean;
  tone?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: 48,
        minWidth: 48,
        justifyContent: "center",
        alignItems: "center",
        borderRadius: 24,
        backgroundColor: filled ? colors.coral : "transparent",
        opacity: disabled ? 0.4 : 1,
      }}
    >
      <Feather
        name={name}
        size={23}
        color={tone ?? (filled ? "#FFFFFF" : colors.ink)}
      />
    </Pressable>
  );
}
export function Note({
  children,
  color = colors.lilac,
  style,
}: {
  children: React.ReactNode;
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        { backgroundColor: color, borderRadius: 22, padding: 18, gap: 10 },
        style,
      ]}
    >
      {children}
    </View>
  );
}
export function Tabs<T extends string>({
  values,
  value,
  onChange,
}: {
  values: T[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {values.map((v) => (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: v === value }}
          key={v}
          onPress={() => onChange(v)}
          style={{
            minHeight: 44,
            paddingHorizontal: 16,
            borderRadius: 22,
            backgroundColor: v === value ? colors.blue : "#F0EBE2",
            justifyContent: "center",
          }}
        >
          <Text
            style={{
              color: v === value ? "#FFFFFF" : colors.ink,
              fontWeight: "600",
            }}
          >
            {v}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
export const showError = (error: unknown) =>
  Alert.alert(
    "Could not finish",
    error instanceof Error ? error.message : "Please try again.",
  );
