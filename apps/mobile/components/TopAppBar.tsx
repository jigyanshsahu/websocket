import React from "react";
import { Pressable, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { webBlur } from "../constants/theme";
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
    <View
      className="flex-row items-center justify-between px-5 py-2.5"
      style={[{ backgroundColor: colors.surface + "CC" }, webBlur(12)]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Menu"
        onPress={onMenuPress}
        className="w-10 h-10 rounded-full items-center justify-center"
        style={({ pressed }) => [
          tintedIcons && { backgroundColor: colors.primaryFixed },
          pressed && { opacity: 0.72, transform: [{ scale: 0.94 }] },
        ]}
      >
        <MaterialIcons
          name="menu"
          size={22}
          color={tintedIcons ? colors.onPrimaryFixed : colors.onSurface}
        />
      </Pressable>

      <View className="flex-row items-center gap-2.5">
        <KryptLogo size={26} />
        <Text
          className="font-heading text-[22px] leading-7 tracking-[-0.4px]"
          style={{ color: tintedIcons ? colors.primary : colors.onSurface }}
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
        className="w-10 h-10 rounded-full items-center justify-center"
        style={({ pressed }) => [
          tintedIcons && { backgroundColor: colors.secondaryFixed },
          pressed && { opacity: 0.72, transform: [{ scale: 0.94 }] },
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
