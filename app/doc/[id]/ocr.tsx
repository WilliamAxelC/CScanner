import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  Check,
  Copy,
  Eye,
  FileText,
  Globe,
  Layers,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PageAnnotationsOverlay } from '../../../src/components/PageAnnotationsOverlay';
import { PageOcrReplacementOverlay } from '../../../src/components/PageOcrReplacementOverlay';
import { ResolvedImage } from '../../../src/components/ResolvedImage';
import { copyTextToClipboard } from '../../../src/services/feedback/reportBuilder';
import {
  OCR_LANGUAGES,
  combineOcrBlocksToText,
  getOcrLanguageOption,
} from '../../../src/services/ocr/languages';
import { useAppStore } from '../../../src/store/useAppStore';
import { useTheme } from '../../../src/theme/ThemeProvider';
import type {
  OcrBlock,
  OcrDisplayMode,
  OcrLanguage,
} from '../../../src/types/models';
import { getPagesForDoc } from '../../../src/utils/security';

export default function OcrScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors, reduceMotion } = useTheme();

  const documents = useAppStore((s) => s.documents);
  const pagesByDoc = useAppStore((s) => s.pagesByDoc);
  const signatures = useAppStore((s) => s.signatures);
  const settings = useAppStore((s) => s.settings);
  const runOcrForDocument = useAppStore((s) => s.runOcrForDocument);
  const updatePageOcr = useAppStore((s) => s.updatePageOcr);
  const updateSettings = useAppStore((s) => s.updateSettings);

  const doc = documents.find((d) => d.id === id);
  const pages = doc ? getPagesForDoc(pagesByDoc, doc.id) : [];

  const [selectedPageIdx, setSelectedPageIdx] = useState(0);
  const currentPage =
    pages[Math.min(selectedPageIdx, Math.max(0, pages.length - 1))];

  const [displayMode, setDisplayMode] = useState<OcrDisplayMode>(
    currentPage?.ocrDisplayMode ?? 'text',
  );
  const [ocrLanguage, setOcrLanguage] = useState<OcrLanguage>(
    currentPage?.ocrLanguage ?? settings.defaultOcrLanguage ?? 'auto',
  );
  const [showLangModal, setShowLangModal] = useState(false);

  const [draft, setDraft] = useState('');
  const [draftBlocks, setDraftBlocks] = useState<OcrBlock[]>([]);
  const [selectedBlockIdx, setSelectedBlockIdx] = useState<number | null>(null);
  const [showOutlines, setShowOutlines] = useState(true);
  const [stageBox, setStageBox] = useState({ width: 320, height: 380 });

  const [running, setRunning] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    setDraft(currentPage?.ocrText ?? '');
    setDraftBlocks(currentPage?.ocrBlocks ?? []);
    setSelectedBlockIdx(null);
  }, [currentPage?.id, currentPage?.ocrText, currentPage?.ocrBlocks]);

  useEffect(() => {
    setDisplayMode(currentPage?.ocrDisplayMode ?? 'text');
    setOcrLanguage(
      currentPage?.ocrLanguage ?? settings.defaultOcrLanguage ?? 'auto',
    );
    // Sync mode and language only when switching pages so user selection isn't overwritten.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage?.id]);

  const handleStageLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 10 && height > 10) setStageBox({ width, height });
  };

  const renderedRect = useMemo(() => {
    if (!currentPage) return { width: 0, height: 0 };
    const ar = Math.max(1, currentPage.width) / Math.max(1, currentPage.height);
    const boxAr = stageBox.width / Math.max(1, stageBox.height);
    if (ar > boxAr) {
      const w = stageBox.width;
      return { width: w, height: w / ar };
    }
    const h = stageBox.height;
    return { width: h * ar, height: h };
  }, [currentPage, stageBox]);

  const handleRunOcr = async () => {
    if (!id) return;
    setRunning(true);
    setOcrError(null);
    try {
      const res = await runOcrForDocument(id, undefined, ocrLanguage);
      if (res.failed > 0 && res.lastError) {
        setOcrError(res.lastError);
      }
    } finally {
      setRunning(false);
    }
  };

  const handleCopyAll = async () => {
    const text =
      displayMode === 'overlay'
        ? combineOcrBlocksToText(draftBlocks) || doc?.ocrFullText || draft
        : doc?.ocrFullText || draft;
    if (!text) return;
    await copyTextToClipboard(text);
    setCopiedMsg(true);
    setTimeout(() => setCopiedMsg(false), 2000);
  };

  const handleSaveTextMode = async () => {
    if (!id || !currentPage) return;
    await updatePageOcr(id, currentPage.id, {
      ocrText: draft,
      ocrDisplayMode: 'text',
      ocrLanguage,
    });
    setSavedMsg('Saved to Search Index!');
    setTimeout(() => setSavedMsg(null), 2000);
  };

  const handleSaveOverlayMode = async () => {
    if (!id || !currentPage) return;
    const combined = combineOcrBlocksToText(draftBlocks);
    setDraft(combined);
    await updatePageOcr(id, currentPage.id, {
      ocrBlocks: draftBlocks,
      ocrText: combined,
      ocrDisplayMode: 'overlay',
      ocrLanguage,
    });
    setSavedMsg('Applied to Image & Search Index!');
    setTimeout(() => setSavedMsg(null), 2200);
  };

  const selectedBlock =
    selectedBlockIdx !== null ? draftBlocks[selectedBlockIdx] : undefined;
  const activeLangOption = getOcrLanguageOption(ocrLanguage);

  const updateSelectedBlockText = (text: string) => {
    if (selectedBlockIdx === null) return;
    setDraftBlocks((prev) =>
      prev.map((b, i) => (i === selectedBlockIdx ? { ...b, text } : b)),
    );
  };

  const resetSelectedBlock = () => {
    if (selectedBlockIdx === null || !selectedBlock) return;
    const orig = selectedBlock.originalText ?? selectedBlock.text;
    updateSelectedBlockText(orig);
  };

  const removeSelectedBlock = () => {
    if (selectedBlockIdx === null) return;
    setDraftBlocks((prev) => prev.filter((_, i) => i !== selectedBlockIdx));
    setSelectedBlockIdx(null);
  };

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: colors.background }]}
    >
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={styles.iconBtn}
        >
          <ArrowLeft size={20} color={colors.text} />
        </Pressable>
        <Text
          accessibilityRole="header"
          style={[styles.headerTitle, { color: colors.text }]}
        >
          On-Device OCR
        </Text>
        <Pressable
          onPress={handleCopyAll}
          accessibilityRole="button"
          accessibilityLabel="Copy OCR text"
          style={[styles.pillBtn, { backgroundColor: colors.surfaceMuted }]}
        >
          <Copy size={14} color={colors.text} />
          <Text style={{ color: colors.text, fontSize: 12, fontWeight: '600' }}>
            {copiedMsg ? 'Copied!' : 'Copy'}
          </Text>
        </Pressable>
      </View>

      <View style={styles.body}>
        {/* Mode Switcher: Text Editor vs Direct Image Replacement */}
        <View
          style={[
            styles.modeBar,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Pressable
            onPress={() => setDisplayMode('text')}
            accessibilityRole="tab"
            accessibilityState={{ selected: displayMode === 'text' }}
            style={[
              styles.modeBtn,
              displayMode === 'text' && { backgroundColor: colors.primary },
            ]}
          >
            <FileText
              size={14}
              color={displayMode === 'text' ? '#FFFFFF' : colors.textSecondary}
            />
            <Text
              style={{
                color: displayMode === 'text' ? '#FFFFFF' : colors.text,
                fontSize: 12,
                fontWeight: '700',
              }}
            >
              Text Editor
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setDisplayMode('overlay')}
            accessibilityRole="tab"
            accessibilityState={{ selected: displayMode === 'overlay' }}
            style={[
              styles.modeBtn,
              displayMode === 'overlay' && { backgroundColor: colors.primary },
            ]}
          >
            <Layers
              size={14}
              color={
                displayMode === 'overlay' ? '#FFFFFF' : colors.textSecondary
              }
            />
            <Text
              style={{
                color: displayMode === 'overlay' ? '#FFFFFF' : colors.text,
                fontSize: 12,
                fontWeight: '700',
              }}
            >
              Replace on Image
            </Text>
          </Pressable>
        </View>

        {/* Page tabs + Language Picker + Run OCR */}
        <View style={styles.topControls}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.pageChips}
          >
            {pages.map((p, idx) => (
              <Pressable
                key={p.id}
                onPress={() => setSelectedPageIdx(idx)}
                style={[
                  styles.pageChip,
                  {
                    backgroundColor:
                      idx === selectedPageIdx
                        ? colors.primary
                        : colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color:
                      idx === selectedPageIdx ? '#FFFFFF' : colors.textSecondary,
                    fontWeight: '700',
                    fontSize: 12,
                  }}
                >
                  Page {idx + 1}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          <Pressable
            onPress={() => setShowLangModal(true)}
            accessibilityRole="button"
            accessibilityLabel="Select OCR language"
            style={[
              styles.langBtn,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Globe size={14} color={colors.primary} />
            <Text
              style={{ color: colors.text, fontSize: 12, fontWeight: '700' }}
              numberOfLines={1}
            >
              {activeLangOption.shortLabel}
            </Text>
          </Pressable>

          <Pressable
            onPress={handleRunOcr}
            disabled={running}
            style={[styles.runBtn, { backgroundColor: colors.primary }]}
          >
            {running ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <RefreshCw size={14} color="#FFFFFF" />
                <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>
                  Run OCR
                </Text>
              </>
            )}
          </Pressable>
        </View>

        {ocrError ? (
          <View
            accessibilityRole="alert"
            style={[styles.errorBanner, { backgroundColor: colors.dangerSoft }]}
          >
            <Text style={{ color: colors.danger, fontSize: 12, fontWeight: '600' }}>
              {ocrError}
            </Text>
          </View>
        ) : null}

        {displayMode === 'text' ? (
          <>
            <Text style={[styles.hint, { color: colors.textMuted }]}>
              Recognized text ({activeLangOption.label}) is indexed for instant offline search and embedded invisibly when exporting Searchable PDFs. You can edit any typos below:
            </Text>

            <TextInput
              value={draft}
              onChangeText={setDraft}
              multiline
              textAlignVertical="top"
              placeholder={
                running
                  ? 'Recognizing text on-device...'
                  : 'Tap "Run OCR" to extract text from this page, or type notes manually.'
              }
              placeholderTextColor={colors.textMuted}
              style={[
                styles.editor,
                {
                  color: colors.text,
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            />

            <Pressable
              onPress={handleSaveTextMode}
              style={[styles.saveCta, { backgroundColor: colors.primary }]}
            >
              <Check size={17} color="#FFFFFF" />
              <Text style={styles.saveCtaText}>
                {savedMsg === 'Saved to Search Index!'
                  ? savedMsg
                  : 'Save Edited OCR Text'}
              </Text>
            </Pressable>
          </>
        ) : (
          <>
            <View style={styles.overlayHeaderRow}>
              <Text style={[styles.hint, { color: colors.textMuted, flex: 1 }]}>
                Tap any detected text on the image to replace it directly in-place.
              </Text>
              <Pressable
                onPress={() => setShowOutlines((v) => !v)}
                style={[
                  styles.outlineToggle,
                  {
                    backgroundColor: showOutlines
                      ? colors.primarySoft
                      : colors.surface,
                    borderColor: showOutlines ? colors.primary : colors.border,
                  },
                ]}
              >
                <Eye
                  size={13}
                  color={showOutlines ? colors.primary : colors.textSecondary}
                />
                <Text
                  style={{
                    color: showOutlines ? colors.primary : colors.textSecondary,
                    fontSize: 11,
                    fontWeight: '700',
                  }}
                >
                  {showOutlines ? 'Edit Boxes' : 'Preview'}
                </Text>
              </Pressable>
            </View>

            <View style={styles.stageWrap} onLayout={handleStageLayout}>
              {currentPage ? (
                <View
                  style={{
                    width: renderedRect.width,
                    height: renderedRect.height,
                    backgroundColor: '#FFFFFF',
                    borderRadius: 6,
                    overflow: 'hidden',
                    elevation: 3,
                    shadowColor: '#000',
                    shadowOpacity: 0.14,
                    shadowRadius: 8,
                  }}
                >
                  <ResolvedImage
                    uri={currentPage.processedUri}
                    style={{ width: '100%', height: '100%' }}
                    resizeMode="contain"
                  />
                  <PageOcrReplacementOverlay
                    blocks={draftBlocks}
                    annotations={currentPage.annotations}
                    width={renderedRect.width}
                    height={renderedRect.height}
                    interactive
                    showOutlines={showOutlines}
                    selectedIndex={selectedBlockIdx}
                    onSelectBlock={setSelectedBlockIdx}
                  />
                  <PageAnnotationsOverlay
                    annotations={currentPage.annotations}
                    signatures={signatures}
                    width={renderedRect.width}
                    height={renderedRect.height}
                  />
                  {draftBlocks.length === 0 ? (
                    <View
                      pointerEvents="none"
                      style={styles.emptyOverlayPrompt}
                    >
                      <View
                        style={[
                          styles.emptyOverlayPill,
                          { backgroundColor: 'rgba(15, 23, 42, 0.78)' },
                        ]}
                      >
                        <Text style={styles.emptyOverlayText}>
                          {running
                            ? 'Recognizing text on-device...'
                            : 'Tap "Run OCR" to detect and replace text directly on this image.'}
                        </Text>
                      </View>
                    </View>
                  ) : null}
                </View>
              ) : null}
            </View>

            {selectedBlock ? (
              <View
                style={[
                  styles.blockEditorCard,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <View style={styles.blockEditorTop}>
                  <Text
                    style={{
                      color: colors.textSecondary,
                      fontSize: 12,
                      fontWeight: '700',
                    }}
                  >
                    Edit Detected Text Block
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Pressable
                      onPress={resetSelectedBlock}
                      style={[
                        styles.miniActionBtn,
                        { backgroundColor: colors.surfaceMuted },
                      ]}
                    >
                      <RotateCcw size={12} color={colors.text} />
                      <Text style={{ color: colors.text, fontSize: 11, fontWeight: '600' }}>
                        Reset
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={removeSelectedBlock}
                      style={[
                        styles.miniActionBtn,
                        { backgroundColor: colors.dangerSoft },
                      ]}
                    >
                      <Trash2 size={12} color={colors.danger} />
                      <Text style={{ color: colors.danger, fontSize: 11, fontWeight: '600' }}>
                        Remove
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setSelectedBlockIdx(null)}
                      style={[
                        styles.miniActionBtn,
                        { backgroundColor: colors.primarySoft },
                      ]}
                    >
                      <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '700' }}>
                        Done
                      </Text>
                    </Pressable>
                  </View>
                </View>

                <TextInput
                  value={selectedBlock.text}
                  onChangeText={updateSelectedBlockText}
                  placeholder="Enter replacement text"
                  placeholderTextColor={colors.textMuted}
                  autoFocus
                  style={[
                    styles.blockInput,
                    {
                      color: colors.text,
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                    },
                  ]}
                />
              </View>
            ) : null}

            <Pressable
              onPress={handleSaveOverlayMode}
              style={[styles.saveCta, { backgroundColor: colors.primary }]}
            >
              <Check size={17} color="#FFFFFF" />
              <Text style={styles.saveCtaText}>
                {savedMsg === 'Applied to Image & Search Index!'
                  ? savedMsg
                  : 'Apply Replacement to Image'}
              </Text>
            </Pressable>
          </>
        )}
      </View>

      {/* Language Picker Modal */}
      <Modal
        visible={showLangModal}
        transparent
        animationType={reduceMotion ? 'none' : 'fade'}
        onRequestClose={() => setShowLangModal(false)}
      >
        <Pressable
          onPress={() => setShowLangModal(false)}
          style={[styles.modalBackdrop, { backgroundColor: colors.overlay }]}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={[
              styles.modalCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              OCR Recognition Language
            </Text>
            <ScrollView style={{ maxHeight: 380 }}>
              {OCR_LANGUAGES.map((lang) => {
                const selected = lang.id === ocrLanguage;
                return (
                  <Pressable
                    key={lang.id}
                    onPress={async () => {
                      setOcrLanguage(lang.id);
                      setShowLangModal(false);
                      await updateSettings({ defaultOcrLanguage: lang.id });
                    }}
                    style={[
                      styles.langRow,
                      {
                        borderBottomColor: colors.border,
                        backgroundColor: selected
                          ? colors.primarySoft
                          : 'transparent',
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: selected ? colors.primary : colors.text,
                        fontWeight: selected ? '700' : '500',
                        fontSize: 14,
                      }}
                    >
                      {lang.label}
                    </Text>
                    {selected ? <Check size={16} color={colors.primary} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  iconBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 6,
  },
  headerTitle: { fontSize: 17, fontWeight: '700' },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
  },
  body: {
    flex: 1,
    padding: 16,
    gap: 10,
    maxWidth: 760,
    width: '100%',
    alignSelf: 'center',
  },
  modeBar: {
    flexDirection: 'row',
    borderRadius: 12,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  modeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 9,
  },
  topControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pageChips: { gap: 8 },
  pageChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
  },
  langBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    maxWidth: 120,
  },
  runBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  errorBanner: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  hint: { fontSize: 12, lineHeight: 17 },
  editor: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    fontSize: 14,
    lineHeight: 22,
  },
  overlayHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  outlineToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  stageWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
  },
  emptyOverlayPrompt: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  emptyOverlayPill: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  emptyOverlayText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  blockEditorCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  blockEditorTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  miniActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
  },
  blockInput: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
  },
  saveCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
  },
  saveCtaText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  modalTitle: { fontSize: 16, fontWeight: '700' },
  langRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
  },
});
