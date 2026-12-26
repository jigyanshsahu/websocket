import React from "react";
import { StyleSheet, View } from "react-native";
import { Radii } from "../constants/theme";
import { useThemeColors } from "../store/useAppStore";

// Deterministic 7x7 geometric QR matrix matching the Stitch Profile screen
const MATRIX: number[][] = [
  [1, 1, 0, 1, 0, 1, 1],
  [1, 1, 0, 0, 1, 1, 1],
  [0, 1, 0, 1, 0, 0, 1],
  [1, 0, 1, 0, 1, 1, 0],
  [1, 1, 0, 1, 1, 0, 1],
  [1, 1, 0, 0, 1, 0, 1],
  [1, 1, 0, 1, 0, 1, 1],
];

export function ProfileQrMatrix() {
  const colors = useThemeColors();

  return (
    <View
      accessibilityLabel="Profile QR Code"
      style={[styles.card, { backgroundColor: colors.primaryFixed }]}
    >
      <View style={styles.grid}>
        {MATRIX.map((row, rIdx) => (
          <View key={rIdx} style={styles.row}>
            {row.map((cell, cIdx) => {
              const isFinder =
                (rIdx < 2 && cIdx < 2) ||
                (rIdx < 2 && cIdx > 4) ||
                (rIdx > 4 && cIdx < 2);

              return (
                <View
                  key={cIdx}
                  style={[
                    styles.cell,
                    isFinder
                      ? {
                          backgroundColor: colors.surfaceContainerLowest,
                          borderWidth: 1.5,
                          borderColor: colors.onSurface,
                        }
                      : {
                          backgroundColor: cell
                            ? colors.onSurface
                            : "transparent",
                        },
                  ]}
                />
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 10,
    borderRadius: Radii.lg,
  },
  grid: {
    width: 64,
    height: 64,
    gap: 2,
  },
  row: {
    flex: 1,
    flexDirection: "row",
    gap: 2,
  },
  cell: {
    flex: 1,
    borderRadius: 1.5,
  },
});
