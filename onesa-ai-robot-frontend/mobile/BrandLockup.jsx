import React from 'react';
import {Image, StyleSheet, Text, View, useColorScheme} from 'react-native';

// Onesa product lockup (owner standard 2026-12-11): [Robot mark] onesa robot.
// The mark is a byte-identical copy of the provenance-pinned web icon
// (brand.test.mjs). One accessible name covers the whole lockup.
const WORD = 30;
/** `onDark` is for the opening artwork, which is dark in both appearances. */
export default function BrandLockup({onDark = false}) {
  const styles = useColorScheme() === 'dark' || onDark ? dark : light;
  return <View accessible accessibilityRole="header" accessibilityLabel="Onesa Robot" style={styles.lockup}>
    <Image source={require('./assets/onesa-robot-64.png')} style={styles.mark} accessibilityIgnoresInvertColors />
    <Text style={styles.text} numberOfLines={1} maxFontSizeMultiplier={1.25}>
      <Text style={styles.word}>onesa</Text> <Text style={styles.product}>robot</Text>
    </Text>
  </View>;
}
const sheet = (word, product) => StyleSheet.create({
  lockup:{flexDirection:'row', alignItems:'center', flexShrink:1, gap:Math.round(WORD * 0.2)},
  mark:{width:Math.round(WORD * 0.62), height:Math.round(WORD * 0.62)},
  text:{fontSize:WORD, color:word, flexShrink:1},
  word:{fontSize:WORD, fontWeight:'800', letterSpacing:-0.9, color:word},
  product:{fontSize:Math.round(WORD * 0.42), fontWeight:'400', color:product},
});
// Robot teal: at least 4.5:1 on each background, so it passes WCAG AA as small text.
const light = sheet('#10263E', '#0F766E');
const dark = sheet('#F1FAF9', '#A7F3E6');
