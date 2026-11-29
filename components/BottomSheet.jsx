// =============================================================================
// components/BottomSheet.jsx — the white panel that slides up from the bottom
// over a dimmed screen. Used by the new-event, edit-profile, review and event
// details sheets.
//   visible   — show or hide it
//   title     — heading text
//   onClose   — called by the X, the Android back button, a downward swipe on
//               the grab handle/header, or a tap on the dim area
//   children  — whatever goes inside (the form fields)
//
// SWIPE-TO-DISMISS
// The drag gesture lives on the HANDLE + HEADER at the top of the sheet, not
// on the scrolling content. That is deliberate: a Pan gesture wrapped around a
// ScrollView fights the scroll (and often loses on the New Architecture), which
// is why swiping the body did nothing before. With the gesture on the header:
//   • dragging the handle/title down slides the sheet away,
//   • the body still scrolls normally,
//   • and X / dim-area tap / Android back always close it too.
// =============================================================================
import { useCallback, useEffect, useRef } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';

const CLOSE_DISTANCE = 80; // px dragged down before letting go closes the sheet
const CLOSE_VELOCITY = 800; // or a fast flick downward

export default function BottomSheet({ visible, title, onClose, children }) {
  const translateY = useSharedValue(0); // how far the sheet is dragged down

  // Keep the latest onClose reachable from the gesture worklet (which is
  // created once and cannot read React state directly).
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const closeSheet = useCallback(() => {
    onCloseRef.current?.();
  }, []);

  // Reset the sheet every time it opens.
  useEffect(() => {
    if (visible) translateY.value = 0;
  }, [visible, translateY]);

  const panGesture = Gesture.Pan()
    // Only activate on a DOWNWARD drag; upward drags should do nothing here.
    .activeOffsetY([-100000, 10])
    // Give up if the finger is mostly moving sideways.
    .failOffsetX([-24, 24])
    .onUpdate((event) => {
      if (event.translationY > 0) {
        translateY.value = event.translationY;
      }
    })
    .onEnd((event) => {
      if (translateY.value > CLOSE_DISTANCE || event.velocityY > CLOSE_VELOCITY) {
        translateY.value = withTiming(700, { duration: 180 }, (finished) => {
          if (finished) runOnJS(closeSheet)();
        });
      } else {
        translateY.value = withSpring(0, { damping: 20, stiffness: 220 });
      }
    })
    .onFinalize((_event, success) => {
      // Gesture cancelled (not ended normally) -> settle back in place.
      if (!success && translateY.value !== 0) {
        translateY.value = withSpring(0, { damping: 20, stiffness: 220 });
      }
    });

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      {/* Android needs its own gesture root inside a Modal */}
      <GestureHandlerRootView style={styles.root}>
        <KeyboardAvoidingView
          style={styles.overlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          {/* Tapping the dim area outside the sheet also closes it */}
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onClose}
            accessibilityLabel="Close"
          />

          <Animated.View style={[styles.sheet, sheetStyle]}>
            {/* Drag area: the visible handle plus the title row */}
            <GestureDetector gesture={panGesture}>
              <View style={styles.dragArea}>
                <View style={styles.handle} />

                <View style={styles.header}>
                  <Text style={styles.title}>{title}</Text>
                  <TouchableOpacity onPress={onClose} hitSlop={10}>
                    <Ionicons name="close" size={24} color="#555" />
                  </TouchableOpacity>
                </View>
              </View>
            </GestureDetector>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {children}
            </ScrollView>
          </Animated.View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  // Dim backdrop; justifyContent: 'flex-end' pins the sheet to the bottom
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingBottom: 28,
    maxHeight: '90%',
  },
  // Handle + header move together when dragged
  dragArea: {
    paddingBottom: 4,
  },
  // The little pill that tells the user this sheet can be dragged down
  handle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#ddd',
    marginTop: 10,
    marginBottom: 10,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#222',
  },
});
