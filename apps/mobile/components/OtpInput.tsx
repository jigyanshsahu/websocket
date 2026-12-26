import React, { ComponentRef, useRef } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { FontFamilies, inkShadow, Radii } from "../constants/theme";
import { useThemeColors } from "../store/useAppStore";

interface OtpInputProps {
  values: string[];
  onChange: (next: string[]) => void;
  placeholderChar?: string;
}

export function OtpInput({
  values,
  onChange,
  placeholderChar = "•",
}: OtpInputProps) {
  const colors = useThemeColors();
  const refs = useRef<Array<ComponentRef<typeof TextInput> | null>>([]);

  const handleChangeText = (text: string, index: number) => {
    const digits = text.replace(/\D/g, "");

    // Handle pasted multi-digit OTP codes
    if (digits.length > 1) {
      const next = [...values];
      for (let i = 0; i < 6; i++) {
        next[i] = digits[i] ?? "";
      }
      onChange(next);
      const focusIdx = Math.min(digits.length, 5);
      refs.current[focusIdx]?.focus();
      return;
    }

    const next = [...values];
    next[index] = digits;
    onChange(next);

    if (digits && index < 5) {
      refs.current[index + 1]?.focus();
    }
  };

  const handleKeyPress = (key: string, index: number) => {
    if (key === "Backspace" && !values[index] && index > 0) {
      refs.current[index - 1]?.focus();
    }
  };

  return (
    <View style={styles.row}>
      {Array.from({ length: 6 }).map((_, idx) => {
        const val = values[idx] ?? "";
        return (
          <TextInput
            key={idx}
            ref={(el) => {
              refs.current[idx] = el;
            }}
            value={val}
            onChangeText={(text) => handleChangeText(text, idx)}
            onKeyPress={({ nativeEvent }) => handleKeyPress(nativeEvent.key, idx)}
            keyboardType="number-pad"
            maxLength={6}
            placeholder={placeholderChar}
            placeholderTextColor={colors.outline}
            textAlign="center"
            accessibilityLabel={`Digit ${idx + 1}`}
            style={[
              styles.cell,
              {
                backgroundColor: val
                  ? colors.primaryFixed
                  : colors.surfaceContainerLowest,
                color: colors.onSurface,
              },
              inkShadow("sm", colors.ink),
            ]}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  cell: {
    flex: 1,
    height: 54,
    borderRadius: Radii.xl,
    fontFamily: FontFamilies.heading,
    fontSize: 22,
    padding: 0,
  },
});
