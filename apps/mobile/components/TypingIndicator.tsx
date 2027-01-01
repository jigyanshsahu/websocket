import React, { useEffect, useRef } from "react";
import { Animated, Platform, Text, View } from "react-native";
import { inkShadow } from "../constants/theme";
import { useThemeColors } from "../store/useAppStore";

const USE_NATIVE_DRIVER = Platform.OS !== "web";

interface TypingIndicatorProps {
  name: string;
}

export function TypingIndicator({ name }: TypingIndicatorProps) {
  const colors = useThemeColors();
  const dot1 = useRef(new Animated.Value(0)).current;
  const dot2 = useRef(new Animated.Value(0)).current;
  const dot3 = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animateDot = (val: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(val, {
            toValue: -4,
            duration: 280,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(val, {
            toValue: 0,
            duration: 280,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.delay(300),
        ])
      );

    const a1 = animateDot(dot1, 0);
    const a2 = animateDot(dot2, 140);
    const a3 = animateDot(dot3, 280);
    a1.start();
    a2.start();
    a3.start();

    return () => {
      a1.stop();
      a2.stop();
      a3.stop();
    };
  }, [dot1, dot2, dot3]);

  const firstName = name.split(" ")[0] || name;

  return (
    <View className="self-start items-start gap-1">
      <View
        className="flex-row items-center gap-1.5 px-4 py-3 rounded-2xl rounded-tl"
        style={[
          { backgroundColor: colors.primaryFixed },
          inkShadow("sm", colors.ink),
        ]}
      >
        {[dot1, dot2, dot3].map((anim, i) => (
          <Animated.View
            key={i}
            className="w-2 h-2 rounded-full"
            style={{
              backgroundColor: colors.primary,
              transform: [{ translateY: anim }],
            }}
          />
        ))}
      </View>
      <Text
        className="font-heading text-[11px] leading-[14px] pl-1"
        style={{ color: colors.outline }}
      >
        {firstName} is typing...
      </Text>
    </View>
  );
}
