import React from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { FontFamilies, inkShadow, Radii } from "../constants/theme";
import { useThemeColors } from "../store/useAppStore";

interface InkModalProps {
  visible: boolean;
  title: string;
  badge?: string;
  onClose: () => void;
  children: React.ReactNode;
}

export function InkModal({
  visible,
  title,
  badge,
  onClose,
  children,
}: InkModalProps) {
  const colors = useThemeColors();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[
            styles.card,
            { backgroundColor: colors.surfaceContainerLowest },
            inkShadow("md", colors.ink),
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={styles.header}>
            <View style={styles.titleGroup}>
              {badge ? (
                <View
                  style={[
                    styles.badge,
                    { backgroundColor: colors.secondaryFixed },
                  ]}
                >
                  <Text
                    style={[
                      styles.badgeText,
                      { color: colors.onSecondaryFixed },
                    ]}
                  >
                    {badge}
                  </Text>
                </View>
              ) : null}
              <Text style={[styles.title, { color: colors.onSurface }]}>
                {title}
              </Text>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close modal"
              onPress={onClose}
              style={[
                styles.closeBtn,
                { backgroundColor: colors.surfaceContainer },
              ]}
            >
              <MaterialIcons name="close" size={18} color={colors.onSurface} />
            </Pressable>
          </View>

          {children}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(23, 24, 21, 0.42)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  card: {
    width: "100%",
    maxWidth: 400,
    borderRadius: Radii.xxl,
    padding: 20,
    gap: 14,
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
  },
  titleGroup: {
    flex: 1,
    gap: 6,
  },
  badge: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: Radii.full,
  },
  badgeText: {
    fontFamily: FontFamilies.heading,
    fontSize: 10,
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  title: {
    fontFamily: FontFamilies.display,
    fontSize: 22,
    lineHeight: 28,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
});
