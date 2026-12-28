import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { FontFamilies, webBlur } from "../constants/theme";
import { useThemeColors } from "../store/useAppStore";
import { KryptLogo } from "./KryptLogo";

interface TopAppBarProps {
  title?: string;
  accentPeriod?: boolean;
  tintedIcons?: boolean;
  onMenuPress?: () => void;
  onSearchPress?: () => void;
}

export function TopAppBar({
  title = "Conversations",
  accentPeriod = false,
  tintedIcons = false,
  onMenuPress,
  onSearchPress,
}: TopAppBarProps) {
  const colors = useThemeColors();

  return (
    <View style={[styles.bar, { backgroundColor: colors.surface + "CC" }, webBlur(12)]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Menu"
        onPress={onMenuPress}
        style={({ pressed }) => [
          styles.iconBtn,
          tintedIcons && { backgroundColor: colors.primaryFixed },
          pressed && styles.pressed,
        ]}
      >
        <MaterialIcons
          name="menu"
          size={22}
          color={tintedIcons ? colors.onPrimaryFixed : colors.onSurface}
        />
      </Pressable>

      <View style={styles.titleRow}>
        <KryptLogo size={26} />
        <Text
          style={[
            styles.title,
            { color: tintedIcons ? colors.primary : colors.onSurface },
          ]}
        >
          {title}
          <Text
            style={{
              color: accentPeriod
                ? colors.secondaryContainer
                : tintedIcons
                ? colors.primary
                : colors.onSurface,
            }}
          >
            .
          </Text>
        </Text>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Search"
        onPress={onSearchPress}
        style={({ pressed }) => [
          styles.iconBtn,
          tintedIcons && { backgroundColor: colors.secondaryFixed },
          pressed && styles.pressed,
        ]}
      >
        <MaterialIcons
          name="search"
          size={22}
          color={tintedIcons ? colors.onSecondaryFixed : colors.onSurface}
        />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  title: {
    fontFamily: FontFamilies.display,
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.4,
  },
  pressed: {
    transform: [{ scale: 0.94 }],
    opacity: 0.85,
  },
});
