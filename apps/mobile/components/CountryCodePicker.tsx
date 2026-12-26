import React, { useState } from "react";
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { COUNTRY_CODES } from "../constants/mockData";
import { FontFamilies, inkShadow, Radii } from "../constants/theme";
import { useThemeColors } from "../store/useAppStore";
import { CountryCode } from "../types";

interface CountryCodePickerProps {
  selected: CountryCode;
  onSelect: (country: CountryCode) => void;
}

export function CountryCodePicker({
  selected,
  onSelect,
}: CountryCodePickerProps) {
  const colors = useThemeColors();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Country code ${selected.label}`}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          styles.trigger,
          pressed && { opacity: 0.75 },
        ]}
      >
        <Text style={[styles.triggerText, { color: colors.onSurface }]}>
          {selected.label}
        </Text>
        <MaterialIcons
          name="expand-more"
          size={18}
          color={colors.secondary}
        />
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <View
            style={[
              styles.dropdown,
              { backgroundColor: colors.surfaceContainerLowest },
              inkShadow("md", colors.ink),
            ]}
          >
            <Text style={[styles.dropdownTitle, { color: colors.primary }]}>
              SELECT COUNTRY
            </Text>
            {COUNTRY_CODES.map((item) => {
              const active =
                item.country === selected.country && item.code === selected.code;
              return (
                <Pressable
                  key={`${item.code}-${item.country}`}
                  onPress={() => {
                    onSelect(item);
                    setOpen(false);
                  }}
                  style={({ pressed }) => [
                    styles.option,
                    active && { backgroundColor: colors.primaryFixed },
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  <Text
                    style={[
                      styles.optionText,
                      {
                        color: active
                          ? colors.onPrimaryFixed
                          : colors.onSurface,
                      },
                    ]}
                  >
                    {item.label}
                  </Text>
                  {active ? (
                    <MaterialIcons
                      name="check"
                      size={18}
                      color={colors.primary}
                    />
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  triggerText: {
    fontFamily: FontFamilies.bodyBold,
    fontSize: 15,
  },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(23, 24, 21, 0.35)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  dropdown: {
    width: "100%",
    maxWidth: 280,
    borderRadius: Radii.xl,
    paddingVertical: 10,
    overflow: "hidden",
  },
  dropdownTitle: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
    letterSpacing: 0.6,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  optionText: {
    fontFamily: FontFamilies.bodyBold,
    fontSize: 14,
  },
});
