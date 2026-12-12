// Adopt the UIScene life cycle that apps built with the iOS 27 SDK must use:
// without it iOS asserts at launch. Expo 57 ships `ExpoAppSceneDelegate`
// (Objective-C name `EXExpoAppSceneDelegate`) but its prebuild template still
// creates the window in the app delegate, so this plugin switches both over.
// Each step refuses to guess: if the template changes, prebuild fails here
// instead of shipping an app that crashes at launch.
const { withAppDelegate, withInfoPlist } = require('expo/config-plugins');

const SCENE_DELEGATE = 'EXExpoAppSceneDelegate';

function applySceneManifest(info) {
  const existing = info.UIApplicationSceneManifest;
  if (existing !== undefined && JSON.stringify(existing) !== JSON.stringify(sceneManifest()))
    throw new Error('Info.plist already declares a different UIApplicationSceneManifest');
  return { ...info, UIApplicationSceneManifest: sceneManifest() };
}

function sceneManifest() {
  return {
    UIApplicationSupportsMultipleScenes: false,
    UISceneConfigurations: {
      UIWindowSceneSessionRoleApplication: [
        { UISceneConfigurationName: 'Default Configuration', UISceneDelegateClassName: SCENE_DELEGATE },
      ],
    },
  };
}

const DECLARATION = 'class AppDelegate: ExpoAppDelegate {';
const PROVIDER = 'class AppDelegate: ExpoAppDelegate, ExpoReactNativeFactoryProvider {';
const WINDOW_START = /\n#if os\(iOS\) \|\| os\(tvOS\)\n {4}window = UIWindow\(frame: UIScreen\.main\.bounds\)\n {4}factory\.startReactNative\(\n {6}withModuleName: "main",\n {6}in: window,\n {6}launchOptions: launchOptions\)\n#endif\n/;
const MARKER = '    // The scene delegate (Info.plist) creates the window and starts React Native.\n';

function adoptSceneDelegate(source) {
  if (source.includes(PROVIDER) && source.includes(MARKER) && !source.includes('UIWindow(frame:')) return source;
  const declarations = source.split(DECLARATION).length - 1;
  if (declarations !== 1) throw new Error('AppDelegate.swift: expected one ExpoAppDelegate declaration');
  if (!WINDOW_START.test(source))
    throw new Error('AppDelegate.swift: expected the template window and startReactNative block');
  const result = source.replace(DECLARATION, PROVIDER).replace(WINDOW_START, '\n' + MARKER);
  if (result.includes('UIWindow(frame:') || result.includes('startReactNative('))
    throw new Error('AppDelegate.swift: the app delegate still starts React Native');
  return result;
}

function withSceneLifecycle(config) {
  config = withInfoPlist(config, (mod) => {
    mod.modResults = applySceneManifest(mod.modResults);
    return mod;
  });
  return withAppDelegate(config, (mod) => {
    if (mod.modResults.language !== 'swift') throw new Error('AppDelegate: expected the Swift template');
    mod.modResults.contents = adoptSceneDelegate(mod.modResults.contents);
    return mod;
  });
}

module.exports = withSceneLifecycle;
module.exports.applySceneManifest = applySceneManifest;
module.exports.adoptSceneDelegate = adoptSceneDelegate;
module.exports.SCENE_DELEGATE = SCENE_DELEGATE;
