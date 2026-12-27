import React, { ComponentRef, useRef, useState } from "react";
import { Platform, StyleSheet, TextInput, View } from "react-native";
import { FontFamilies, inkShadow, Radii } from "../constants/theme";
import { useThemeColors } from "../store/useAppStore";

interface OtpInputProps {
  values: string[];
  onChange: (next: string[]) => void;
  placeholderChar?: string;
}

const OTP_LENGTH = 6;

export function OtpInput({
  values,
  onChange,
  placeholderChar = "•",
}: OtpInputProps) {
  const colors = useThemeColors();
  const refs = useRef<Array<ComponentRef<typeof TextInput> | null>>([]);
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);

  const handleChangeText = (text: string, index: number) => {
    const digits = text.replace(/\D/g, "");

    if (!digits) {
      const next = [...values];
      next[index] = "";
      onChange(next);
      return;
    }

    // Typing a new digit while a box already contains one digit
    const prevVal = values[index] ?? "";
    if (digits.length === 2 && prevVal.length === 1) {
      const typedDigit = digits[0] === prevVal ? digits[1] : digits[0];
      const next = [...values];
      next[index] = typedDigit;
      onChange(next);
      if (index < OTP_LENGTH - 1) {
        refs.current[index + 1]?.focus();
      }
      return;
    }

    // Pasting multiple digits (fill from index, or from 0 if full 6-digit code)
    if (digits.length > 1) {
      const next = [...values];
      const startIndex = digits.length >= OTP_LENGTH ? 0 : index;
      for (let offset = 0; offset < digits.length; offset++) {
        const target = startIndex + offset;
        if (target >= OTP_LENGTH) break;
        next[target] = digits[offset];
      }
      onChange(next);
      const focusIdx = Math.min(startIndex + digits.length, OTP_LENGTH - 1);
      refs.current[focusIdx]?.focus();
      return;
    }

    const next = [...values];
    next[index] = digits;
    onChange(next);

    if (index < OTP_LENGTH - 1) {
      refs.current[index + 1]?.focus();
    }
  };

  const handleKeyPress = (
    e: { nativeEvent: { key: string }; preventDefault?: () => void },
    index: number
  ) => {
    if (e.nativeEvent.key === "Backspace" && !values[index] && index > 0) {
      e.preventDefault?.();
      const next = [...values];
      next[index - 1] = "";
      onChange(next);
      refs.current[index - 1]?.focus();
    } else if (e.nativeEvent.key === "ArrowLeft" && index > 0) {
      refs.current[index - 1]?.focus();
    } else if (e.nativeEvent.key === "ArrowRight" && index < OTP_LENGTH - 1) {
      refs.current[index + 1]?.focus();
    }
  };

  return (
    <View style={styles.row}>
      {Array.from({ length: OTP_LENGTH }).map((_, idx) => {
        const val = values[idx] ?? "";
        const isFocused = focusedIndex === idx;
        return (
          <View key={idx} style={styles.cellWrap}>
            <TextInput
              ref={(el) => {
                refs.current[idx] = el;
              }}
              value={val}
              onChangeText={(text) => handleChangeText(text, idx)}
              onKeyPress={(e) => handleKeyPress(e, idx)}
              onFocus={() => setFocusedIndex(idx)}
              onBlur={() =>
                setFocusedIndex((curr) => (curr === idx ? null : curr))
              }
              keyboardType="number-pad"
              inputMode="numeric"
              autoComplete={idx === 0 ? "one-time-code" : "off"}
              textContentType={idx === 0 ? "oneTimeCode" : "none"}
              selectTextOnFocus
              maxLength={OTP_LENGTH}
              placeholder={isFocused ? "" : placeholderChar}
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
                inkShadow("sm", isFocused ? colors.primary : colors.ink),
                Platform.OS === "web"
                  ? ({ outlineStyle: "none" } as Record<string, unknown>)
                  : null,
              ]}
            />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  cellWrap: {
    flex: 1,
    minWidth: 0,
    maxWidth: 62,
  },
  cell: {
    width: "100%",
    minWidth: 0,
    height: 54,
    borderRadius: Radii.xl,
    fontFamily: FontFamilies.heading,
    fontSize: 22,
    textAlign: "center",
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
});
