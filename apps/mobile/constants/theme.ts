import { Platform, TextStyle, ViewStyle } from "react-native";

export const Colors = {
  light: {
    background: "#fbf8fc",
    surface: "#fbf8fc",
    surfaceBright: "#fbf8fc",
    surfaceDim: "#dcd9dd",
    surfaceVariant: "#e4e1e6",
    surfaceContainerLowest: "#ffffff",
    surfaceContainerLow: "#f6f2f7",
    surfaceContainer: "#f0edf1",
    surfaceContainerHigh: "#eae7eb",
    surfaceContainerHighest: "#e4e1e6",
    onSurface: "#1b1b1e",
    onBackground: "#1b1b1e",
    onSurfaceVariant: "#4a4455",
    inverseSurface: "#303033",
    inverseOnSurface: "#f3f0f4",
    outline: "#7b7487",
    outlineVariant: "#ccc3d8",
    ink: "#171815",

    primary: "#630ed4",
    primaryContainer: "#7c3aed",
    primaryFixed: "#eaddff",
    primaryFixedDim: "#d2bbff",
    inversePrimary: "#d2bbff",
    onPrimary: "#ffffff",
    onPrimaryContainer: "#ede0ff",
    onPrimaryFixed: "#25005a",
    onPrimaryFixedVariant: "#5a00c6",
    surfaceTint: "#732ee4",

    secondary: "#b40066",
    secondaryContainer: "#dd1880",
    secondaryFixed: "#ffd9e3",
    secondaryFixedDim: "#ffb0cb",
    onSecondary: "#ffffff",
    onSecondaryContainer: "#fffbff",
    onSecondaryFixed: "#3e001f",
    onSecondaryFixedVariant: "#8d004f",

    tertiary: "#a20017",
    tertiaryContainer: "#c7232b",
    tertiaryFixed: "#ffdad7",
    tertiaryFixedDim: "#ffb3ae",
    onTertiary: "#ffffff",
    onTertiaryContainer: "#ffdfdc",
    onTertiaryFixed: "#410004",
    onTertiaryFixedVariant: "#930014",

    error: "#ba1a1a",
    errorContainer: "#ffdad6",
    onError: "#ffffff",
    onErrorContainer: "#93000a",
    onlinePink: "#ec4899",
    logoDarkBg: "#191820",
    qrBg: "#FFFFFF",
    qrInk: "#13131A",
  },
  dark: {
    background: "#171815",
    surface: "#171815",
    surfaceBright: "#232326",
    surfaceDim: "#111110",
    surfaceVariant: "#2a2830",
    surfaceContainerLowest: "#1f1e24",
    surfaceContainerLow: "#24222a",
    surfaceContainer: "#2b2933",
    surfaceContainerHigh: "#33303c",
    surfaceContainerHighest: "#3b3845",
    onSurface: "#f3f0f4",
    onBackground: "#f3f0f4",
    onSurfaceVariant: "#ccc3d8",
    inverseSurface: "#fbf8fc",
    inverseOnSurface: "#1b1b1e",
    outline: "#9b93a8",
    outlineVariant: "#4a4455",
    ink: "#ccc3d8",

    primary: "#d2bbff",
    primaryContainer: "#7c3aed",
    primaryFixed: "#3b1e70",
    primaryFixedDim: "#5a00c6",
    inversePrimary: "#630ed4",
    onPrimary: "#ffffff",
    onPrimaryContainer: "#ede0ff",
    onPrimaryFixed: "#ede0ff",
    onPrimaryFixedVariant: "#d2bbff",
    surfaceTint: "#d2bbff",

    secondary: "#ffb0cb",
    secondaryContainer: "#dd1880",
    secondaryFixed: "#5a1438",
    secondaryFixedDim: "#8d004f",
    onSecondary: "#ffffff",
    onSecondaryContainer: "#fffbff",
    onSecondaryFixed: "#ffd9e3",
    onSecondaryFixedVariant: "#ffb0cb",

    tertiary: "#ffb3ae",
    tertiaryContainer: "#c7232b",
    tertiaryFixed: "#5c171a",
    tertiaryFixedDim: "#930014",
    onTertiary: "#ffffff",
    onTertiaryContainer: "#ffdfdc",
    onTertiaryFixed: "#ffdad7",
    onTertiaryFixedVariant: "#ffb3ae",

    error: "#ffb4ab",
    errorContainer: "#93000a",
    onError: "#690005",
    onErrorContainer: "#ffdad6",
    onlinePink: "#ec4899",
    logoDarkBg: "#191820",
    qrBg: "#FFFFFF",
    qrInk: "#13131A",
  },
} as const;

