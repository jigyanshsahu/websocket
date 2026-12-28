import { useWindowDimensions } from "react-native";

export const DESKTOP_BREAKPOINT = 900;
export const WIDE_DESKTOP_BREAKPOINT = 1200;

export function useResponsiveLayout() {
  const { width, height } = useWindowDimensions();
  return {
    width,
    height,
    isDesktop: width >= DESKTOP_BREAKPOINT,
    isWideDesktop: width >= WIDE_DESKTOP_BREAKPOINT,
    isCompact: width < 640,
  };
}
