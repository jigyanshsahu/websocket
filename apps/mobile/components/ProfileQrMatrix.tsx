import React, { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import QRCode from "qrcode";
import { Radii } from "../constants/theme";
import { useThemeColors } from "../store/useAppStore";

function buildQrGrid(payload: string): number[][] {
  try {
    const qr = QRCode.create(payload || "https://krypt.app", {
      errorCorrectionLevel: "M",
    });
    const dim = qr.modules.size;
    const grid: number[][] = [];
    for (let r = 0; r < dim; r += 1) {
      const row: number[] = [];
      for (let c = 0; c < dim; c += 1) {
        row.push(qr.modules.get(r, c) ? 1 : 0);
      }
      grid.push(row);
    }
    return grid;
  } catch {
    return [
      [1, 1, 1, 0, 1, 1, 1],
      [1, 0, 1, 0, 1, 0, 1],
      [1, 1, 1, 1, 1, 1, 1],
      [0, 1, 0, 1, 0, 1, 0],
      [1, 1, 1, 0, 1, 1, 1],
      [1, 0, 1, 1, 0, 0, 1],
      [1, 1, 1, 0, 1, 1, 1],
    ];
  }
}

interface ProfileQrMatrixProps {
  value?: string;
  seed?: string;
  size?: number;
}

export function ProfileQrMatrix({
  value,
  seed,
  size = 84,
}: ProfileQrMatrixProps) {
  const colors = useThemeColors();
  const payload = value || seed || "https://krypt.app";
  const matrix = useMemo(() => buildQrGrid(payload), [payload]);
  const dim = matrix.length || 21;
  const moduleSize = Math.max(2, Math.floor(size / dim));
  const actualGridSize = moduleSize * dim;

  return (
    <View
      accessibilityLabel={
        value ? "Scannable QR Code" : seed ? "Safety Number QR Code" : "Profile QR Code"
      }
      style={[
        styles.outerCard,
        {
          backgroundColor: colors.qrBg,
          borderColor: colors.primaryFixed,
        },
      ]}
    >
      <View
        style={{
          width: actualGridSize,
          height: actualGridSize,
          backgroundColor: colors.qrBg,
        }}
      >
        {matrix.map((row, rIdx) => (
          <View
            key={rIdx}
            style={{
              flexDirection: "row",
              height: moduleSize,
              width: actualGridSize,
            }}
          >
            {row.map((cell, cIdx) => (
              <View
                key={cIdx}
                style={{
                  width: moduleSize,
                  height: moduleSize,
                  backgroundColor: cell ? colors.qrInk : colors.qrBg,
                }}
              />
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outerCard: {
    padding: 10,
    borderRadius: Radii.xl,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
  },
});
