import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  Image,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  TextInput,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import {
  Check,
  Sparkles,
  ImagePlus,
  RefreshCw,
  Eye,
  Layers,
  SlidersHorizontal,
  Wand2,
  X,
  ArrowRight,
  Palette,
  Camera,
} from 'lucide-react-native';
import { AIProcessingScreen } from '../../components/ui/WeavingThreadLoader';
import { Button } from '../../components/ui/Button';
import { AIBadge } from '../../components/ui/AIBadge';
import { BeforeAfterSlider } from '../../components/ui/BeforeAfterSlider';
import { processImages, imageStudioApi, removeAuthToken, StudioStyle } from '../../services/api';
import { useAppStore } from '../../store/useAppStore';

const PROCESSING_STEPS = [
  'Removing background with Poof.bg AI precision',
  'Inspecting craft object with Gemini AI (material, form & weave)',
  'Generating product-related background tailored to your craft',
  'Sharpening handmade textures & enhancing authentic fibers',
  'Harmonizing realistic contact shadows & ambient lighting',
];

const QUICK_PROMPTS = [
  'Sunlit sandstone courtyard with soft arches',
  'Warm linen pedestal with golden morning light',
  'Handcrafted teak table with green foliage blur',
  'Festive ivory backdrop with subtle brass warmth',
];

const DEFAULT_STYLES: StudioStyle[] = [
  {
    id: 'smart_contextual',
    name: 'Smart AI Craft Studio',
    description: 'Auto-detects your craft and renders an authentic matching backdrop.',
    previewColor: '#C26D43',
  },
  {
    id: 'botanical_lifestyle',
    name: 'Botanical Lifestyle',
    description: 'Warm tabletop, soft cream wall, morning light & potted greenery.',
    previewColor: '#527C44',
  },
  {
    id: 'artisan_workshop',
    name: 'Artisan Workshop',
    description: 'Teakwood workbench with natural grain & soft daylight.',
    previewColor: '#A67B4B',
  },
  {
    id: 'heritage_courtyard',
    name: 'Heritage Courtyard',
    description: 'Carved sandstone archway with warm golden ambient glow.',
    previewColor: '#BD8253',
  },
  {
    id: 'luxury_showcase',
    name: 'Luxury Marble',
    description: 'Polished Carrara marble with soft editorial spotlight.',
    previewColor: '#E5E3DF',
  },
  {
    id: 'clean_marketplace',
    name: 'Marketplace Studio',
    description: 'Crisp white cyclorama ready for Amazon & Flipkart.',
    previewColor: '#F5F6F8',
  },
  {
    id: 'white_studio',
    name: 'White Studio',
    description: 'Clean white cyclorama with soft diffused lighting.',
    previewColor: '#F5F6F8',
  },
  {
    id: 'wooden_surface',
    name: 'Wooden Surface',
    description: 'Warm teak wood tabletop with natural grain.',
    previewColor: '#A67B4B',
  },
];

const ASPECT_RATIO_OPTIONS: Array<{
  key: 'square' | 'portrait' | 'landscape';
  label: string;
  sub: string;
  height: number;
}> = [
  { key: 'square', label: '1:1', sub: 'Square', height: 320 },
  { key: 'portrait', label: '4:5', sub: 'Portrait', height: 380 },
  { key: 'landscape', label: '16:9', sub: 'Banner', height: 210 },
];

/** Ensures any image value (string, object with uri, object with url) becomes a pure primitive string */
export function resolveImageUri(input: any): string {
  if (!input) return '';
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (trimmed.startsWith('{') && trimmed.includes('"uri"')) {
      try {
        const parsed = JSON.parse(trimmed);
        return resolveImageUri(parsed);
      } catch {}
    }
    return trimmed;
  }
  if (typeof input === 'object') {
    if (typeof input.uri === 'string') return input.uri;
    if (typeof input.url === 'string') return input.url;
    if (typeof input.square === 'string') return input.square;
    if (typeof input.path === 'string') return input.path;
    if (typeof input.originalKey === 'string') return input.originalKey;
    if (input.uri && typeof input.uri === 'object') return resolveImageUri(input.uri);
  }
  return '';
}

function cleanStyleName(raw?: string): string {
  if (!raw) return 'Studio';
  return raw
    .replace(/^[\p{Extended_Pictographic}\s]+/u, '')
    .split('(')[0]
    .trim();
}

