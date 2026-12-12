import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const plugin = require('./plugins/with-scene-lifecycle.js');
const app = JSON.parse(readFileSync(new URL('./app.json', import.meta.url)));
// The pinned Expo template is what CI prebuilds from, so test against it directly.
const template = execFileSync('tar', ['-xzOf', 'node_modules/expo/template.tgz', 'package/ios/HelloWorld/AppDelegate.swift'],
  {cwd:new URL('.', import.meta.url), encoding:'utf8'});

test('the app config applies the scene life cycle plugin', () => {
  assert.ok(app.expo.plugins.includes('./plugins/with-scene-lifecycle'));
});

test('Info.plist declares one window scene served by Expo\'s scene delegate', () => {
  const info = plugin.applySceneManifest({CFBundleDisplayName:'Onesa Robot'});
  assert.equal(info.CFBundleDisplayName, 'Onesa Robot');
  assert.deepEqual(info.UIApplicationSceneManifest, {
    UIApplicationSupportsMultipleScenes:false,
    UISceneConfigurations:{UIWindowSceneSessionRoleApplication:[
      {UISceneConfigurationName:'Default Configuration', UISceneDelegateClassName:'EXExpoAppSceneDelegate'}]},
  });
  assert.deepEqual(plugin.applySceneManifest(info), info);
  assert.throws(() => plugin.applySceneManifest({UIApplicationSceneManifest:{UIApplicationSupportsMultipleScenes:true}}),
    /different UIApplicationSceneManifest/);
});

test('the pinned template\'s app delegate stops creating the window and provides the factory', () => {
  const adopted = plugin.adoptSceneDelegate(template);
  assert.match(adopted, /class AppDelegate: ExpoAppDelegate, ExpoReactNativeFactoryProvider \{/);
  assert.doesNotMatch(adopted, /UIWindow\(frame:|startReactNative\(/);
  // The factory is still created at launch, which the scene delegate requires.
  assert.match(adopted, /reactNativeFactory = factory/);
  assert.match(adopted, /return super\.application\(application, didFinishLaunchingWithOptions: launchOptions\)/);
  assert.equal(plugin.adoptSceneDelegate(adopted), adopted);
});

test('an unexpected app delegate fails prebuild instead of shipping a launch crash', () => {
  assert.throws(() => plugin.adoptSceneDelegate(template.replace('class AppDelegate: ExpoAppDelegate {', 'class AppDelegate: Other {')),
    /one ExpoAppDelegate declaration/);
  assert.throws(() => plugin.adoptSceneDelegate(template.replace('withModuleName: "main"', 'withModuleName: "other"')),
    /template window and startReactNative block/);
});
