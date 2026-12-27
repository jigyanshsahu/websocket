import React from "react";
import { StyleSheet, View } from "react-native";
import { Stack as JsStack, TransitionPresets } from "expo-router/js-stack";
import { useAppStore, useThemeColors } from "../store/useAppStore";

export function AppStack() {
  const colors = useThemeColors();
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);

  return (
    <View
      style={[
        styles.root,
        { backgroundColor: colors.background },
      ]}
    >
      <JsStack
        screenOptions={{
          headerShown: false,
          gestureEnabled: true,
          cardOverlayEnabled: true,
          cardShadowEnabled: true,
          cardStyle: {
            flex: 1,
            backgroundColor: colors.background,
          },
          ...TransitionPresets.SlideFromRightIOS,
        }}
      >
        <JsStack.Protected guard={!isAuthenticated} redirectTo="/(tabs)">
          <JsStack.Screen
            name="index"
            options={{ ...TransitionPresets.ScaleFromCenterAndroid }}
          />
          <JsStack.Screen
            name="(auth)"
            options={{ ...TransitionPresets.SlideFromRightIOS }}
          />
        </JsStack.Protected>

        <JsStack.Protected guard={isAuthenticated} redirectTo="/">
          <JsStack.Screen
            name="(tabs)"
            options={{ ...TransitionPresets.FadeFromBottomAndroid }}
          />
          <JsStack.Screen
            name="chat/[id]"
            options={{ ...TransitionPresets.SlideFromRightIOS }}
          />
          <JsStack.Screen
            name="settings"
            options={{ ...TransitionPresets.ModalSlideFromBottomIOS }}
          />
        </JsStack.Protected>
      </JsStack>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    overflow: "hidden",
  },
});
