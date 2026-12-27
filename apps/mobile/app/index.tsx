import React, { ComponentRef, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Easing,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { Redirect, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Avatar } from "../components/Avatar";
import { InkBadge } from "../components/InkBadge";
import { InkButton } from "../components/InkButton";
import { KryptLogo } from "../components/KryptLogo";
import { ONBOARDING_AVATARS } from "../constants/mockData";
import { FontFamilies, inkShadow, Radii } from "../constants/theme";
import { useAppStore, useThemeColors } from "../store/useAppStore";

const USE_NATIVE_DRIVER = Platform.OS !== "web";

const SLIDES = [
  {
    key: "welcome",
    titlePrefix: "Chat with ",
    highlight: "personality.",
    subtitle:
      "Ditch the boring threads. Express yourself with comic-style bubbles, custom stickers, and lively group chats.",
  },
  {
    key: "stickers",
    titlePrefix: "Stickers that ",
    highlight: "pop.",
    subtitle:
      "React with custom comic stickers, animated bursts, and expressive badges that bring every message to life.",
  },
  {
    key: "crew",
    titlePrefix: "Find your ",
    highlight: "crew.",
    subtitle:
      "Jump into lively group chats, discover new people nearby, and keep your favorite conversations in one place.",
  },
] as const;

export default function OnboardingLandingScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const { width } = useWindowDimensions();
  const slideWidth = Math.min(width, 448);

  const activeSlide = useAppStore((s) => s.onboardingSlide);
  const setActiveSlide = useAppStore((s) => s.setOnboardingSlide);
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const authHydrated = useAppStore((s) => s.authHydrated);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const [selectedEmoji, setSelectedEmoji] = useState<string | null>(null);

  // Entrance, continuous badge float, and slide-change pop animations
  const heroEntrance = useRef(new Animated.Value(0)).current;
  const copyEntrance = useRef(new Animated.Value(0)).current;
  const ctaEntrance = useRef(new Animated.Value(0)).current;
  const floatAnim = useRef(new Animated.Value(0)).current;
  const slidePopAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.stagger(110, [
      Animated.spring(heroEntrance, {
        toValue: 1,
        friction: 7,
        tension: 65,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.spring(copyEntrance, {
        toValue: 1,
        friction: 7,
        tension: 65,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.spring(ctaEntrance, {
        toValue: 1,
        friction: 7,
        tension: 65,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start();

    const floatLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, {
          toValue: -6,
          duration: 1400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(floatAnim, {
          toValue: 0,
          duration: 1400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ])
    );
    floatLoop.start();

    return () => floatLoop.stop();
  }, [heroEntrance, copyEntrance, ctaEntrance, floatAnim]);

  useEffect(() => {
    slidePopAnim.setValue(0.94);
    Animated.spring(slidePopAnim, {
      toValue: 1,
      friction: 6,
      tension: 90,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  }, [activeSlide, slidePopAnim]);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      x: activeSlide * slideWidth,
      animated: false,
    });
  }, [slideWidth, activeSlide]);

  const goToSlide = (idx: number) => {
    setActiveSlide(idx);
    scrollRef.current?.scrollTo({ x: idx * slideWidth, animated: true });
  };

  const handleMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const idx = Math.round(e.nativeEvent.contentOffset.x / slideWidth);
    if (idx >= 0 && idx < SLIDES.length) {
      setActiveSlide(idx);
    }
  };

  const handleGetStarted = () => {
    if (activeSlide < SLIDES.length - 1) {
      goToSlide(activeSlide + 1);
      return;
    }
    router.push("/(auth)/register-step-1");
  };

  if (!authHydrated) {
    return (
      <SafeAreaView
        style={[
          styles.safe,
          {
            backgroundColor: colors.background,
            alignItems: "center",
            justifyContent: "center",
            gap: 16,
          },
        ]}
      >
        <KryptLogo size={68} inked />
        <ActivityIndicator size="large" color={colors.primary} />
      </SafeAreaView>
    );
  }

  if (isAuthenticated) {
    return <Redirect href="/(tabs)" />;
  }

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: colors.secondaryFixed }]}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.container}>
          {/* Top Header */}
          <View style={styles.header}>
            <View style={styles.brandRow}>
              <KryptLogo size={38} inked />
              <Text style={[styles.brandName, { color: colors.onSurface }]}>
                KRYPT
              </Text>
            </View>

            <InkBadge label="WELCOME" tone="surface" inked />
          </View>

          {/* Swipeable Onboarding Slides */}
          <Animated.View
            style={{
              opacity: heroEntrance,
              transform: [
                {
                  translateY: heroEntrance.interpolate({
                    inputRange: [0, 1],
                    outputRange: [24, 0],
                  }),
                },
              ],
            }}
          >
            <ScrollView
              ref={scrollRef}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={handleMomentumEnd}
              contentContainerStyle={styles.carouselContent}
              style={{ width: slideWidth, alignSelf: "center" }}
            >
              {/* Slide 1: Landing Page (First-Time Use) */}
              <View style={[styles.slidePage, { width: slideWidth }]}>
                <View
                  style={[
                    styles.heroCard,
                    { backgroundColor: colors.surfaceContainerLow },
                    inkShadow("md", colors.ink),
                  ]}
                >
                  <Animated.View
                    style={[
                      styles.floatingBadgeWrap,
                      { transform: [{ translateY: floatAnim }] },
                    ]}
                  >
                    <InkBadge
                      label="+12"
                      tone="tertiaryContainer"
                      inked
                      rotateDeg={6}
                      icon={
                        <MaterialIcons
                          name="favorite"
                          size={14}
                          color={colors.onTertiary}
                        />
                      }
                    />
                  </Animated.View>

              {/* Incoming Bubble Row */}
              <View style={styles.incomingRow}>
                <Avatar
                  uri={ONBOARDING_AVATARS.womanGlasses}
                  name="Maya"
                  size={44}
                  online
                  bgTone={colors.primaryFixed}
                />
                <View
                  style={[
                    styles.heroBubbleIn,
                    { backgroundColor: colors.surfaceContainerLowest },
                    inkShadow("sm", colors.ink),
                  ]}
                >
                  <Text
                    style={[styles.heroBubbleText, { color: colors.onSurface }]}
                  >
                    Hey!! Ready for tonight? 🔥
                  </Text>
                </View>
              </View>

              {/* Outgoing Bubble Row */}
              <View style={styles.outgoingRow}>
                <View
                  style={[
                    styles.heroBubbleOut,
                    { backgroundColor: colors.primaryContainer },
                    inkShadow("sm", colors.ink),
                  ]}
                >
                  <Text
                    style={[styles.heroBubbleText, { color: colors.onPrimary }]}
                  >
                    100%!! Bringing snacks 🍿✨
                  </Text>
                </View>
                <Avatar
                  uri={ONBOARDING_AVATARS.manBeanie}
                  name="Leo"
                  size={44}
                  bgTone={colors.secondaryFixed}
                />
              </View>

              {/* Feature Pills */}
              <View style={styles.pillRow}>
                <InkBadge
                  label="Live Stickers"
                  tone="secondaryFixed"
                  inked
                  uppercase={false}
                  icon={
                    <MaterialIcons
                      name="auto-awesome"
                      size={15}
                      color={colors.onSecondaryFixed}
                    />
                  }
                />
                <InkBadge
                  label="Instant Vibes"
                  tone="tertiaryFixed"
                  inked
                  uppercase={false}
                  icon={
                    <MaterialIcons
                      name="bolt"
                      size={15}
                      color={colors.onTertiaryFixed}
                    />
                  }
                />
              </View>
            </View>
          </View>

          {/* Slide 2: Stickers & Reactions */}
          <View style={[styles.slidePage, { width: slideWidth }]}>
            <View
              style={[
                styles.heroCard,
                { backgroundColor: colors.surfaceContainerLow },
              ]}
            >
              <Animated.View
                style={[
                  styles.floatingBadgeWrap,
                  { transform: [{ translateY: floatAnim }] },
                ]}
              >
                <InkBadge
                  label="POW!"
                  tone="tertiaryContainer"
                  rotateDeg={6}
                  icon={
                    <MaterialIcons
                      name="star"
                      size={14}
                      color={colors.onTertiary}
                    />
                  }
                />
              </Animated.View>

              <View style={styles.stickerRow}>
                <View
                  style={[
                    styles.stickerPrimary,
                    { backgroundColor: colors.primaryContainer },
                  ]}
                >
                  <MaterialIcons
                    name="favorite"
                    size={22}
                    color={colors.onPrimary}
                  />
                  <Text
                    style={[styles.stickerBigText, { color: colors.onPrimary }]}
                  >
                    OMG!
                  </Text>
                </View>
                <View
                  style={[
                    styles.stickerSecondary,
                    { backgroundColor: colors.secondaryFixed },
                  ]}
                >
                  <MaterialIcons
                    name="auto-awesome"
                    size={20}
                    color={colors.onSecondaryFixed}
                  />
                  <Text
                    style={[
                      styles.stickerScoreText,
                      { color: colors.onSecondaryFixed },
                    ]}
                  >
                    10/10
                  </Text>
                </View>
              </View>

              <View style={styles.centerPills}>
                <InkBadge label="🔥 Lit" tone="surface" uppercase={false} />
                <InkBadge label="✨ Slay" tone="tertiaryFixed" uppercase={false} />
                <InkBadge label="💜 Vibes" tone="primaryFixed" uppercase={false} />
              </View>

              <View
                style={[
                  styles.reactBar,
                  { backgroundColor: colors.surfaceContainerLowest },
                ]}
              >
                <View style={styles.reactLeft}>
                  <MaterialIcons name="mood" size={20} color={colors.primary} />
                  <Text
                    style={[
                      styles.reactPlaceholder,
                      { color: colors.onSurfaceVariant },
                    ]}
                  >
                    {selectedEmoji
                      ? `Reacted with ${selectedEmoji}`
                      : "Tap to react..."}
                  </Text>
                </View>
                <View style={styles.emojiGroup}>
                  {[
                    { emoji: "🎉", bg: colors.secondaryFixed },
                    { emoji: "⚡", bg: colors.tertiaryFixed },
                    { emoji: "💖", bg: colors.primaryFixed },
                  ].map((item) => (
                    <Pressable
                      key={item.emoji}
                      onPress={() => setSelectedEmoji(item.emoji)}
                      style={({ pressed }) => [
                        styles.emojiCircle,
                        { backgroundColor: item.bg },
                        selectedEmoji === item.emoji && {
                          borderWidth: 2,
                          borderColor: colors.ink,
                        },
                        pressed && { transform: [{ scale: 0.9 }] },
                      ]}
                    >
                      <Text>{item.emoji}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            </View>
          </View>

          {/* Slide 3: Group Chats & Crew */}
          <View style={[styles.slidePage, { width: slideWidth }]}>
            <View
              style={[
                styles.heroCard,
                { backgroundColor: colors.surfaceContainerLow },
              ]}
            >
              <Animated.View
                style={[
                  styles.floatingBadgeWrap,
                  { transform: [{ translateY: floatAnim }] },
                ]}
              >
                <InkBadge
                  label="+8 online"
                  tone="secondaryContainer"
                  rotateDeg={6}
                  uppercase={false}
                  icon={
                    <View
                      style={[
                        styles.miniDot,
                        { backgroundColor: colors.onSecondaryContainer },
                      ]}
                    />
                  }
                />
              </Animated.View>

              <View style={styles.crewTopRow}>
                <View style={styles.avatarStack}>
                  <Avatar
                    uri={ONBOARDING_AVATARS.womanGlasses}
                    name="Maya"
                    size={42}
                    bgTone={colors.primaryFixed}
                  />
                  <View style={{ marginLeft: -12 }}>
                    <Avatar
                      uri={ONBOARDING_AVATARS.manBeanie}
                      name="Leo"
                      size={42}
                      bgTone={colors.secondaryFixed}
                    />
                  </View>
                  <View
                    style={[
                      styles.plusSix,
                      { backgroundColor: colors.tertiaryFixed },
                    ]}
                  >
                    <Text
                      style={[
                        styles.plusSixText,
                        { color: colors.onTertiaryFixed },
                      ]}
                    >
                      +6
                    </Text>
                  </View>
                </View>

                <View
                  style={[
                    styles.crewTag,
                    { backgroundColor: colors.surfaceContainerLowest },
                  ]}
                >
                  <Text
                    style={[
                      styles.crewTagText,
                      { color: colors.onSurfaceVariant },
                    ]}
                  >
                    Friday Crew
                  </Text>
                </View>
              </View>

              <View
                style={[
                  styles.crewBubble,
                  { backgroundColor: colors.primaryContainer },
                ]}
              >
                <Text style={[styles.heroBubbleText, { color: colors.onPrimary }]}>
                  Weekend plans? 🎉
                </Text>
              </View>

              <View style={styles.pillRow}>
                <InkBadge
                  label="Group Chats"
                  tone="secondaryFixed"
                  uppercase={false}
                  icon={
                    <MaterialIcons
                      name="groups"
                      size={16}
                      color={colors.onSecondaryFixed}
                    />
                  }
                />
                <InkBadge
                  label="Nearby"
                  tone="tertiaryFixed"
                  uppercase={false}
                  icon={
                    <MaterialIcons
                      name="explore"
                      size={16}
                      color={colors.onTertiaryFixed}
                    />
                  }
                />
              </View>
            </View>
          </View>
            </ScrollView>
          </Animated.View>

          {/* Progress Dots */}
        <View style={styles.dotsRow}>
          {SLIDES.map((slide, idx) => {
            const isActive = idx === activeSlide;
            return (
              <Pressable
                key={slide.key}
                accessibilityRole="button"
                accessibilityLabel={`Slide ${idx + 1}`}
                onPress={() => goToSlide(idx)}
                style={[
                  styles.dot,
                  {
                    width: isActive ? 28 : 10,
                    backgroundColor: isActive
                      ? colors.primaryContainer
                      : colors.surfaceContainerLowest,
                  },
                ]}
              />
            );
          })}
        </View>

        {/* Headline & Subheadline */}
        <Animated.View
          style={[
            styles.copySection,
            {
              opacity: copyEntrance,
              transform: [
                {
                  translateY: copyEntrance.interpolate({
                    inputRange: [0, 1],
                    outputRange: [20, 0],
                  }),
                },
                { scale: slidePopAnim },
              ],
            },
          ]}
        >
          <View style={styles.headlineRow}>
            <Text style={[styles.headline, { color: colors.onSurface }]}>
              {SLIDES[activeSlide].titlePrefix}
            </Text>
            <View
              style={[
                styles.highlightWrap,
                { backgroundColor: colors.surfaceContainerLowest },
              ]}
            >
              <Text style={[styles.headline, { color: colors.secondary }]}>
                {SLIDES[activeSlide].highlight}
              </Text>
            </View>
          </View>

          <Text style={[styles.subtitle, { color: colors.onSurfaceVariant }]}>
            {SLIDES[activeSlide].subtitle}
          </Text>
        </Animated.View>

        {/* Primary CTA & Secondary Link */}
        <Animated.View
          style={[
            styles.ctaSection,
            {
              opacity: ctaEntrance,
              transform: [
                {
                  translateY: ctaEntrance.interpolate({
                    inputRange: [0, 1],
                    outputRange: [18, 0],
                  }),
                },
              ],
            },
          ]}
        >
          <InkButton
            label="Get Started →"
            onPress={handleGetStarted}
            fullWidth
            inked={activeSlide === 0}
          />

          <View style={styles.bottomLinksRow}>
            <Pressable
              onPress={() => router.push("/(auth)/login")}
              style={styles.loginLinkWrap}
            >
              <Text
                style={[styles.loginPrompt, { color: colors.onSurfaceVariant }]}
              >
                Already have an account?{" "}
                <Text style={[styles.loginHighlight, { color: colors.primary }]}>
                  Log In
                </Text>
              </Text>
            </Pressable>

            {activeSlide < SLIDES.length - 1 ? (
              <Pressable
                onPress={() => router.push("/(auth)/register-step-1")}
                style={styles.loginLinkWrap}
              >
                <Text style={[styles.skipText, { color: colors.outline }]}>
                  Skip
                </Text>
              </Pressable>
            ) : null}
          </View>
        </Animated.View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  container: {
    flex: 1,
    width: "100%",
    maxWidth: 448,
    alignSelf: "center",
    justifyContent: "space-between",
    gap: 20,
    paddingBottom: 24,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 8,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  brandName: {
    fontFamily: FontFamilies.display,
    fontSize: 22,
    letterSpacing: -0.4,
  },
  carouselContent: {
    alignItems: "center",
  },
  slidePage: {
    paddingHorizontal: 24,
    paddingVertical: 18,
    justifyContent: "center",
  },
  heroCard: {
    borderRadius: 20,
    padding: 20,
    position: "relative",
    gap: 16,
  },
  floatingBadgeWrap: {
    position: "absolute",
    top: -12,
    right: -6,
    zIndex: 10,
  },
  incomingRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 10,
  },
  outgoingRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "flex-end",
    gap: 10,
  },
  heroBubbleIn: {
    borderRadius: 18,
    borderBottomLeftRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    maxWidth: "78%",
  },
  heroBubbleOut: {
    borderRadius: 18,
    borderBottomRightRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    maxWidth: "78%",
  },
  heroBubbleText: {
    fontFamily: FontFamilies.body,
    fontSize: 14,
    lineHeight: 20,
  },
  pillRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  stickerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    paddingTop: 4,
  },
  stickerPrimary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 16,
    transform: [{ rotate: "-2deg" }],
  },
  stickerBigText: {
    fontFamily: FontFamilies.display,
    fontSize: 22,
  },
  stickerSecondary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 16,
    transform: [{ rotate: "6deg" }],
  },
  stickerScoreText: {
    fontFamily: FontFamilies.display,
    fontSize: 15,
  },
  centerPills: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  reactBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: Radii.full,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  reactLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  reactPlaceholder: {
    fontFamily: FontFamilies.body,
    fontSize: 14,
  },
  emojiGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  emojiCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  miniDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  crewTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  avatarStack: {
    flexDirection: "row",
    alignItems: "center",
  },
  plusSix: {
    width: 42,
    height: 42,
    borderRadius: 21,
    marginLeft: -12,
    alignItems: "center",
    justifyContent: "center",
  },
  plusSixText: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
  },
  crewTag: {
    borderRadius: Radii.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  crewTagText: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
  },
  crewBubble: {
    alignSelf: "flex-start",
    borderRadius: 18,
    borderBottomLeftRadius: 4,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  dotsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  dot: {
    height: 10,
    borderRadius: 5,
  },
  copySection: {
    paddingHorizontal: 24,
    alignItems: "center",
    gap: 10,
  },
  headlineRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    flexWrap: "wrap",
  },
  headline: {
    fontFamily: FontFamilies.display,
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -0.64,
  },
  highlightWrap: {
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 2,
    transform: [{ rotate: "-1deg" }],
  },
  subtitle: {
    fontFamily: FontFamilies.body,
    fontSize: 15,
    lineHeight: 22,
    textAlign: "center",
    maxWidth: 320,
  },
  ctaSection: {
    paddingHorizontal: 24,
    alignItems: "center",
    gap: 14,
  },
  loginLinkWrap: {
    paddingVertical: 4,
  },
  bottomLinksRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
    flexWrap: "wrap",
  },
  skipText: {
    fontFamily: FontFamilies.heading,
    fontSize: 13,
  },
  loginPrompt: {
    fontFamily: FontFamilies.body,
    fontSize: 14,
  },
  loginHighlight: {
    fontFamily: FontFamilies.bodyBold,
    textDecorationLine: "underline",
  },
});
