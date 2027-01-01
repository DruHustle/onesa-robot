import React, {useEffect, useState, useRef} from 'react';
import {ActivityIndicator, Alert, AppState, Linking, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, View, useColorScheme, useWindowDimensions} from 'react-native';
import {SafeAreaProvider, SafeAreaView} from 'react-native-safe-area-context';
import * as Browser from 'expo-web-browser';
import * as SecureStore from 'expo-secure-store';
import {randomUUID} from 'expo-crypto';
import {registerWithOnesa} from './registration.mjs';
import {ORIGIN} from './session.mjs';
import {createOperator} from './operator.mjs';
import BrandLockup from './BrandLockup.jsx';
import Opening, {OpeningButton, OpeningLink} from './Opening.jsx';
import {Banner, Body, Button, Card, Fact, Heading, LinkButton, Pill, usePalette} from './ui.jsx';
import {openingTheme, roleName, simulatorHint, simulatorTitle, taskReason, taskState, taskTime} from './presentation.mjs';

const links = {
  demo:'https://robot.onesa.eu/demo',
  recover:'https://portal.onesa.eu/account/security',
  remove:'https://portal.onesa.eu/account/delete',
  privacy:'https://onesa.eu/en/privacy',
};
const stopNote = 'Available during other requests. No physical actuation is supported.';
function openPage(url) {
  Linking.openURL(url).catch(() => Alert.alert('Page not opened', 'Open ' + url + ' in your browser.'));
}

export default function App() {
  const model = useRef(null);
  // React Native does not measure text again when the system text size changes, so draw the screen anew.
  const {fontScale} = useWindowDimensions();
  const [view, setView] = useState({account:null, items:[], selected:null, busy:false,
    stopping:false, available:false, error:'', message:''});
  useEffect(() => {
    const operator = createOperator({openBrowser:Browser.openAuthSessionAsync, uuid:randomUUID,
      changed:setView, storage:{
        get:key=>SecureStore.getItemAsync(key),
        set:(key,value)=>SecureStore.setItemAsync(key,value,{keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY}),
        remove:key=>SecureStore.deleteItemAsync(key)
      }});
    model.current = operator;
    let active = AppState.currentState === 'active', focused = true;
    const visibility = () => operator.foregroundChanged(active && focused);
    visibility();
    const activity = AppState.addEventListener('change', value=>{active=value === 'active';visibility();});
    // Android notification shade/window focus can change without AppState changing.
    const focus = Platform.OS === 'android' ? [
      AppState.addEventListener('blur', ()=>{focused=false;visibility();}),
      AppState.addEventListener('focus', ()=>{focused=true;visibility();})
    ] : [];
    const incoming = Linking.addEventListener('url', event=>{void operator.link(event.url);});
    void Linking.getInitialURL().then(url=>operator.start(url)).catch(()=>operator.start());
    return () => {activity.remove();focus.forEach(listener=>listener.remove());incoming.remove();operator.dispose();if(model.current === operator) model.current=null;};
  }, []);
  const {account, busy, error} = view;
  const [registering, setRegistering] = useState(false);
  const registrationOpen = useRef(false);
  async function register(audience) {
    if (registrationOpen.current) return;
    registrationOpen.current = true;
    setRegistering(true);
    try {
      const origin = process.env.EXPO_PUBLIC_ONESA_REGISTRATION_ORIGIN ||
        (ORIGIN === 'https://robot.onesa.eu' ? 'https://account.onesa.eu' : '');
      if (!origin) throw new Error('Registration is unavailable in this environment.');
      await registerWithOnesa(Browser.openAuthSessionAsync, Platform.OS, audience, () => model.current?.connect(true), origin);
    } catch (error) {
      Alert.alert('Onesa registration', error.message);
    } finally {
      registrationOpen.current = false;
      setRegistering(false);
    }
  }
  function confirmCommand(title, kind, id) {
    const confirm = model.current?.review(kind,id);
    Alert.alert(title,
      'This affects only the software simulator. If Onesa MFA is needed, complete it in the system browser, then review and confirm the operation again.',
      [{text:'Cancel',style:'cancel'}, {text:'Confirm simulation',onPress:()=>{void confirm?.();}}]);
  }
  return <SafeAreaProvider>{account
    ? <Operator key={fontScale} view={view} model={model} confirmCommand={confirmCommand}
        registering={registering} requestAccess={()=>{void register('admin');}} />
    : <Opening key={fontScale} art={require('./assets/opening.jpg')} theme={openingTheme} lockup={<BrandLockup onDark />}
        title="Nothing moves without you."
        lead="Supervise the simulator, approve each check, and stop it at any moment."
        note="Under development. Software simulation only. No physical robot is connected."
        links={<>
          <OpeningLink theme={openingTheme} role="button" disabled={busy || registering} onPress={()=>{void register('admin');}}>Request administrator access</OpeningLink>
          <OpeningLink theme={openingTheme} onPress={()=>openPage(links.recover)}>Recover account</OpeningLink>
          <OpeningLink theme={openingTheme} onPress={()=>openPage(links.remove)}>Delete account</OpeningLink>
          <OpeningLink theme={openingTheme} onPress={()=>openPage(links.privacy)}>Privacy</OpeningLink>
        </>}>
        {!!error && <Text accessibilityRole="alert" style={styles.openingError}>{error}</Text>}
        <OpeningButton theme={openingTheme} disabled={busy || registering} busy={busy} onPress={()=>{void model.current?.connect(true);}}>
          {busy ? 'One moment…' : 'Sign in with Onesa'}
        </OpeningButton>
        <OpeningButton theme={openingTheme} kind="secondary" disabled={busy || registering} busy={registering} onPress={()=>{void register('user');}}>
          Create an Onesa account
        </OpeningButton>
      </Opening>}</SafeAreaProvider>;
}

