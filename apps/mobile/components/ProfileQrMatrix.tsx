import React, { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { Radii } from "../constants/theme";
import { useThemeColors } from "../store/useAppStore";

const DEFAULT_MATRIX: number[][] = [
  [1, 1, 0, 1, 0, 1, 1],
  [1, 1, 0, 0, 1, 1, 1],
  [0, 1, 0, 1, 0, 0, 1],
  [1, 0, 1, 0, 1, 1, 0],
  [1, 1, 0, 1, 1, 0, 1],
  [1, 1, 0, 0, 1, 0, 1],
  [1, 1, 0, 1, 0, 1, 1],
];

function buildSeededMatrix(seed: string): number[][] {
  const size = 9;
  const grid: number[][] = [];
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }

  for (let r = 0; r < size; r += 1) {
    const row: number[] = [];
    for (let c = 0; c < size; c += 1) {
      const topLeft = r < 2 && c < 2;
      const topRight = r < 2 && c >= size - 2;
      const bottomLeft = r >= size - 2 && c < 2;
      if (topLeft || topRight || bottomLeft) {
        row.push(1);
      } else {
        h ^= (r * 31 + c * 17 + 7) & 0xff;
        h = Math.imul(h, 16777619);
        row.push((h >>> 3) & 1);
      }
    }
    grid.push(row);
  }
  return grid;
}

interface ProfileQrMatrixProps {
  seed?: string;
  size?: number;
}

export function ProfileQrMatrix({ seed, size = 64 }: ProfileQrMatrixProps) {
  const colors = useThemeColors();
  const matrix = useMemo(
    () => (seed ? buildSeededMatrix(seed) : DEFAULT_MATRIX),
    [seed]
  );
  const dim = matrix.length;

  return (
    <View
      accessibilityLabel={seed ? "Safety Number QR Matrix" : "Profile QR Code"}
      style={[styles.card, { backgroundColor: colors.primaryFixed }]}
    >
      <View style={[styles.grid, { width: size, height: size }]}>
        {matrix.map((row, rIdx) => (
          <View key={rIdx} style={styles.row}>
            {row.map((cell, cIdx) => {
              const isFinder =
                (rIdx < 2 && cIdx < 2) ||
                (rIdx < 2 && cIdx >= dim - 2) ||
                (rIdx >= dim - 2 && cIdx < 2);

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
