import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { Pressable, Text, View } from "react-native";
import { colors, shared } from "./theme";
export function AudioClip({ uri }: { uri: string }) {
  const player = useAudioPlayer(uri),
    status = useAudioPlayerStatus(player);
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 14,
        paddingVertical: 10,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          status.playing ? "Pause recording" : "Play recording"
        }
        onPress={() => {
          if (status.playing) player.pause();
          else {
            if (status.didJustFinish) void player.seekTo(0);
            player.play();
          }
        }}
        style={{
          backgroundColor: colors.lilac,
          paddingHorizontal: 20,
          paddingVertical: 14,
          borderRadius: 24,
        }}
      >
        <Text style={{ color: colors.ink, fontWeight: "600" }}>
          {status.playing ? "Pause" : "Play voice"}
        </Text>
      </Pressable>
      <Text style={shared.muted}>
        {Math.floor(status.currentTime ?? 0)} /{" "}
        {Math.ceil(status.duration ?? 0)} sec
      </Text>
    </View>
  );
}