function Operator({view, model, confirmCommand, registering, requestAccess}) {
  const {account, items, selected, busy, stopping, available, error, message} = view;
  const colors = usePalette();
  const dark = useColorScheme() === 'dark';
  // At very large text the fixed Stop bar keeps only its button; the note moves into the page.
  const largeText = useWindowDimensions().fontScale > 1.5;
  const viewer = account.role === 'viewer';
  // Between observations the controls are locked; without an error that is only a moment of loading.
  const reading = !available && !error;
  const position = view.observation?.status.position_radians;
  return <SafeAreaView style={[styles.fill, {backgroundColor:colors.canvas}]}>
    <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
    <View style={[styles.header, {borderColor:colors.border}]}>
      <BrandLockup />
      <LinkButton colors={colors} role="button" disabled={busy} onPress={()=>{void model.current?.logout();}}>Sign out</LinkButton>
    </View>
    <ScrollView style={styles.fill} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>
      <View style={styles.pills}><Pill colors={colors}>Simulation</Pill><Pill colors={colors}>Under development</Pill></View>
      {!!error && <Banner tone="error" colors={colors}>{error}</Banner>}
      {largeText && !viewer && <Body colors={colors} muted>{'Stop: ' + stopNote}</Body>}
      {!!message && <Banner tone="success" colors={colors}>{message}</Banner>}

      <Card colors={colors}>
        <View style={styles.titleRow}>
          <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={[styles.title, {color:colors.text}]}>
            {reading ? 'Reading the simulator' : simulatorTitle(view)}
          </Text>
          {(busy || reading) && <ActivityIndicator accessibilityLabel="Working" color={colors.accent} />}
        </View>
        <Body colors={colors} muted>{simulatorHint(view)}</Body>
        <Fact colors={colors} label="Synthetic joint position">{available && Number.isFinite(position) ? position.toFixed(4) + ' rad' : 'Unavailable'}</Fact>
        {!viewer && <>
          <Button colors={colors} kind={view.canReset ? 'secondary' : 'primary'} disabled={busy||stopping||!view.canPropose} onPress={()=>{void model.current?.command('propose');}}>Propose 0.1 rad simulation check</Button>
          <Button colors={colors} kind={view.canReset ? 'primary' : 'secondary'} disabled={busy||stopping||!view.canReset} onPress={()=>confirmCommand('Reset the simulation Stop latch?','reset')}>Reset simulator Stop (MFA required)</Button>
        </>}
      </Card>

      {viewer && <Card colors={colors}>
        <Heading colors={colors}>Try it yourself</Heading>
        <Body colors={colors} muted>The demo shows every step with sample data. To run checks here, request access and an administrator reviews it.</Body>
        <View>
          <LinkButton colors={colors} onPress={()=>openPage(links.demo)}>Open the demo</LinkButton>
          <LinkButton colors={colors} role="button" disabled={busy||registering} onPress={requestAccess}>Request access</LinkButton>
        </View>
      </Card>}

      {selected && <Card colors={colors} style={{borderColor:colors.accent}}>
        <Heading colors={colors}>Selected task</Heading>
        <Fact colors={colors} label="State">{taskState(selected)}</Fact>
        <Fact colors={colors} label="Target">{selected.position + ' rad'}</Fact>
        <Fact colors={colors} label="Created">{taskTime(selected)}</Fact>
        {!!taskReason(selected) && <Fact colors={colors} label="Reason">{taskReason(selected)}</Fact>}
        <Text selectable style={[styles.id, {color:colors.muted}]}>{selected.id}</Text>
        {!viewer && selected.state==='proposed' && <Button colors={colors} disabled={busy||stopping||!view.canApprove} onPress={()=>confirmCommand('Approve this simulation proposal?','approve',selected.id)}>Approve simulated motion</Button>}
        {!viewer && ['proposed','running'].includes(selected.state) && <Button colors={colors} kind="secondary" disabled={busy||stopping||!available} onPress={()=>{void model.current?.command('cancel',selected.id);}}>{selected.state==='running'?'Cancel running simulation':'Cancel proposal'}</Button>}
      </Card>}

      <View style={styles.section}>
        <Heading colors={colors}>Simulator task journal</Heading>
        {!items.length && <Card colors={colors}><Body colors={colors} muted>{available ? 'No tasks for this operator.' : reading ? 'Loading your tasks…' : 'Current task history is unavailable.'}</Body></Card>}
        {items.map(task=><Pressable key={task.id} accessibilityRole="button" accessibilityState={{selected:task.id===selected?.id,disabled:busy||!available}}
          accessibilityLabel={`${taskState(task)}, ${taskTime(task)}, task ${task.id.slice(0,8)}`}
          disabled={busy||!available} onPress={()=>{void model.current?.select(task.id);}}
          style={({pressed})=>[styles.row,{backgroundColor:colors.surface,borderColor:task.id===selected?.id?colors.accent:colors.border},pressed&&styles.pressed]}>
          <View style={styles.rowText}>
            <Text style={[styles.rowTitle,{color:colors.text}]}>{taskState(task)}</Text>
            <Text style={[styles.rowDetail,{color:colors.muted}]}>{taskTime(task)} · {task.id.slice(0,8)}</Text>
          </View>
          <Text style={[styles.chevron,{color:colors.muted}]}>›</Text>
        </Pressable>)}
        <Button colors={colors} kind="secondary" disabled={busy||stopping} onPress={()=>{void model.current?.refresh();}}>Refresh</Button>
        <Body colors={colors} muted>Observations renew supervision only while this app is active. The independent backend watchdog stops an unobserved task.</Body>
      </View>

      <Card colors={colors}>
        <Heading colors={colors}>Your account</Heading>
        <Fact colors={colors} label="Name">{account.name}</Fact>
        <Fact colors={colors} label="Robot access">{roleName(account.role)}</Fact>
        <View>
          <LinkButton colors={colors} onPress={()=>openPage(links.recover)}>Account security</LinkButton>
          <LinkButton colors={colors} onPress={()=>openPage(links.privacy)}>Privacy</LinkButton>
          <LinkButton colors={colors} onPress={()=>openPage(links.remove)}>Delete account</LinkButton>
        </View>
      </Card>
    </ScrollView>
    {/* Stop stays outside the scroll area, so it is reachable from every position and during other requests.
        The server accepts it from operators and administrators only. */}
    {!viewer && <View style={[styles.stopBar, {backgroundColor:colors.surface, borderColor:colors.stop}]}>
      <Button colors={colors} kind="stop" disabled={stopping} busy={stopping} onPress={()=>{void model.current?.stop();}}>{stopping ? 'STOP request in progress' : 'STOP simulator now'}</Button>
      {!largeText && <Text style={[styles.stopNote, {color:colors.muted}]}>{stopNote}</Text>}
    </View>}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  fill:{flex:1},
  pressed:{opacity:0.8},
  openingError:{color:openingTheme.text, fontSize:16, lineHeight:23, fontWeight:'600', borderLeftWidth:4, borderLeftColor:openingTheme.accent, paddingLeft:12, marginBottom:6},
  header:{flexDirection:'row', flexWrap:'wrap', alignItems:'center', justifyContent:'space-between', columnGap:12, paddingHorizontal:20, paddingVertical:4, borderBottomWidth:StyleSheet.hairlineWidth},
  page:{padding:20, gap:16, width:'100%', maxWidth:680, alignSelf:'center'},
  pills:{flexDirection:'row', flexWrap:'wrap', gap:8},
  titleRow:{flexDirection:'row', alignItems:'center', justifyContent:'space-between', gap:12},
  title:{flex:1, fontSize:26, lineHeight:32, fontWeight:'800', letterSpacing:-0.6},
  section:{gap:12, paddingTop:8},
  id:{fontSize:13, lineHeight:18},
  row:{minHeight:64, flexDirection:'row', alignItems:'center', gap:12, paddingHorizontal:18, paddingVertical:11, borderRadius:16, borderWidth:1.5},
  rowText:{flex:1, gap:2},
  rowTitle:{fontSize:16, lineHeight:21, fontWeight:'700'},
  rowDetail:{fontSize:14, lineHeight:19},
  chevron:{fontSize:24, lineHeight:28},
  stopBar:{gap:6, paddingHorizontal:20, paddingTop:12, paddingBottom:10, borderTopWidth:2},
  stopNote:{fontSize:13, lineHeight:18, textAlign:'center'},
});