export type ThemePalette = typeof Colors.light | typeof Colors.dark;

export const Spacing = {
  xs: 4,
  sm: 8,
  gutter: 12,
  md: 16,
  lg: 20,
  xl: 32,
  margin: 16,
} as const;

export const Radii = {
  sm: 4,
  md: 8,
  lg: 12,
  xl: 16,
  xxl: 24,
  full: 9999,
} as const;

export const FontFamilies = {
  display: "BricolageGrotesque_800ExtraBold",
  heading: "BricolageGrotesque_700Bold",
  headingSemi: "BricolageGrotesque_600SemiBold",
  body: "PlusJakartaSans_500Medium",
  bodyRegular: "PlusJakartaSans_400Regular",
  bodySemi: "PlusJakartaSans_600SemiBold",
  bodyBold: "PlusJakartaSans_700Bold",
} as const;

export const Typography: Record<string, TextStyle> = {
  displayLg: {
    fontFamily: FontFamilies.display,
    fontSize: 40,
    lineHeight: 46,
    letterSpacing: -0.8,
  },
  displayLgMobile: {
    fontFamily: FontFamilies.display,
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -0.64,
  },
  headlineLg: {
    fontFamily: FontFamilies.heading,
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.28,
  },
  headlineMd: {
    fontFamily: FontFamilies.heading,
    fontSize: 22,
    lineHeight: 28,
  },
  headlineSm: {
    fontFamily: FontFamilies.heading,
    fontSize: 18,
    lineHeight: 24,
  },
  titleLg: {
    fontFamily: FontFamilies.bodyBold,
    fontSize: 17,
    lineHeight: 22,
  },
  titleMd: {
    fontFamily: FontFamilies.bodyBold,
    fontSize: 15,
    lineHeight: 20,
  },
  bodyLg: {
    fontFamily: FontFamilies.body,
    fontSize: 16,
    lineHeight: 22,
  },
  bodyMd: {
    fontFamily: FontFamilies.body,
    fontSize: 14,
    lineHeight: 20,
  },
  bodySm: {
    fontFamily: FontFamilies.body,
    fontSize: 12,
    lineHeight: 16,
  },
  labelLg: {
    fontFamily: FontFamilies.heading,
    fontSize: 14,
    lineHeight: 18,
    letterSpacing: 0.14,
  },
  labelMd: {
    fontFamily: FontFamilies.heading,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.24,
  },
  labelSm: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.22,
  },
};

export const webNoOutline: TextStyle = Platform.select({
  web: {
    outlineStyle: "none",
    outlineWidth: 0,
  } as unknown as TextStyle,
  default: {},
});

