import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { computeOverlayFontSize } from '../services/ocr/languages';
import { filterRedactedOcrBlocks } from '../services/pdf/pdfExporter';
import type { Annotation, OcrBlock } from '../types/models';

interface PageOcrReplacementOverlayProps {
  blocks: OcrBlock[];
  annotations?: Annotation[];
  width: number;
  height: number;
  interactive?: boolean;
  showOutlines?: boolean;
  selectedIndex?: number | null;
  onSelectBlock?: (index: number) => void;
}

export function PageOcrReplacementOverlay({
  blocks,
  annotations,
  width,
  height,
  interactive = false,
  showOutlines = false,
  selectedIndex = null,
  onSelectBlock,
}: PageOcrReplacementOverlayProps) {
  if (!blocks.length || width <= 0 || height <= 0) return null;

  const redactedFiltered = new Set(filterRedactedOcrBlocks(blocks, annotations));

  return (
    <View
      style={[StyleSheet.absoluteFill, { width, height, overflow: 'hidden' }]}
      pointerEvents={interactive ? 'box-none' : 'none'}
    >
      {blocks.map((block, idx) => {
        if (!redactedFiltered.has(block)) return null;
        const text = block.text.replace(/\r?\n/g, ' ').trim();
        if (!text) return null;

        const left = block.x * width;
        const top = block.y * height;
        const boxW = Math.max(8, block.width * width);
        const boxH = Math.max(8, block.height * height);
        const padX = Math.max(1.5, boxW * 0.02);
        const padY = Math.max(1.5, boxH * 0.08);
        const fontSize = computeOverlayFontSize(text, boxW, boxH);
        const isSelected = interactive && selectedIndex === idx;

        const content = (
          <Text
            numberOfLines={1}
            style={{
              color: '#111827',
              fontSize,
              lineHeight: Math.max(fontSize * 1.15, boxH),
              fontWeight: '600',
            }}
          >
            {text}
          </Text>
        );

        const boxStyle = {
          position: 'absolute' as const,
          left: Math.max(0, left - padX),
          top: Math.max(0, top - padY),
          minWidth: boxW + padX * 2,
          maxWidth: Math.max(boxW + padX * 2, width - Math.max(0, left - padX)),
          minHeight: boxH + padY * 2,
          paddingHorizontal: padX,
          backgroundColor: '#FFFFFF',
          justifyContent: 'center' as const,
          borderRadius: 2,
          borderWidth: isSelected ? 1.5 : showOutlines ? 1 : 0,
          borderStyle: isSelected ? ('solid' as const) : ('dashed' as const),
          borderColor: isSelected ? '#0D9488' : '#94A3B8',
        };

        if (interactive && onSelectBlock) {
          return (
            <Pressable
              key={`${idx}-${block.x.toFixed(4)}-${block.y.toFixed(4)}`}
              onPress={() => onSelectBlock(idx)}
              accessibilityRole="button"
              accessibilityLabel={`Edit OCR block: ${text}`}
              style={boxStyle}
            >
              {content}
            </Pressable>
          );
        }

        return (
          <View
            key={`${idx}-${block.x.toFixed(4)}-${block.y.toFixed(4)}`}
            style={boxStyle}
          >
            {content}
          </View>
        );
      })}
    </View>
  );
}
