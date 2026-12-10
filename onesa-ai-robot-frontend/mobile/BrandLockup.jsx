import React from 'react';
import {Image, StyleSheet, Text, View} from 'react-native';

// Onesa product lockup (owner standard 2026-12-11): [Robot mark] onesa robot.
// The mark is a byte-identical copy of the provenance-pinned web icon
// (brand.test.mjs). One accessible name covers the whole lockup.
const WORD = 30;
export default function BrandLockup() {
  return <View accessible accessibilityRole="header" accessibilityLabel="Onesa Robot" style={styles.lockup}>
    <Image source={require('./assets/onesa-robot-64.png')} style={styles.mark} accessibilityIgnoresInvertColors />
    <Text style={styles.text} numberOfLines={1}>
      <Text style={styles.word}>onesa</Text> <Text style={styles.product}>robot</Text>
    </Text>
  </View>;
}
const styles = StyleSheet.create({
  lockup:{flexDirection:'row', alignItems:'center', gap:Math.round(WORD * 0.2)},
  mark:{width:Math.round(WORD * 0.62), height:Math.round(WORD * 0.62)},
  text:{fontSize:WORD, color:'#192739'},
  word:{fontSize:WORD, fontWeight:'800', letterSpacing:-0.9, color:'#192739'},
  // Robot teal: 5.5:1 on the white screen, so it passes WCAG AA as small text.
  product:{fontSize:Math.round(WORD * 0.42), fontWeight:'400', color:'#0f766e'},
});
