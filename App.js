// Android: drag the list up with a slight sideways drift (a normal thumb arc).
// With React Native's FlatList, the row under the finger swipes open and the
// scroll stops once the drift passes 10 dp. With gesture-handler's FlatList,
// the scroll keeps the touch. iOS is fine with both.
import { useState } from 'react';
import { FlatList as RNFlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { FlatList as GHFlatList, GestureHandlerRootView } from 'react-native-gesture-handler';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';

const data = Array.from({ length: 50 }, (_, i) => String(i));

function Row({ item }) {
  return (
    <ReanimatedSwipeable renderRightActions={() => <View style={styles.action} />}>
      <View style={styles.row}>
        <Text>Row {item}</Text>
      </View>
    </ReanimatedSwipeable>
  );
}

export default function App() {
  const [useGH, setUseGH] = useState(false);
  const List = useGH ? GHFlatList : RNFlatList;

  return (
    <GestureHandlerRootView style={styles.root}>
      <Pressable style={styles.toggle} onPress={() => setUseGH((v) => !v)}>
        <Text style={styles.toggleText}>
          {useGH ? "gesture-handler's FlatList (works)" : "React Native's FlatList (bug)"} · tap to switch
        </Text>
      </Pressable>
      <List
        key={useGH ? 'gh' : 'rn'}
        data={data}
        keyExtractor={(item) => item}
        renderItem={({ item }) => <Row item={item} />}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
      />
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingTop: 48, backgroundColor: '#fff' },
  toggle: { padding: 16, backgroundColor: '#222' },
  toggleText: { color: '#fff', fontWeight: '600' },
  row: { height: 72, justifyContent: 'center', paddingHorizontal: 16, backgroundColor: '#eee' },
  action: { width: 80, backgroundColor: 'red' },
  separator: { height: 1, backgroundColor: '#ccc' },
});
