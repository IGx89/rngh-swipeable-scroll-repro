# ReanimatedSwipeable takes over a React Native list's scroll on Android (gesture-handler 3.x)

Minimal reproduction for a react-native-gesture-handler issue.

On Android, a `ReanimatedSwipeable` row inside React Native's own `FlatList` can take the touch away from a vertical scroll that has already started. A scroll with a slight sideways drift (a normal thumb arc) stops, and the row under the finger swipes open instead. With gesture-handler's `FlatList` the scroll keeps the touch. iOS behaves correctly with both.

## Versions

- react-native-gesture-handler 3.3.0
- react-native-reanimated 4.7.1, react-native-worklets 0.13.0
- react-native 0.88.1, Expo SDK 58, Hermes
- Reproduced on a Samsung Galaxy XCover Pro (SM-G715U), Android 13

## Run it

Gesture-handler 3.x has native code, so this needs a development build. Expo Go / Snack (SDK 54) ship gesture-handler 2.x, where the bug doesn't occur.

```sh
npm install
npx expo run:android
```

## Reproduce

The whole repro is in [`App.js`](./App.js): 50 `ReanimatedSwipeable` rows, and a bar at the top that switches the list between React Native's `FlatList` and gesture-handler's.

1. With the bar showing **React Native's FlatList (bug)**, drag the list upward with a slight sideways drift. The list stops scrolling and the row under the finger swipes open to its red action.
2. Tap the bar to switch to **gesture-handler's FlatList (works)** and repeat the same drag. The list scrolls, and no row opens.
3. A deliberate horizontal swipe opens a row in both modes.

With `adb`, scripted drags show it reliably (coordinates for a 1080×2340 screen):

```sh
adb shell input swipe 600 1800 350 900 600   # ~15° drift: row opens with RN's FlatList
adb shell input swipe 600 1800 600 900 600   # straight: scrolls in both modes
```

## Cause

When React Native's `ScrollView` starts dragging, it calls `requestDisallowInterceptTouchEvent(true)`. Gesture-handler responds with `GestureHandlerOrchestrator.cancelAllLegacyHandlers()`, which only cancels handlers whose action type is one of the v1/v2 types. `ReanimatedSwipeable`'s pan comes from the v3 `usePanGesture`, so it's attached as `ACTION_TYPE_NATIVE_DETECTOR`, isn't cancelled, and activates once the total horizontal movement passes `activeOffsetX` (10 dp). Related: [#4432](https://github.com/software-mansion/react-native-gesture-handler/issues/4432) and [#4441](https://github.com/software-mansion/react-native-gesture-handler/pull/4441), which fixed the same gap for buttons only.
