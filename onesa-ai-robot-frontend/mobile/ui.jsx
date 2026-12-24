import React from 'react';
import {Pressable, StyleSheet, Text, View, useColorScheme} from 'react-native';
import {palettes} from './presentation.mjs';

export const usePalette = () => palettes[useColorScheme() === 'dark' ? 'dark' : 'light'];

export function Button({children, onPress, disabled = false, busy = false, kind = 'primary', colors, hint}) {
  const look = disabled && kind !== 'stop'
    ? {backgroundColor:colors.quiet, borderColor:colors.border, color:colors.muted}
    : {primary:{backgroundColor:colors.accent, borderColor:colors.accent, color:colors.onAccent},
      secondary:{backgroundColor:colors.surface, borderColor:colors.accent, color:colors.accent},
      stop:{backgroundColor:colors.stop, borderColor:colors.stop, color:colors.onStop}}[kind];
  return <Pressable accessibilityRole="button" accessibilityState={{disabled, busy}} accessibilityHint={hint}
    disabled={disabled} onPress={onPress}
    style={({pressed}) => [styles.button, {backgroundColor:look.backgroundColor, borderColor:look.borderColor},
      pressed && styles.pressed]}>
    <Text style={[styles.buttonText, {color:look.color}]}>{children}</Text>
  </Pressable>;
}

export function LinkButton({children, onPress, disabled = false, role = 'link', colors}) {
  return <Pressable accessibilityRole={role} accessibilityState={{disabled}} disabled={disabled} onPress={onPress}
    style={({pressed}) => [styles.link, pressed && styles.pressed]}>
    <Text style={[styles.linkText, {color:disabled ? colors.muted : colors.accent}]}>{children}</Text>
  </Pressable>;
}

export function Card({children, colors, style}) {
  return <View style={[styles.card, {backgroundColor:colors.surface, borderColor:colors.border}, style]}>{children}</View>;
}

export function Heading({children, colors}) {
  return <Text accessibilityRole="header" style={[styles.heading, {color:colors.text}]}>{children}</Text>;
}

export function Body({children, colors, muted = false, ...props}) {
  return <Text {...props} style={[styles.body, {color:muted ? colors.muted : colors.text}]}>{children}</Text>;
}

export function Pill({children, colors}) {
  return <View style={[styles.pill, {borderColor:colors.border, backgroundColor:colors.quiet}]}>
    <Text style={[styles.pillText, {color:colors.text}]}>{children}</Text>
  </View>;
}

export function Fact({label, children, colors}) {
  return <View style={styles.fact} accessible accessibilityLabel={`${label}: ${children}`}>
    <Text style={[styles.body, {color:colors.muted}]}>{label}</Text>
    <Text style={[styles.body, styles.value, {color:colors.text}]}>{children}</Text>
  </View>;
}

export function Banner({children, tone, colors}) {
  return <View style={[styles.banner, {backgroundColor:colors[tone + 'Surface'], borderColor:colors[tone]}]}>
    <Text accessibilityRole="alert" style={[styles.body, styles.bannerText, {color:colors[tone]}]}>{children}</Text>
  </View>;
}

const styles = StyleSheet.create({
  button:{minHeight:52, paddingHorizontal:20, paddingVertical:13, borderRadius:26, borderWidth:1.5, alignItems:'center', justifyContent:'center'},
  buttonText:{fontSize:16, lineHeight:21, fontWeight:'700', textAlign:'center'},
  pressed:{opacity:0.8},
  link:{minHeight:50, justifyContent:'center'},
  linkText:{fontSize:16, fontWeight:'600'},
  card:{padding:18, gap:12, borderRadius:20, borderWidth:1},
  heading:{fontSize:21, lineHeight:27, fontWeight:'700', letterSpacing:-0.3},
  body:{fontSize:15, lineHeight:22},
  pill:{alignSelf:'flex-start', paddingHorizontal:11, paddingVertical:4, borderRadius:14, borderWidth:1},
  pillText:{fontSize:13, lineHeight:18, fontWeight:'700'},
  fact:{flexDirection:'row', flexWrap:'wrap', justifyContent:'space-between', columnGap:16},
  value:{fontWeight:'600', fontVariant:['tabular-nums']},
  banner:{borderLeftWidth:4, borderRadius:10, paddingHorizontal:14, paddingVertical:10},
  bannerText:{fontWeight:'600'},
});
