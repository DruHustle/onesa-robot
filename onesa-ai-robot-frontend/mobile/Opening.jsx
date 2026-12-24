// Onesa opening screen, version 1: original artwork, one headline, one main action.
// Every Onesa native app ships the same component and passes its own artwork, colours and copy.
// The artwork is always shown on the product's dark ink, so contrast is the same in light and
// dark appearance. React Native core only: no extra native module.
import React, { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo, Animated, Easing, Pressable, ScrollView, StatusBar, StyleSheet, Text, View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// `bar` is where the logo ends, in percent of the artwork, so the top stays dark behind it at every text size.
const fade = (ink, wide, bar) => wide
  ? `linear-gradient(90deg, ${ink}00 55%, ${ink} 100%)`
  : `linear-gradient(180deg, ${ink}F0 0%, ${ink}C4 ${bar}%, ${ink}00 ${bar + 20}%, ${ink}00 ${Math.max(46, bar + 20)}%, ${ink} 96%)`;

export function OpeningButton({ children, onPress, theme, kind = "primary", disabled = false, busy = false, testID }) {
  const primary = kind === "primary";
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled, busy }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary
          ? { backgroundColor: theme.accent }
          : { backgroundColor: `${theme.text}1F` },
        (pressed || disabled) && { opacity: disabled ? 0.6 : 0.82 },
      ]}
    >
      <Text maxFontSizeMultiplier={1.6} style={[styles.buttonText, { color: primary ? theme.onAccent : theme.text }]}>{children}</Text>
    </Pressable>
  );
}

export function OpeningLink({ children, onPress, theme, disabled = false, role = "link", testID }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole={role}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={{ left: 6, right: 6 }}
      style={({ pressed }) => [styles.link, (pressed || disabled) && { opacity: 0.6 }]}
    >
      <Text maxFontSizeMultiplier={1.8} style={[styles.linkText, { color: theme.soft }]}>{children}</Text>
    </Pressable>
  );
}

export default function Opening({ art, theme, lockup, title, lead, note, children, links }) {
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const wide = width >= 640 && width > height;
  const [settle] = useState(() => new Animated.Value(0));
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => true)
      .then((reduced) => {
        if (reduced) settle.setValue(1);
        else Animated.timing(settle, {
          toValue: 1, duration: 1400, easing: Easing.out(Easing.cubic), useNativeDriver: true,
        }).start();
      });
  }, [settle]);
  const column = wide ? width * 0.5 : width;
  const size = Math.round(Math.max(34, Math.min(column * 0.118, 60)));
  const artHeight = wide ? height : Math.min(width * 1.25, height * (fontScale > 1.4 ? 0.42 : 0.62));
  const bar = Math.min(40, Math.max(18, Math.round(((insets.top + 56) / artHeight) * 100)));
  const scale = settle.interpolate({ inputRange: [0, 1], outputRange: [1.07, 1] });
  return (
    <View style={[styles.root, { backgroundColor: theme.ink }]}>
      <StatusBar barStyle="light-content" />
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
        style={[styles.art, { width: wide ? width * 0.54 : width, height: artHeight }]}
      >
        <Animated.Image source={art} resizeMode="cover" style={[styles.fill, { transform: [{ scale }] }]} />
        <View style={[StyleSheet.absoluteFill, { experimental_backgroundImage: fade(theme.ink, wide, bar) }]} />
      </View>
      <ScrollView
        style={wide && { marginLeft: width * 0.5 }}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + 18,
            paddingBottom: insets.bottom + 18,
            paddingLeft: wide ? 16 : insets.left + 24,
            paddingRight: insets.right + 24,
          },
        ]}
        bounces={false}
      >
        <View style={styles.lockup}>{lockup}</View>
        <View style={[styles.copy, { marginTop: wide ? 24 : artHeight * 0.45 }]}>
          {/* Keeps the words readable over the artwork when a notice or large text moves them up. */}
          {!wide && (
            <View pointerEvents="none" style={[styles.shade, { left: -width, right: -width, bottom: -height }]}>
              <View style={[styles.shadeEdge, { experimental_backgroundImage: `linear-gradient(180deg, ${theme.ink}00 0%, ${theme.ink}A6 100%)` }]} />
              <View style={{ flex: 1, backgroundColor: `${theme.ink}A6` }} />
            </View>
          )}
          <Text
            accessibilityRole="header"
            maxFontSizeMultiplier={1.35}
            style={[styles.title, { color: theme.text, fontSize: size, lineHeight: Math.round(size * 1.04), letterSpacing: -0.035 * size }]}
          >
            {title}
          </Text>
          <Text style={[styles.lead, { color: theme.soft }]}>{lead}</Text>
          <View style={styles.actions}>{children}</View>
          {!!note && <Text style={[styles.note, { color: theme.soft }]}>{note}</Text>}
          {!!links && <View style={styles.links}>{links}</View>}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  art: { position: "absolute", top: 0, left: 0, overflow: "hidden" },
  fill: { width: "100%", height: "100%" },
  content: { flexGrow: 1, justifyContent: "space-between" },
  lockup: { alignItems: "flex-start" },
  copy: { width: "100%", maxWidth: 560, alignSelf: "center" },
  shade: { position: "absolute", top: -88 },
  shadeEdge: { height: 96 },
  title: { fontWeight: "800" },
  lead: { marginTop: 12, fontSize: 18, lineHeight: 26 },
  actions: { marginTop: 24, gap: 10 },
  button: { minHeight: 54, paddingHorizontal: 24, paddingVertical: 14, borderRadius: 28, alignItems: "center", justifyContent: "center" },
  buttonText: { fontSize: 17, fontWeight: "700", textAlign: "center" },
  note: { marginTop: 16, fontSize: 14, lineHeight: 20 },
  links: { marginTop: 10, flexDirection: "row", flexWrap: "wrap", columnGap: 20 },
  link: { minHeight: 44, justifyContent: "center" },
  linkText: { fontSize: 14, fontWeight: "600" },
});
