# ReanimatedSwipeable takes over a React Native list's scroll on Android (gesture-handler 3.x)

Minimal reproduction for [react-native-gesture-handler#4670](https://github.com/software-mansion/react-native-gesture-handler/issues/4670).

On Android, a `ReanimatedSwipeable` row inside React Native's own `FlatList` can take the touch away from a vertical scroll. A scroll with a slight sideways drift (a normal thumb arc) stops, and the row under the finger swipes open instead. With gesture-handler's `FlatList` the scroll keeps the touch. iOS behaves correctly with both.

On **3.3.0** this happened on every drifting drag. On **3.5.0** it only happens on the **first drag after app launch**, but there it happens every time, in debug and release builds.

## Versions

- react-native-gesture-handler 3.5.0 (originally reported on 3.3.0)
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

1. Launch the app (or force-stop and relaunch it). With the bar showing **React Native's FlatList (bug)**, make the first touch a drag upward with a slight sideways drift. The list doesn't scroll and the row under the finger swipes open to its red action.
2. Close the row and repeat the drag. On 3.5.0 the list now scrolls normally.
3. Tap the bar to switch to **gesture-handler's FlatList (works)**: the list scrolls and no row opens, including on the first drag.
4. A deliberate horizontal swipe opens a row in both modes.

With `adb` (coordinates for a 1080×2340 screen):

```sh
adb shell am force-stop com.example.rnghrepro && adb shell am start -n com.example.rnghrepro/.MainActivity
# wait for the list to appear, then:
adb shell input swipe 600 1800 350 900 600   # ~15° drift: row opens on the first drag after launch
adb shell input swipe 600 1800 600 900 600   # straight: scrolls
```

## Results on 3.5.0

| Scenario | Row opens / scroll stops |
|---|---|
| First drifting drag after launch (debug build) | 8/8 |
| First drifting drag after launch (release build) | 6/6 |
| Later drifting drags in the same session | 0/30 |
| First drag, preceded by a tap on **any** swipeable row | 0/6 |
| First drag, preceded by a tap **outside** any swipeable | 3/3 |

## Cause on 3.5.0

3.5.0 added `cancelHandlersOnNativeTouchGrab`, which cancels detector-attached handlers that haven't activated when a native view such as the `ScrollView` takes the touch. That fixes later drags. The first drag loses a race instead. Found with temporary logging in gesture-handler's native code:

1. **One-time stall.** The first time a swipeable's pan moves to `BEGAN`, `orchestrator.onHandlerStateChange` blocks the UI thread. For native detectors that call dispatches the event to the detector view, and Reanimated handles it synchronously, so this looks like the cost of the first worklet run.

   | | Debug | Release |
   |---|---|---|
   | First gesture | ~144 ms | 118–129 ms |
   | Later gestures | ~4 ms | ~1.5 ms |

2. **Oversized first MOVE.** Because of the stall, the first MOVE delivered is already at dx ≈ -60, dy ≈ -215 px (release) / dx ≈ -85, dy ≈ -310 px (debug). That is past the pan's `activeOffsetX` (±26 px = 10 dp, so the config is applied correctly) and well past the ScrollView's touch slop, in a single event.

3. **Event ordering decides.** `RNGestureHandlerRootView.dispatchTouchEvent` runs the orchestrator before native dispatch. The pan activates on that MOVE, the root starts intercepting, and the `ScrollView` never sees a MOVE. It never calls `requestDisallowInterceptTouchEvent`, so the new cancellation never runs. (The `ReactScrollView` is a direct child of `RNGestureHandlerRootView` here, so nothing in between swallows the request; it is never made.)

Supporting observations:

- A **straight** first drag has the same stall and oversized first MOVE, but the pan doesn't qualify, so the ScrollView takes over and the new path cancels the pan correctly.
- On later drags MOVEs arrive about 40 px apart, so the ScrollView crosses its slop first.
- A tap on any swipeable row triggers the pan's `BEGAN` and pays the one-time cost, which is why it prevents the bug for every row. A tap outside any swipeable doesn't.

**How likely in practice.** With a ~120 ms window in release, a first scroll that starts on a swipeable row and moves faster than roughly 300 dp/s with a slight sideways arc opens the row. That's an ordinary scroll speed, so it should be easy to hit on lower-end Android devices. Faster devices should have a shorter stall (not measured). `adb input swipe` moves at constant speed from the first millisecond, so real fingers may hit it somewhat less often than 100%.

The race isn't specific to the first gesture: any single MOVE that crosses both the pan's activation threshold and the ScrollView's touch slop lets the pan win. Dropped frames or a fast flick should produce the same result (not reproduced directly).

## Possible fixes

- **Event ordering (untested).** When a detector-attached handler that hasn't activated yet would activate on a MOVE, let that MOVE go through native dispatch first, then activate only if no native view took the touch during that pass. The deferred handling in `onNativeDispatchEnd` looks like the natural hook. This would match iOS, where an already-recognized `UIScrollView` pan wins.

- **`failOffsetY` on the swipeable's pan (tested).** `PanGestureHandler` checks its fail conditions before its activation conditions, so adding `failOffsetY: [-10, 10]` to `ReanimatedSwipeable`'s pan config makes the pan fail on the oversized first MOVE. Debug build results:

  | Gesture | Unpatched | With `failOffsetY` ±10 dp |
  |---|---|---|
  | First drifting drag after launch | row opens | scrolls normally (4/4) |
  | Later drifting drags | scrolls | scrolls (8/8) |
  | Row swipe 5–30° off horizontal, later in session | opens | opens |
  | Swipe 40–50° off horizontal, later in session | opens | scrolls instead |
  | First-gesture row swipe, 5° off horizontal | opens | opens |
  | First-gesture row swipe, 10–20° off horizontal | opens | scrolls instead |

  Trade-off: because of the same first-gesture stall, a slightly diagonal first-gesture row swipe now scrolls instead of opening. `ReanimatedSwipeable` doesn't expose `failOffsetY` today, so this needs a prop or a default.

- **Remove the first-gesture stall** (Reanimated/worklets, or doing that setup when the gesture mounts). The ordering fix would make the same first-gesture trade-off as `failOffsetY`, so removing the stall seems to be the only way to fix both.

**Workaround:** use gesture-handler's `FlatList`/`ScrollView` so the scroll takes part in the orchestrator's arbitration, or patch `ReanimatedSwipeable` to add `failOffsetY` and accept the trade-off above.

## Cause on 3.3.0 (for reference)

When React Native's `ScrollView` starts dragging, it calls `requestDisallowInterceptTouchEvent(true)`. Gesture-handler 3.3.0 responds with `GestureHandlerOrchestrator.cancelAllLegacyHandlers()`, which only cancels handlers whose action type is one of the v1/v2 types. `ReanimatedSwipeable`'s pan comes from the v3 `usePanGesture`, so it's attached as `ACTION_TYPE_NATIVE_DETECTOR`, isn't cancelled, and activates once the total horizontal movement passes `activeOffsetX` (10 dp). Related: [#4432](https://github.com/software-mansion/react-native-gesture-handler/issues/4432) and [#4441](https://github.com/software-mansion/react-native-gesture-handler/pull/4441), which fixed the same gap for buttons only.