export const InkGradients = {
  light: {
    mesh:
      "radial-gradient(circle at 12% 18%, rgba(124, 58, 237, 0.34) 0%, transparent 45%), " +
      "radial-gradient(circle at 88% 22%, rgba(251, 113, 133, 0.32) 0%, transparent 45%), " +
      "radial-gradient(circle at 48% 85%, rgba(124, 58, 237, 0.30) 0%, transparent 50%), " +
      "radial-gradient(circle at 80% 78%, rgba(244, 63, 94, 0.30) 0%, transparent 45%)",
    ambient:
      "radial-gradient(rgba(124, 58, 237, 0.12) 1.5px, transparent 1.5px), " +
      "radial-gradient(circle at 10% 12%, rgba(124, 58, 237, 0.22) 0%, transparent 44%), " +
      "radial-gradient(circle at 90% 18%, rgba(251, 113, 133, 0.20) 0%, transparent 46%), " +
      "radial-gradient(circle at 75% 88%, rgba(221, 24, 128, 0.16) 0%, transparent 48%), " +
      "radial-gradient(circle at 18% 84%, rgba(124, 58, 237, 0.16) 0%, transparent 46%)",
    primaryAction: "linear-gradient(135deg, #630ed4 0%, #7c3aed 52%, #dd1880 100%)",
    secondaryAction: "linear-gradient(135deg, #b40066 0%, #dd1880 100%)",
    outgoingBubble: "linear-gradient(135deg, #dd1880 0%, #dd1880 100%)",
    highlightCard: "linear-gradient(135deg, rgba(255, 217, 227, 0.94) 0%, rgba(255, 217, 227, 0.72) 100%)",
  },
  dark: {
    mesh:
      "radial-gradient(circle at 12% 18%, rgba(154, 114, 255, 0.30) 0%, transparent 46%), " +
      "radial-gradient(circle at 88% 22%, rgba(255, 102, 179, 0.24) 0%, transparent 46%), " +
      "radial-gradient(circle at 48% 85%, rgba(124, 58, 237, 0.26) 0%, transparent 52%), " +
      "radial-gradient(circle at 80% 78%, rgba(221, 24, 128, 0.22) 0%, transparent 48%)",
    ambient:
      "radial-gradient(rgba(210, 187, 255, 0.10) 1.5px, transparent 1.5px), " +
      "radial-gradient(circle at 10% 12%, rgba(154, 114, 255, 0.22) 0%, transparent 45%), " +
      "radial-gradient(circle at 90% 18%, rgba(255, 102, 179, 0.16) 0%, transparent 46%), " +
      "radial-gradient(circle at 75% 88%, rgba(221, 24, 128, 0.15) 0%, transparent 48%), " +
      "radial-gradient(circle at 18% 84%, rgba(124, 58, 237, 0.16) 0%, transparent 46%)",
    primaryAction: "linear-gradient(135deg, #7c3aed 0%, #9a72ff 50%, #ff66b3 100%)",
    secondaryAction: "linear-gradient(135deg, #b40066 0%, #dd1880 100%)",
    outgoingBubble: "linear-gradient(135deg, #dd1880 0%, #dd1880 100%)",
    highlightCard: "linear-gradient(135deg, rgba(90, 20, 56, 0.88) 0%, rgba(74, 25, 50, 0.72) 100%)",
  },
} as const;

export function webGradient(css: string): ViewStyle {
  if (Platform.OS !== "web") return {};
  return { backgroundImage: css } as unknown as ViewStyle;
}

export function webBlur(px = 12): ViewStyle {
  if (Platform.OS !== "web") return {};
  return {
    backdropFilter: `blur(${px}px)`,
    WebkitBackdropFilter: `blur(${px}px)`,
  } as unknown as ViewStyle;
}

export function inkShadow(
  size: "sm" | "md" | "lg" = "sm",
  inkColor: string = Colors.light.ink
): ViewStyle {
  const offset = size === "lg" ? 5 : size === "md" ? 4 : 2.5;
  return {
    borderWidth: 2,
    borderColor: inkColor,
    ...Platform.select({
      ios: {
        shadowColor: inkColor,
        shadowOffset: { width: offset, height: offset },
        shadowOpacity: 1,
        shadowRadius: 0,
      },
      android: {
        elevation: size === "lg" ? 6 : 4,
      },
      default: {
        boxShadow: `${offset}px ${offset}px 0px ${inkColor}`,
      },
    }),
  };
}
