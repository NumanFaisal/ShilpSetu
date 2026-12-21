import React, { useMemo, useRef, useState } from 'react';
import {
  View,
  Image,
  Text,
  PanResponder,
  LayoutChangeEvent,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { ChevronsLeftRight, Sparkles } from 'lucide-react-native';

export interface BeforeAfterSliderProps {
  originalUri: string;
  enhancedUri: string;
  aspectRatio?: 'square' | 'portrait' | 'landscape';
  enhancedLabel?: string;
  originalLabel?: string;
  isRendering?: boolean;
  onRefresh?: () => void;
  /** Initial divider position (0..1) */
  initialPosition?: number;
}

const RATIO_MULTIPLIER: Record<'square' | 'portrait' | 'landscape', number> = {
  square: 1,
  portrait: 1.25, // 4:5 height / width
  landscape: 0.5625, // 16:9 height / width
};

export function BeforeAfterSlider({
  originalUri,
  enhancedUri,
  aspectRatio = 'square',
  enhancedLabel = 'AI Studio',
  originalLabel = 'Original',
  isRendering = false,
  initialPosition = 0.5,
}: BeforeAfterSliderProps) {
  const [containerWidth, setContainerWidth] = useState(320);
  const [position, setPosition] = useState(initialPosition);
  const [hasDragged, setHasDragged] = useState(false);

  const widthRef = useRef(320);
  const startPosRef = useRef(initialPosition);

  const height = Math.round(
    Math.min(Math.max(containerWidth * RATIO_MULTIPLIER[aspectRatio], 190), 420)
  );

  const clamp = (val: number) => Math.max(0.04, Math.min(0.96, val));

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, gs) => Math.abs(gs.dx) > 2,
        onPanResponderGrant: (evt) => {
          setHasDragged(true);
          const locX = evt.nativeEvent.locationX;
          if (widthRef.current > 0 && typeof locX === 'number') {
            const jumped = clamp(locX / widthRef.current);
            startPosRef.current = jumped;
            setPosition(jumped);
          }
        },
        onPanResponderMove: (_, gs) => {
          if (widthRef.current <= 0) return;
          const next = clamp(startPosRef.current + gs.dx / widthRef.current);
          setPosition(next);
        },
        onPanResponderRelease: (_, gs) => {
          if (widthRef.current <= 0) return;
          const finalPos = clamp(startPosRef.current + gs.dx / widthRef.current);
          startPosRef.current = finalPos;
          setPosition(finalPos);
        },
        onPanResponderTerminationRequest: () => false,
      }),
    []
  );

  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) {
      widthRef.current = w;
      setContainerWidth(w);
    }
  };

  const dividerX = containerWidth * position;

  return (
    <View
      onLayout={onLayout}
      {...panResponder.panHandlers}
      style={[
        styles.container,
        { height },
      ]}
    >
      {/* Full Enhanced (After) Image — Base layer */}
      {enhancedUri ? (
        <Image
          source={{ uri: enhancedUri }}
          style={[styles.fullImage, { width: containerWidth, height }]}
          resizeMode="contain"
        />
      ) : (
        <View style={styles.placeholder}>
          <ActivityIndicator color="#B5502F" />
        </View>
      )}

      {/* Clipped Original (Before) Image — Left overlay */}
      {originalUri ? (
        <View
          style={[
            styles.beforeClip,
            { width: dividerX, height },
          ]}
          pointerEvents="none"
        >
          <Image
            source={{ uri: originalUri }}
            style={[styles.fullImage, { width: containerWidth, height }]}
            resizeMode="contain"
          />
        </View>
      ) : null}

      {/* Vertical Divider Line */}
      <View
        pointerEvents="none"
        style={[styles.dividerLine, { left: dividerX - 1.25 }]}
      />

      {/* Draggable Circular Handle */}
      <View
        pointerEvents="none"
        style={[
          styles.handle,
          {
            left: dividerX - 20,
            top: height / 2 - 20,
          },
        ]}
      >
        <ChevronsLeftRight size={18} color="#FFFFFF" strokeWidth={2.4} />
      </View>

      {/* Top-left Original Badge */}
      <View pointerEvents="none" style={[styles.badge, styles.badgeLeft]}>
        <Text style={styles.badgeText}>{originalLabel}</Text>
      </View>

      {/* Top-right AI Studio Badge */}
      <View pointerEvents="none" style={[styles.badge, styles.badgeRight]}>
        <Sparkles size={11} color="#FDE2C8" />
        <Text style={styles.badgeText} numberOfLines={1}>
          {isRendering ? 'Rendering...' : enhancedLabel}
        </Text>
      </View>

      {/* Bottom Drag Hint */}
      {!hasDragged && (
        <View pointerEvents="none" style={styles.hintPill}>
          <ChevronsLeftRight size={12} color="#FFFFFF" />
          <Text style={styles.hintText}>Drag to compare Before & After</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#1E1916',
    borderWidth: 2,
    borderColor: '#B5502F',
    position: 'relative',
    shadowColor: '#2B2420',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 14,
    elevation: 5,
  },
  fullImage: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  beforeClip: {
    position: 'absolute',
    top: 0,
    left: 0,
    overflow: 'hidden',
  },
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F6EEDF',
  },
  dividerLine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2.5,
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.45,
    shadowRadius: 4,
    elevation: 4,
  },
  handle: {
    position: 'absolute',
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#B5502F',
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
    elevation: 6,
  },
  badge: {
    position: 'absolute',
    top: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
    maxWidth: '46%',
  },
  badgeLeft: {
    left: 12,
    backgroundColor: 'rgba(30, 25, 22, 0.72)',
  },
  badgeRight: {
    right: 12,
    backgroundColor: 'rgba(181, 80, 47, 0.90)',
  },
  badgeText: {
    color: '#FFFFFF',
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11,
  },
  hintPill: {
    position: 'absolute',
    bottom: 12,
    alignSelf: 'center',
    left: '50%',
    transform: [{ translateX: -102 }],
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(30, 25, 22, 0.76)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  hintText: {
    color: '#FFFFFF',
    fontFamily: 'Inter_500Medium',
    fontSize: 11,
  },
});