export default function ImageProcessingScreen() {
  const { uris, batchId: paramBatchId } = useLocalSearchParams<{ uris?: string; batchId?: string }>();
  const { simulateAIError, updateDraftProduct, draftProduct, isOnline } = useAppStore();

  const [images, setImages] = useState<string[]>([]);
  const [originalImages, setOriginalImages] = useState<string[]>([]);
  const [processedImages, setProcessedImages] = useState<string[]>([]);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [viewMode, setViewMode] = useState<'compare' | 'enhanced' | 'original'>('compare');
  const [aspectRatio, setAspectRatio] = useState<'square' | 'portrait' | 'landscape'>('square');
  const [availableOutputs, setAvailableOutputs] = useState<{
    square?: string;
    portrait?: string;
    landscape?: string;
  }>({});
  const [availableOutputsMap, setAvailableOutputsMap] = useState<
    Record<number, { square?: string; portrait?: string; landscape?: string }>
  >({});

  const [stylesList, setStylesList] = useState<StudioStyle[]>(DEFAULT_STYLES);
  const [selectedStyle, setSelectedStyle] = useState<string>('smart_contextual');
  const [customPrompt, setCustomPrompt] = useState<string>('');
  const [showQuickRestyle, setShowQuickRestyle] = useState<boolean>(false);

  const [processing, setProcessing] = useState(false);
  const [done, setDone] = useState(false);
  const [batchId, setBatchId] = useState<string | null>(paramBatchId || null);
  const [batchStatus, setBatchStatus] = useState<string>('IDLE');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [enhancements, setEnhancements] = useState<string[]>([
    'Background removed with AI precision',
    'Craft-specific contextual backdrop rendered',
    'Handmade micro-textures & details sharpened',
    'Natural color vibrancy & contrast enhanced',
    'Directional studio lighting & contact shadow applied',
  ]);

  const pollTimerRef = useRef<any>(null);

  // Fetch enhanced images from /api/image-batches/:batchId
  const fetchBatchEnhanced = async (targetBatchId: string): Promise<boolean> => {
    if (!targetBatchId || targetBatchId.startsWith('batch_')) return false;
    try {
      setIsRefreshing(true);
      const details = await imageStudioApi.getBatchStatus(targetBatchId);
      if (details) {
        setBatchStatus(details.status || 'PROCESSING');
        if (details.images && details.images.length > 0) {
          const map: Record<number, { square?: string; portrait?: string; landscape?: string }> = {};
          details.images.forEach((img: any, idx: number) => {
            if (img?.outputs) {
              map[idx] = {
                square: resolveImageUri(img.outputs.square),
                portrait: resolveImageUri(img.outputs.portrait),
                landscape: resolveImageUri(img.outputs.landscape),
              };
            }
          });
          setAvailableOutputsMap(map);

          const firstImg = details.images[0];
          if (firstImg?.outputs) {
            setAvailableOutputs({
              square: resolveImageUri(firstImg.outputs.square),
              portrait: resolveImageUri(firstImg.outputs.portrait),
              landscape: resolveImageUri(firstImg.outputs.landscape),
            });
          }

          const urls = details.images
            .map((img: any) => resolveImageUri(img.outputs?.square || img.outputs?.portrait || img.outputs?.landscape))
            .filter((u: string) => Boolean(u) && u.length > 0);

          if (urls.length > 0) {
            setProcessedImages(urls);
            setImages(urls);
            updateDraftProduct({ images: urls });
            setDone(true);

            const totalTarget = details.totalImages || details.images.length;
            const isAllComplete =
              urls.length >= totalTarget ||
              details.status === 'COMPLETED' ||
              details.status === 'PARTIAL_FAILURE';
            if (isAllComplete) return true;
          }
        }
      }
    } catch (err: any) {
      console.warn('[ImageProcessing] getBatchStatus error:', err.message);
      if (err.message?.includes('404') || err.message?.includes('not found')) {
        if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      }
    } finally {
      setIsRefreshing(false);
    }
    return false;
  };

  // Load passed URIs from camera or store
  useEffect(() => {
    let parsedUris: string[] = [];
    if (uris) {
      try {
        const parsed = JSON.parse(uris);
        if (Array.isArray(parsed) && parsed.length > 0) {
          parsedUris = parsed.map(resolveImageUri).filter((u) => Boolean(u) && typeof u === 'string');
        } else if (parsed) {
          const single = resolveImageUri(parsed);
          if (single) parsedUris = [single];
        }
      } catch {
        if (typeof uris === 'string') {
          const clean = resolveImageUri(uris);
          if (clean) parsedUris = [clean];
        }
      }
    }

    if (draftProduct?.images && draftProduct.images.length > parsedUris.length) {
      const storeUris = draftProduct.images.map(resolveImageUri).filter(Boolean);
      if (storeUris.length > 0) parsedUris = storeUris;
    }

    if (parsedUris.length > 0) {
      setImages(parsedUris);
      setOriginalImages((prev) => (prev.length > 0 ? prev : parsedUris));
    }
  }, [uris, draftProduct?.images]);

  useEffect(() => {
    if (paramBatchId) {
      setBatchId(paramBatchId);
      fetchBatchEnhanced(paramBatchId);
    }
  }, [paramBatchId]);

  // Fetch backend studio styles
  useEffect(() => {
    let mounted = true;
    imageStudioApi
      .getStyles()
      .then((fetched) => {
        if (mounted && fetched && fetched.length > 0) {
          setStylesList(fetched);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  // Poll batch status until all enhanced images are ready
  useEffect(() => {
    if (!batchId || !done || batchId.startsWith('batch_')) return;

    const expectedCount = Math.max(originalImages.length, 1);
    const hasAllRemoteUrls =
      processedImages.length >= expectedCount &&
      processedImages.every((u) => typeof u === 'string' && u.startsWith('http')) &&
      (batchStatus === 'COMPLETED' || batchStatus === 'PARTIAL_FAILURE');

    if (hasAllRemoteUrls) return;

    let attempts = 0;
    const maxAttempts = 60;
    pollTimerRef.current = setInterval(async () => {
      attempts++;
      const success = await fetchBatchEnhanced(batchId);
      if (success || attempts >= maxAttempts) {
        clearInterval(pollTimerRef.current);
      }
    }, 1800);

    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [batchId, done, processedImages.length, originalImages.length, batchStatus]);

  const pickFromGallery = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: 5,
        quality: 0.65,
        base64: true,
      });
      if (!result.canceled && result.assets) {
        const selected = result.assets
          .map((a) => (a.base64 ? `data:image/jpeg;base64,${a.base64}` : resolveImageUri(a?.uri || a)))
          .filter((u) => Boolean(u) && typeof u === 'string');
        if (selected.length > 0) {
          setImages(selected);
          setOriginalImages(selected);
          setProcessedImages([]);
          setAvailableOutputs({});
          setAvailableOutputsMap({});
          setActivePhotoIdx(0);
          setDone(false);
        }
      }
    } catch (err: any) {
      console.warn('[ImageProcessing] Gallery picker error:', err?.message || err);
    }
  };

  const removePhotoAt = (idx: number) => {
    const next = images.filter((_, i) => i !== idx);
    setImages(next);
    setOriginalImages(next);
    if (activePhotoIdx >= next.length) {
      setActivePhotoIdx(Math.max(0, next.length - 1));
    }
  };

  const startProcessing = async (
    imageUris: string[],
    styleId: string = selectedStyle,
    promptOverride?: string
  ) => {
    const cleanInputs = imageUris.map(resolveImageUri).filter(Boolean);
    if (cleanInputs.length === 0) return;

    if (!isOnline) {
      updateDraftProduct({ images: cleanInputs });
      router.push('/(artisan-flow)/voice-description');
      return;
    }

    const activePrompt = (promptOverride !== undefined ? promptOverride : customPrompt).trim();

    setProcessing(true);
    setError(null);
    setShowQuickRestyle(false);
    setCurrentStep(0);

    let step = 0;
    const stepInterval = setInterval(() => {
      step++;
      setCurrentStep(step);
      if (step >= PROCESSING_STEPS.length - 1) clearInterval(stepInterval);
    }, 800);

    try {
      const result = await processImages(cleanInputs, {
        style: styleId,
        ...(activePrompt ? { customPrompt: activePrompt } : {}),
        simulateError: simulateAIError,
      });

      clearInterval(stepInterval);
      setCurrentStep(PROCESSING_STEPS.length - 1);

      if (result.id) setBatchId(result.id);
      if (result.enhancements && result.enhancements.length > 0) {
        setEnhancements(result.enhancements);
      }

      const cleanProcessed = (result.processedImages || []).map(resolveImageUri).filter(Boolean);
      if (cleanProcessed.length > 0 && cleanProcessed.some((u) => u.startsWith('http'))) {
        setProcessedImages(cleanProcessed);
        setImages(cleanProcessed);
        updateDraftProduct({ images: cleanProcessed });
      } else if (result.id) {
        await fetchBatchEnhanced(result.id);
      }

      setViewMode('compare');
      setDone(true);
    } catch (e: any) {
      clearInterval(stepInterval);
      updateDraftProduct({ images: cleanInputs });
      setError(e.message || 'Image enhancement failed. Please verify network connection.');
    } finally {
      setProcessing(false);
    }
  };

  const selectedStyleObj = stylesList.find((s) => s.id === selectedStyle) || DEFAULT_STYLES[0];

  // 1. Empty State
  if (images.length === 0 && !batchId) {
    return (
      <SafeAreaView style={s.screen}>
        <View style={s.emptyContainer}>
          <View style={s.emptyIconRing}>
            <View style={s.emptyIconInner}>
              <ImagePlus size={36} color="#B5502F" />
            </View>
          </View>
          <View style={s.emptyPill}>
            <Sparkles size={12} color="#B5502F" />
            <Text style={s.emptyPillText}>AI Product Studio</Text>
          </View>
          <Text style={s.emptyTitle}>Select Product Photos</Text>
          <Text style={s.emptySubtitle}>
            Upload up to 5 photos of your craft. Our AI Studio removes cluttered backgrounds, matches authentic studio backdrops, and exports crisp marketplace sizes.
          </Text>
          <View style={{ width: '100%', gap: 10, marginTop: 6 }}>
            <Button label="Choose from Gallery" onPress={pickFromGallery} />
            <TouchableOpacity onPress={() => router.back()} style={{ alignItems: 'center', paddingVertical: 10 }}>
              <Text style={s.ghostLink}>Go Back</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  // 2. Processing State
  if (processing) {
    return (
      <AIProcessingScreen
        title="AI Studio Rendering Backdrop"
        subtitle={
          customPrompt.trim()
            ? `Applying your custom scene: "${customPrompt.trim().slice(0, 60)}"`
            : `Applying ${cleanStyleName(selectedStyleObj?.name)} lighting and generating 4K exports`
        }
        steps={PROCESSING_STEPS}
        currentStep={currentStep}
      />
    );
  }

  // 3. Error State
  if (error) {
    const isAuthError = /401|sign in|unauthorized|authentication|token/i.test(error);
    return (
      <SafeAreaView style={[s.screen, { justifyContent: 'center', alignItems: 'center', padding: 32, gap: 18 }]}>
        <View style={s.errorIcon}>
          <Text style={{ fontSize: 28 }}>{isAuthError ? '🔐' : '⚠️'}</Text>
        </View>
        <Text style={s.emptyTitle}>
          {isAuthError ? 'Sign In Required' : 'Enhancement Failed'}
        </Text>
        <Text style={s.emptySubtitle}>{error}</Text>
        <View style={{ width: '100%', gap: 10 }}>
          {isAuthError ? (
            <Button
              label="Sign In as Artisan →"
              onPress={async () => {
                await removeAuthToken();
                setError(null);
                router.push('/(auth)/artisan-login');
              }}
            />
          ) : (
            <Button
              label="Try Again"
              onPress={() => startProcessing(originalImages.length > 0 ? originalImages : images)}
            />
          )}
          <Button
            label="Continue Without AI"
            onPress={() => {
              updateDraftProduct({ images });
              router.push('/(artisan-flow)/voice-description');
            }}
            variant="ghost"
          />
        </View>
      </SafeAreaView>
    );
  }

  // 4. Done State — Interactive Studio Review + Quick Re-Style + Before/After Slider
  if (done) {
    const currentOriginalUri = resolveImageUri(
      originalImages[activePhotoIdx] || originalImages[0] || images[activePhotoIdx] || images[0]
    );
    const activePhotoOutputs = availableOutputsMap[activePhotoIdx] || availableOutputs;
    let currentEnhancedUri = resolveImageUri(processedImages[activePhotoIdx] || processedImages[0]);
    if (activePhotoOutputs && activePhotoOutputs[aspectRatio]) {
      currentEnhancedUri = resolveImageUri(activePhotoOutputs[aspectRatio]);
    }

    const hasRemoteEnhanced =
      Boolean(currentEnhancedUri) &&
      currentEnhancedUri !== currentOriginalUri &&
      (currentEnhancedUri.startsWith('http') || currentEnhancedUri.startsWith('data:'));
    const activeRatioMeta = ASPECT_RATIO_OPTIONS.find((r) => r.key === aspectRatio) || ASPECT_RATIO_OPTIONS[0];
    const activeList = (hasRemoteEnhanced ? processedImages : originalImages.length > 0 ? originalImages : images)
      .map(resolveImageUri)
      .filter(Boolean);

    return (
      <SafeAreaView style={s.screen}>
        <ScrollView contentContainerStyle={s.scrollContent} keyboardShouldPersistTaps="handled">
          {/* Header */}
          <View style={s.doneHeader}>
            <View style={{ flex: 1, gap: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Text style={s.pageTitle}>Studio Photos Ready</Text>
                <AIBadge
                  label={hasRemoteEnhanced ? 'AI Enhanced' : 'Rendering...'}
                  variant={hasRemoteEnhanced ? 'match' : 'suggested'}
                />
              </View>
              {batchId && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View style={[s.statusDot, { backgroundColor: hasRemoteEnhanced ? '#5B6E4E' : '#D9822B' }]} />
                  <Text style={s.metaText}>
                    Batch #{batchId.slice(0, 8)} • {cleanStyleName(selectedStyleObj?.name)} • {batchStatus}
                  </Text>
                  <TouchableOpacity
                    onPress={() => batchId && fetchBatchEnhanced(batchId)}
                    style={{ padding: 4 }}
                    disabled={isRefreshing}
                  >
                    <RefreshCw size={12} color={isRefreshing ? '#B5502F' : '#8A726B'} />
                  </TouchableOpacity>
                </View>
              )}
            </View>
          </View>

          {/* 3-Way Segmented Mode Toggle: Compare | Enhanced | Original */}
          <View style={s.segmentedBar}>
            {(
              [
                { key: 'compare', label: 'Compare', icon: SlidersHorizontal },
                { key: 'enhanced', label: 'Studio', icon: Sparkles },
                { key: 'original', label: 'Original', icon: Eye },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = viewMode === tab.key;
              return (
                <TouchableOpacity
                  key={tab.key}
                  onPress={() => setViewMode(tab.key)}
                  activeOpacity={0.8}
                  style={[s.segmentBtn, active && s.segmentBtnActive]}
                >
                  <Icon size={14} color={active ? '#B5502F' : '#8A726B'} />
                  <Text style={[s.segmentLabel, active && s.segmentLabelActive]}>{tab.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Main Interactive Canvas */}
          {viewMode === 'compare' && hasRemoteEnhanced ? (
            <BeforeAfterSlider
              originalUri={currentOriginalUri}
              enhancedUri={currentEnhancedUri}
              aspectRatio={aspectRatio}
              enhancedLabel={cleanStyleName(selectedStyleObj?.name)}
              originalLabel="Original"
              isRendering={!hasRemoteEnhanced}
            />
          ) : (
            <View
              style={[
                s.previewFrame,
                {
                  height: activeRatioMeta.height,
                  borderColor: viewMode === 'enhanced' ? '#B5502F' : '#E8DED8',
                },
              ]}
            >
              {(viewMode === 'enhanced' && hasRemoteEnhanced ? currentEnhancedUri : currentOriginalUri) ? (
                <>
                  <Image
                    source={{
                      uri: viewMode === 'enhanced' && hasRemoteEnhanced ? currentEnhancedUri : currentOriginalUri,
                    }}
                    style={{ width: '100%', height: '100%' }}
                    resizeMode="contain"
                  />
                  <View style={s.canvasTopRightBadge}>
                    <Text style={s.canvasBadgeText}>
                      {viewMode === 'enhanced'
                        ? `✨ ${cleanStyleName(selectedStyleObj?.name)}`
                        : 'Original Photo'}
                    </Text>
                  </View>
                  {viewMode === 'enhanced' && !hasRemoteEnhanced && (
                    <TouchableOpacity
                      onPress={() => batchId && fetchBatchEnhanced(batchId)}
                      style={s.renderingPill}
                    >
                      <ActivityIndicator size="small" color="#FDE2C8" />
                      <Text style={s.canvasBadgeText}>
                        {isRefreshing ? 'Checking...' : 'Rendering (Tap to refresh)'}
                      </Text>
                    </TouchableOpacity>
                  )}
                </>
              ) : (
                <ActivityIndicator color="#B5502F" />
              )}
            </View>
          )}

          {/* Aspect Ratio Selector */}
          <View style={s.ratioCard}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Layers size={14} color="#8A726B" />
              <Text style={s.ratioTitle}>Export Aspect Ratio</Text>
            </View>
            <View style={s.ratioPills}>
              {ASPECT_RATIO_OPTIONS.map((opt) => {
                const active = aspectRatio === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    onPress={() => setAspectRatio(opt.key)}
                    style={[s.ratioPill, active && s.ratioPillActive]}
                  >
                    <Text style={[s.ratioPillMain, active && s.ratioPillTextActive]}>{opt.label}</Text>
                    <Text style={[s.ratioPillSub, active && s.ratioPillTextActive]}>{opt.sub}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Thumbnails Row */}
          {activeList.length > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
              {activeList.map((item, idx) => {
                const thumbUri = resolveImageUri(item);
                if (!thumbUri) return null;
                const active = activePhotoIdx === idx;
                return (
                  <TouchableOpacity
                    key={idx}
                    onPress={() => setActivePhotoIdx(idx)}
                    style={[s.thumbWrap, active && s.thumbWrapActive]}
                  >
                    <Image source={{ uri: thumbUri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                    {active && <View style={s.thumbActiveDot} />}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}

          {/* Quick Re-Style & Custom Prompt Panel */}
          <View style={s.restyleCard}>
            <TouchableOpacity
              onPress={() => setShowQuickRestyle((v) => !v)}
              style={s.restyleHeader}
              activeOpacity={0.75}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                <View style={s.restyleIconBox}>
                  <Wand2 size={16} color="#B5502F" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.restyleTitle}>Edit Backdrop or AI Prompt</Text>
                  <Text style={s.restyleSubtitle} numberOfLines={1}>
                    {customPrompt.trim() || cleanStyleName(selectedStyleObj?.name)}
                  </Text>
                </View>
              </View>
              <Text style={s.restyleToggle}>{showQuickRestyle ? 'Hide' : 'Customize'}</Text>
            </TouchableOpacity>

            {showQuickRestyle && (
              <View style={s.restyleBody}>
                {/* Horizontal style chips */}
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {stylesList.map((style) => {
                    const active = selectedStyle === style.id;
                    const previewUrl = resolveImageUri(
                      (style as any).preview || imageStudioApi.getStylePreviewUrl(style.id)
                    );
                    return (
                      <TouchableOpacity
                        key={style.id}
                        onPress={() => setSelectedStyle(style.id)}
                        style={[s.miniStyleChip, active && s.miniStyleChipActive]}
                      >
                        <View style={[s.miniSwatch, { backgroundColor: style.previewColor || '#EEE' }]}>
                          {Boolean(previewUrl) && (
                            <Image source={{ uri: previewUrl }} style={{ width: '100%', height: '100%' }} />
                          )}
                        </View>
                        <Text
                          style={[s.miniStyleLabel, active && s.miniStyleLabelActive]}
                          numberOfLines={1}
                        >
                          {cleanStyleName(style.name)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                {/* Custom Prompt Input */}
                <View style={{ gap: 6 }}>
                  <Text style={s.inputLabel}>Custom AI Backdrop Prompt (Optional)</Text>
                  <TextInput
                    value={customPrompt}
                    onChangeText={setCustomPrompt}
                    placeholder="e.g. Sunlit Rajasthani sandstone terrace with marigold accents..."
                    placeholderTextColor="#9F8B82"
                    multiline
                    maxLength={350}
                    style={s.promptInput}
                  />
                </View>

                <Button
                  label="Re-generate Studio Shot"
                  onPress={() => startProcessing(originalImages.length > 0 ? originalImages : images, selectedStyle, customPrompt)}
                />
              </View>
            )}
          </View>

          {/* Applied Enhancements Summary */}
          <View style={s.enhancementsCard}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={s.cardHeading}>AI Enhancements Applied</Text>
              <View style={s.sagePill}>
                <Text style={s.sagePillText}>4K Ready</Text>
              </View>
            </View>
            {enhancements.map((e, idx) => (
              <View key={idx} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={s.checkCircle}>
                  <Check size={11} color="#FFFFFF" strokeWidth={2.8} />
                </View>
                <Text style={s.enhancementText}>{e}</Text>
              </View>
            ))}
          </View>

          {/* Bottom Actions */}
          <View style={{ gap: 10, marginTop: 4, marginBottom: 16 }}>
            <Button
              label="Continue to Describe Craft →"
              onPress={() => {
                if (processedImages.length > 0) {
                  updateDraftProduct({ images: processedImages });
                }
                router.push('/(artisan-flow)/voice-description');
              }}
            />
            <TouchableOpacity
              onPress={() => setDone(false)}
              style={s.secondaryActionBtn}
            >
              <Palette size={14} color="#B5502F" />
              <Text style={s.secondaryActionText}>Back to Full Studio Setup</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // 5. Pre-Processing Studio Setup Screen
  return (
    <SafeAreaView style={s.screen}>
      <ScrollView contentContainerStyle={s.scrollContent} keyboardShouldPersistTaps="handled">
        {/* Hero Header */}
        <View style={s.heroCard}>
          <View style={s.heroTopRow}>
            <View style={s.heroBadge}>
              <Sparkles size={12} color="#B5502F" />
              <Text style={s.heroBadgeText}>AI Product Studio</Text>
            </View>
            <View style={s.heroCountPill}>
              <Camera size={12} color="#56423C" />
              <Text style={s.heroCountText}>{images.length}/5 Photos</Text>
            </View>
          </View>
          <Text style={s.heroTitle}>Transform Craft Photos into Studio Shots</Text>
          <Text style={s.heroSubtitle}>
            Pick a curated backdrop synced with your studio backend, or write a custom AI scene description.
          </Text>
        </View>

        {/* Selected Photos Strip */}
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={s.sectionTitle}>Your Photos</Text>
            <TouchableOpacity onPress={pickFromGallery}>
              <Text style={s.addLink}>+ Add / Replace</Text>
            </TouchableOpacity>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
            {images.map((item, idx) => {
              const photoUri = resolveImageUri(item);
              if (!photoUri) return null;
              return (
                <View key={idx} style={s.photoTile}>
                  <Image source={{ uri: photoUri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                  <TouchableOpacity
                    onPress={() => removePhotoAt(idx)}
                    style={s.removePhotoBtn}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <X size={12} color="#FFFFFF" strokeWidth={2.5} />
                  </TouchableOpacity>
                  <View style={s.photoIndexPill}>
                    <Text style={s.photoIndexText}>{idx + 1}</Text>
                  </View>
                </View>
              );
            })}
            {images.length < 5 && (
              <TouchableOpacity onPress={pickFromGallery} style={s.addTile}>
                <ImagePlus size={22} color="#B5502F" />
                <Text style={s.addTileText}>Add</Text>
              </TouchableOpacity>
            )}
          </ScrollView>
        </View>

        {/* 2-Column Studio Backdrop Grid */}
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={s.sectionTitle}>Choose Studio Backdrop</Text>
            <Text style={s.sectionMeta}>{stylesList.length} styles</Text>
          </View>

          <View style={s.styleGrid}>
            {stylesList.map((style) => {
              const isSelected = selectedStyle === style.id;
              const previewUrl = resolveImageUri(
                (style as any).preview || imageStudioApi.getStylePreviewUrl(style.id)
              );

              return (
                <TouchableOpacity
                  key={style.id}
                  onPress={() => setSelectedStyle(style.id)}
                  activeOpacity={0.8}
                  style={[s.styleCard, isSelected && s.styleCardSelected]}
                >
                  <View style={[s.stylePreviewWrap, { backgroundColor: style.previewColor || '#F5F6F8' }]}>
                    {Boolean(previewUrl) && (
                      <Image source={{ uri: previewUrl }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                    )}
                    {style.id === 'smart_contextual' && (
                      <View style={s.recommendedTag}>
                        <Text style={s.recommendedTagText}>Best</Text>
                      </View>
                    )}
                    <View style={[s.cardCheck, isSelected && s.cardCheckActive]}>
                      {isSelected && <Check size={12} color="#FFFFFF" strokeWidth={3} />}
                    </View>
                  </View>
                  <View style={{ padding: 10, gap: 3 }}>
                    <Text style={[s.styleCardTitle, isSelected && { color: '#B5502F' }]} numberOfLines={1}>
                      {cleanStyleName(style.name)}
                    </Text>
                    <Text style={s.styleCardDesc} numberOfLines={2}>
                      {style.description || 'Professional studio backdrop.'}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Custom AI Scene Prompt Card */}
        <View style={s.promptCard}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={s.restyleIconBox}>
              <Wand2 size={16} color="#B5502F" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.cardHeading}>Custom AI Backdrop Prompt</Text>
              <Text style={s.metaText}>Optional — override or guide the scene</Text>
            </View>
            {customPrompt.length > 0 && (
              <TouchableOpacity onPress={() => setCustomPrompt('')}>
                <Text style={s.clearPromptText}>Clear</Text>
              </TouchableOpacity>
            )}
          </View>

          <TextInput
            value={customPrompt}
            onChangeText={setCustomPrompt}
            placeholder="Describe your dream backdrop (e.g. carved wooden shelf with soft morning sunlight)..."
            placeholderTextColor="#9F8B82"
            multiline
            maxLength={350}
            style={s.promptInput}
          />

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {QUICK_PROMPTS.map((qp) => (
              <TouchableOpacity
                key={qp}
                onPress={() => setCustomPrompt(qp)}
                style={[s.promptChip, customPrompt === qp && s.promptChipActive]}
              >
                <Text style={[s.promptChipText, customPrompt === qp && s.promptChipTextActive]}>
                  + {qp}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {/* Offline Mode Banner */}
        {!isOnline && (
          <View style={s.offlineBanner}>
            <Text style={{ fontSize: 18 }}>📡</Text>
            <View style={{ flex: 1 }}>
              <Text style={s.offlineTitle}>Offline Mode Active</Text>
              <Text style={s.offlineBody}>
                Photos are saved to your draft. Studio enhancements will sync when you reconnect.
              </Text>
            </View>
          </View>
        )}

        {/* Primary CTA */}
        <View style={{ gap: 10, marginTop: 4, marginBottom: 18 }}>
          <TouchableOpacity
            onPress={() => startProcessing(images, selectedStyle, customPrompt)}
            activeOpacity={0.85}
            style={s.ctaButton}
          >
            <Sparkles size={18} color="#FFFFFF" />
            <Text style={s.ctaText}>
              {!isOnline
                ? 'Save Photos & Continue Offline'
                : customPrompt.trim()
                ? 'Generate Custom AI Studio'
                : `Enhance with ${cleanStyleName(selectedStyleObj?.name)}`}
            </Text>
            <ArrowRight size={18} color="#FFFFFF" />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => {
              updateDraftProduct({ images });
              router.push('/(artisan-flow)/voice-description');
            }}
            style={{ alignItems: 'center', paddingVertical: 8 }}
          >
            <Text style={s.ghostLink}>Skip Enhancement & Continue →</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#FFF8F6',
  },
  scrollContent: {
    padding: 18,
    gap: 18,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 14,
  },
  emptyIconRing: {
    width: 92,
    height: 92,
    borderRadius: 46,
    backgroundColor: 'rgba(181,80,47,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyIconInner: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: 'rgba(181,80,47,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FCEEE8',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 20,
  },
  emptyPillText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    color: '#B5502F',
  },
  emptyTitle: {
    fontFamily: 'Fraunces_600SemiBold',
    fontSize: 24,
    color: '#2B2420',
    textAlign: 'center',
  },
  emptySubtitle: {
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    color: '#56423C',
    textAlign: 'center',
    lineHeight: 21,
  },
  errorIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(156,74,60,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostLink: {
    fontFamily: 'Inter_500Medium',
    fontSize: 14,
    color: '#8A726B',
  },
  heroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    gap: 8,
    borderWidth: 1,
    borderColor: '#EBDCD4',
    shadowColor: '#2B2420',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FCEEE8',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
  },
  heroBadgeText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11,
    color: '#B5502F',
  },
  heroCountPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F5EFEA',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
  },
  heroCountText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11,
    color: '#56423C',
  },
  heroTitle: {
    fontFamily: 'Fraunces_600SemiBold',
    fontSize: 22,
    color: '#2B2420',
    lineHeight: 28,
  },
  heroSubtitle: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    color: '#66534C',
    lineHeight: 19,
  },
  sectionTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 15,
    color: '#2B2420',
  },
  sectionMeta: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
    color: '#8A726B',
  },
  addLink: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13,
    color: '#B5502F',
  },
  photoTile: {
    width: 86,
    height: 86,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: '#E8DED8',
    backgroundColor: '#F6EEDF',
    position: 'relative',
  },
  removePhotoBtn: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(30,25,22,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoIndexPill: {
    position: 'absolute',
    bottom: 5,
    left: 5,
    backgroundColor: 'rgba(30,25,22,0.68)',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 8,
  },
  photoIndexText: {
    color: '#FFFFFF',
    fontFamily: 'Inter_600SemiBold',
    fontSize: 10,
  },
  addTile: {
    width: 86,
    height: 86,
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#C9B2A7',
    backgroundColor: '#FFF3EE',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  addTileText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    color: '#B5502F',
  },
  styleGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 12,
  },
  styleCard: {
    width: '48%',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#EBDCD4',
    shadowColor: '#2B2420',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  styleCardSelected: {
    borderColor: '#B5502F',
    backgroundColor: '#FFF6F2',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 3,
  },
  stylePreviewWrap: {
    width: '100%',
    height: 92,
    position: 'relative',
  },
  recommendedTag: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: '#B5502F',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  recommendedTagText: {
    color: '#FFFFFF',
    fontFamily: 'Inter_600SemiBold',
    fontSize: 10,
  },
  cardCheck: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    backgroundColor: 'rgba(30,25,22,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardCheckActive: {
    backgroundColor: '#B5502F',
    borderColor: '#FFFFFF',
  },
  styleCardTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13,
    color: '#2B2420',
  },
  styleCardDesc: {
    fontFamily: 'Inter_400Regular',
    fontSize: 11,
    color: '#6E5A52',
    lineHeight: 15,
  },
  promptCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: '#EBDCD4',
  },
  promptInput: {
    backgroundColor: '#FFF9F6',
    borderWidth: 1,
    borderColor: '#E4D4CC',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    color: '#2B2420',
    minHeight: 68,
    textAlignVertical: 'top',
  },
  promptChip: {
    backgroundColor: '#F6EEEA',
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#E8D9D1',
  },
  promptChipActive: {
    backgroundColor: '#B5502F',
    borderColor: '#B5502F',
  },
  promptChipText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 11,
    color: '#56423C',
  },
  promptChipTextActive: {
    color: '#FFFFFF',
  },
  clearPromptText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    color: '#B5502F',
  },
  ctaButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#B5502F',
    borderRadius: 14,
    paddingVertical: 15,
    paddingHorizontal: 20,
    shadowColor: '#B5502F',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.28,
    shadowRadius: 10,
    elevation: 4,
  },
  ctaText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 15,
    color: '#FFFFFF',
  },
  offlineBanner: {
    backgroundColor: '#FFF8EB',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E6C687',
    padding: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  offlineTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13,
    color: '#825608',
  },
  offlineBody: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
    color: '#825608',
    lineHeight: 16,
  },
  doneHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pageTitle: {
    fontFamily: 'Fraunces_600SemiBold',
    fontSize: 22,
    color: '#2B2420',
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  metaText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
    color: '#8A726B',
  },
  segmentedBar: {
    flexDirection: 'row',
    backgroundColor: '#F0E6DF',
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  segmentBtnActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#2B2420',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  segmentLabel: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
    color: '#8A726B',
  },
  segmentLabelActive: {
    fontFamily: 'Inter_600SemiBold',
    color: '#B5502F',
  },
  previewFrame: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 2,
    backgroundColor: '#1E1916',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  canvasTopRightBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: 'rgba(30,25,22,0.72)',
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  renderingPill: {
    position: 'absolute',
    top: 12,
    left: 12,
    backgroundColor: 'rgba(30,25,22,0.85)',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  canvasBadgeText: {
    color: '#FFFFFF',
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11,
  },
  ratioCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#EBDCD4',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  ratioTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    color: '#56423C',
  },
  ratioPills: {
    flexDirection: 'row',
    gap: 6,
  },
  ratioPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#F5EFEA',
    alignItems: 'center',
    minWidth: 52,
  },
  ratioPillActive: {
    backgroundColor: '#B5502F',
  },
  ratioPillMain: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    color: '#2B2420',
  },
  ratioPillSub: {
    fontFamily: 'Inter_400Regular',
    fontSize: 9,
    color: '#8A726B',
  },
  ratioPillTextActive: {
    color: '#FFFFFF',
  },
  thumbWrap: {
    width: 68,
    height: 68,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: '#E8DED8',
    position: 'relative',
  },
  thumbWrapActive: {
    borderWidth: 2.5,
    borderColor: '#B5502F',
  },
  thumbActiveDot: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#B5502F',
    borderWidth: 1,
    borderColor: '#FFFFFF',
  },
  restyleCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#EBDCD4',
    overflow: 'hidden',
  },
  restyleHeader: {
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  restyleIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#FCEEE8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  restyleTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
    color: '#2B2420',
  },
  restyleSubtitle: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
    color: '#8A726B',
  },
  restyleToggle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13,
    color: '#B5502F',
  },
  restyleBody: {
    paddingHorizontal: 14,
    paddingBottom: 14,
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: '#F3E9E3',
    paddingTop: 12,
  },
  miniStyleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingRight: 11,
    paddingLeft: 4,
    paddingVertical: 4,
    borderRadius: 20,
    backgroundColor: '#F7EFEA',
    borderWidth: 1.5,
    borderColor: 'transparent',
    maxWidth: 160,
  },
  miniStyleChipActive: {
    backgroundColor: '#FCEEE8',
    borderColor: '#B5502F',
  },
  miniSwatch: {
    width: 24,
    height: 24,
    borderRadius: 12,
    overflow: 'hidden',
  },
  miniStyleLabel: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
    color: '#56423C',
  },
  miniStyleLabelActive: {
    fontFamily: 'Inter_600SemiBold',
    color: '#B5502F',
  },
  inputLabel: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    color: '#56423C',
  },
  enhancementsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: '#EBDCD4',
  },
  cardHeading: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
    color: '#2B2420',
  },
  sagePill: {
    backgroundColor: '#EBF4E8',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 12,
  },
  sagePillText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 10,
    color: '#3B6B30',
  },
  checkCircle: {
    width: 19,
    height: 19,
    borderRadius: 10,
    backgroundColor: '#5B6E4E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  enhancementText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    color: '#2B2420',
    flex: 1,
  },
  secondaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
  },
  secondaryActionText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
    color: '#B5502F',
  },
});
