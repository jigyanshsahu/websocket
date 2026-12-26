import React, { useState } from "react";
import { Image, StyleProp, StyleSheet, Text, View, ViewStyle } from "react-native";
import { Colors, FontFamilies } from "../constants/theme";
import { useThemeColors } from "../store/useAppStore";

interface AvatarProps {
  uri?: string;
  name: string;
  size?: number;
  online?: boolean;
  inkBorder?: boolean;
  bgTone?: string;
  style?: StyleProp<ViewStyle>;
}

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

export function Avatar({
  uri,
  name,
  size = 52,
  online = false,
  inkBorder = false,
  bgTone,
  style,
}: AvatarProps) {
  const colors = useThemeColors();
  const [failed, setFailed] = useState(false);

  const dotSize = Math.max(10, Math.round(size * 0.25));

  return (
    <View style={[{ width: size, height: size }, style]}>
      <View
        style={[
          styles.circle,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: bgTone ?? colors.primaryFixed,
          },
          inkBorder && {
            borderWidth: 2,
            borderColor: Colors.light.ink,
          },
        ]}
      >
        {uri && !failed ? (
          <Image
            source={{ uri }}
            style={{ width: size, height: size, borderRadius: size / 2 }}
            resizeMode="cover"
            onError={() => setFailed(true)}
          />
        ) : (
          <Text
            style={[
              styles.initials,
              {
                color: colors.onPrimaryFixed,
                fontSize: Math.round(size * 0.34),
              },
            ]}
          >
            {getInitials(name)}
          </Text>
        )}
      </View>

      {online ? (
        <View
          style={[
            styles.onlineDot,
            {
              width: dotSize,
              height: dotSize,
              borderRadius: dotSize / 2,
              backgroundColor: colors.onlinePink,
              borderColor: colors.surface,
            },
          ]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  initials: {
    fontFamily: FontFamilies.display,
  },
  onlineDot: {
    position: "absolute",
    bottom: 0,
    right: 0,
    borderWidth: 2,
  },
});
