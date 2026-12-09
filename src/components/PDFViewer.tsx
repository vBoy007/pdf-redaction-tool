import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useDocumentStore } from '@/stores/useDocumentStore';
import { pdfEngine } from '@/lib/pdfEngine';
import { TextFormatPanel } from './TextFormatPanel';
import { RedactionSettingsPanel } from './RedactionSettingsPanel';
import { TemplateTextsPanel } from './TemplateTextsPanel';
import { ImageFormatPanel } from './ImageFormatPanel';
import {
  measureTextBox,
  worldToLocal,
  localToWorld,
  getRotatedAABB,
  snapAngle,
} from '@/lib/annotationGeometry';
import type { DragState } from '@/types';

export const PDFViewer: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const {
    file,
    currentPage,
    zoom,
    currentTool,
    setCurrentTool,
    redactions,
    textAnnotations,
    imageAnnotations,
    addRedaction,
    addTextAnnotation,
    addImageAnnotation,
    updateTextAnnotation,
    updateImageAnnotation,
    updateRedaction,
    removeTextAnnotation,
  } = useDocumentStore();

  const [dragState, setDragState] = useState<DragState>({
    isDragging: false,
    startPoint: null,
    currentBox: null,
    selectedItemId: null,
    selectedItemType: null,
  });

  const [draggingAnnotation, setDraggingAnnotation] = useState<{
    id: string;
    type: 'text' | 'image' | 'redaction';
    startX: number;
    startY: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  const [resizingImage, setResizingImage] = useState<{
    id: string;
    handle: 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';
    startX: number;
    startY: number;
    originalX: number;
    originalY: number;
    originalWidth: number;
    originalHeight: number;
    rotation: number;
  } | null>(null);

  const [rotatingAnnotation, setRotatingAnnotation] = useState<{
    id: string;
    type: 'text' | 'image';
    centerX: number;
    centerY: number;
  } | null>(null);

  const [selectedAnnotation, setSelectedAnnotation] = useState<{
    id: string;
    type: 'text' | 'image';
  } | null>(null);

  const [editingText, setEditingText] = useState<{
    id: string;
    value: string;
  } | null>(null);

  const [showTemplates, setShowTemplates] = useState(false);
  const [selectedRedactionId, setSelectedRedactionId] = useState<string | null>(null);
  const [imageLoadTick, setImageLoadTick] = useState(0);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const [hoveredItem, setHoveredItem] = useState<{
    type: 'redaction' | 'text' | 'image';
    id: string;
    text: string;
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);

  // Render PDF page to background canvas
  useEffect(() => {
    if (!file || !canvasRef.current) return;

    const renderPage = async () => {
      try {
        await pdfEngine.renderPage({
          pageNumber: currentPage,
          scale: zoom,
          canvas: canvasRef.current!,
        });
        
        // Sync overlay canvas size
        if (overlayCanvasRef.current && canvasRef.current) {
          overlayCanvasRef.current.width = canvasRef.current.width;
          overlayCanvasRef.current.height = canvasRef.current.height;
        }
      } catch (error) {
        console.error('Render error:', error);
      }
    };

    renderPage();
  }, [file, currentPage, zoom]);

  // Draw annotations and overlays on separate canvas
  useEffect(() => {
    if (!overlayCanvasRef.current) return;

    const canvas = overlayCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Clear previous drawings
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Get current page items
    const pageRedactions = redactions.filter((r: any) => r.pageNumber === currentPage);
    const pageTexts = textAnnotations.filter((t: any) => t.pageNumber === currentPage);
    const pageImages = imageAnnotations.filter((i: any) => i.pageNumber === currentPage);

    // Draw redactions
    pageRedactions.forEach((r: any) => {
      // Scale coordinates according to zoom
      const x = r.x * zoom;
      const y = r.y * zoom;
      const width = r.width * zoom;
      const height = r.height * zoom;
      
      // Parse color
      let fillColor = 'rgba(0, 0, 0, 0.8)'; // default black
      
      if (r.color === 'black') {
        fillColor = 'rgba(0, 0, 0, 0.8)';
      } else if (r.color === 'white') {
        fillColor = 'rgba(255, 255, 255, 0.8)';
      } else if (r.color.startsWith('#')) {
        // Hex color
        const hex = r.color;
        const rVal = parseInt(hex.slice(1, 3), 16);
        const gVal = parseInt(hex.slice(3, 5), 16);
        const bVal = parseInt(hex.slice(5, 7), 16);
        fillColor = `rgba(${rVal}, ${gVal}, ${bVal}, 0.8)`;
      }
      
      ctx.fillStyle = fillColor;
      ctx.fillRect(x, y, width, height);
      
      // Highlight if selected or hovered
      const isSelected = selectedRedactionId === r.id;
      const isHovered = hoveredItem?.type === 'redaction' && hoveredItem.id === r.id;
      ctx.strokeStyle = isSelected ? '#FF6B00' : isHovered ? '#FF6B00' : '#FF0000';
      ctx.lineWidth = isSelected ? 3 : isHovered ? 2.5 : 2;
      ctx.strokeRect(x, y, width, height);
    });

    // Helper to draw top-center rotation handle in local center-origin coordinates
    const drawRotationHandle = (topEdgeY: number, color: string) => {
      const stemTopY = topEdgeY - 22;
      const knobY = topEdgeY - 26;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(0, topEdgeY);
      ctx.lineTo(0, stemTopY);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, knobY, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, knobY, 2, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.restore();
    };

    // Draw text annotations
    pageTexts.forEach((t: any) => {
      const { lines, lineHeight, maxWidth, totalHeight } = measureTextBox(
        ctx,
        t.text,
        t.fontSize,
        t.bold,
        zoom
      );
      const fontSize = t.fontSize * zoom;
      const cx = t.x * zoom + maxWidth / 2;
      const cy = t.y * zoom + totalHeight / 2;
      const rotationRad = ((t.rotation || 0) * Math.PI) / 180;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rotationRad);

      ctx.font = `${t.bold ? 'bold' : 'normal'} ${fontSize}px Arial`;
      ctx.fillStyle = t.color || '#000000';

      lines.forEach((line: string, index: number) => {
        if (line.trim() === '') return;
        const xPos = -maxWidth / 2;
        const yPos = -totalHeight / 2 + fontSize + index * lineHeight;
        ctx.fillText(line, xPos, yPos);
      });

      const isBeingDragged = draggingAnnotation?.id === t.id && draggingAnnotation?.type === 'text';
      const isBeingRotated = rotatingAnnotation?.id === t.id && rotatingAnnotation?.type === 'text';
      const isSelected = selectedAnnotation?.id === t.id && selectedAnnotation?.type === 'text';
      const isHovered = hoveredItem?.type === 'text' && hoveredItem.id === t.id;

      const boxColor =
        isBeingDragged || isBeingRotated
          ? '#FF6B00'
          : isSelected
          ? '#0000FF'
          : isHovered
          ? '#2563EB'
          : '#0000FF';

      ctx.strokeStyle = boxColor;
      ctx.lineWidth = isBeingDragged || isBeingRotated ? 3 : isSelected ? 2 : isHovered ? 2 : 1;
      ctx.setLineDash([3, 3]);
      ctx.strokeRect(-maxWidth / 2 - 2, -totalHeight / 2 - 2, maxWidth + 4, totalHeight + 4);
      ctx.setLineDash([]);

      if (isSelected && !editingText) {
        drawRotationHandle(-totalHeight / 2 - 2, '#0000FF');
      }

      ctx.restore();
    });

    // Draw image annotations synchronously from cache
    for (const img of pageImages) {
      let cached = imageCacheRef.current.get(img.imageData);
      if (!cached) {
        cached = new Image();
        cached.onload = () => {
          setImageLoadTick((v) => v + 1);
        };
        cached.src = img.imageData;
        imageCacheRef.current.set(img.imageData, cached);
      }

      if (!cached.complete || cached.naturalWidth === 0) continue;

      const width = img.width * zoom;
      const height = img.height * zoom;
      const cx = img.x * zoom + width / 2;
      const cy = img.y * zoom + height / 2;
      const rotationRad = ((img.rotation || 0) * Math.PI) / 180;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rotationRad);

      ctx.drawImage(cached, -width / 2, -height / 2, width, height);

      const isBeingDragged = draggingAnnotation?.id === img.id && draggingAnnotation?.type === 'image';
      const isBeingRotated = rotatingAnnotation?.id === img.id && rotatingAnnotation?.type === 'image';
      const isSelected = selectedAnnotation?.id === img.id && selectedAnnotation?.type === 'image';
      const isBeingResized = resizingImage?.id === img.id;

      if (isBeingDragged || isSelected || isBeingResized || isBeingRotated) {
        ctx.strokeStyle = isBeingDragged || isBeingResized || isBeingRotated ? '#FF6B00' : '#00FF00';
        ctx.lineWidth = isBeingDragged || isBeingResized || isBeingRotated ? 3 : 2;
        ctx.setLineDash([3, 3]);
        ctx.strokeRect(-width / 2, -height / 2, width, height);
        ctx.setLineDash([]);

        if (isSelected || isBeingResized || isBeingRotated) {
          const handleSize = 8;
          const handles = [
            { x: -width / 2, y: -height / 2 },
            { x: width / 2, y: -height / 2 },
            { x: -width / 2, y: height / 2 },
            { x: width / 2, y: height / 2 },
            { x: 0, y: -height / 2 },
            { x: 0, y: height / 2 },
            { x: -width / 2, y: 0 },
            { x: width / 2, y: 0 },
          ];

          handles.forEach((handle) => {
            ctx.fillStyle = '#FFFFFF';
            ctx.strokeStyle = '#00FF00';
            ctx.lineWidth = 2;
            ctx.fillRect(
              handle.x - handleSize / 2,
              handle.y - handleSize / 2,
              handleSize,
              handleSize
            );
            ctx.strokeRect(
              handle.x - handleSize / 2,
              handle.y - handleSize / 2,
              handleSize,
              handleSize
            );
          });

          drawRotationHandle(-height / 2, '#16A34A');
        }
      } else {
        ctx.strokeStyle = '#00FF00';
        ctx.lineWidth = 2;
        ctx.setLineDash([3, 3]);
        ctx.strokeRect(-width / 2, -height / 2, width, height);
        ctx.setLineDash([]);
      }

      ctx.restore();
    }

    // Draw current drag box
    if (dragState.currentBox && dragState.isDragging) {
      ctx.strokeStyle = '#0000FF';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.strokeRect(
        dragState.currentBox.x,
        dragState.currentBox.y,
        dragState.currentBox.width,
        dragState.currentBox.height
      );
      ctx.setLineDash([]);
    }
  }, [redactions, textAnnotations, imageAnnotations, currentPage, dragState, draggingAnnotation, resizingImage, rotatingAnnotation, selectedAnnotation, selectedRedactionId, zoom, editingText, hoveredItem?.id, hoveredItem?.type, imageLoadTick]);

  // Mouse handlers
  const handleMouseDown = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (!overlayCanvasRef.current) return;

      const rect = overlayCanvasRef.current.getBoundingClientRect();
      const x = (e.clientX - rect.left) / zoom; // Unscale coordinates
      const y = (e.clientY - rect.top) / zoom;

      setHoveredItem(null);

      const ctx = overlayCanvasRef.current.getContext('2d');
      const pageImages = imageAnnotations.filter((i: any) => i.pageNumber === currentPage);
      const pageTexts = textAnnotations.filter((t: any) => t.pageNumber === currentPage);

      // 0. Check rotation handle on currently selected annotation FIRST
      if (selectedAnnotation) {
        const rotHitRadius = 10 / zoom;
        if (selectedAnnotation.type === 'image') {
          const img = pageImages.find((i: any) => i.id === selectedAnnotation.id);
          if (img) {
            const cx = img.x + img.width / 2;
            const cy = img.y + img.height / 2;
            const { lx, ly } = worldToLocal(x, y, cx, cy, img.rotation || 0);
            const knobY = -img.height / 2 - 26 / zoom;
            if (Math.hypot(lx, ly - knobY) <= rotHitRadius) {
              setRotatingAnnotation({ id: img.id, type: 'image', centerX: cx, centerY: cy });
              return;
            }
          }
        } else if (selectedAnnotation.type === 'text' && !editingText && ctx) {
          const text = pageTexts.find((t: any) => t.id === selectedAnnotation.id);
          if (text) {
            const { maxWidth, totalHeight } = measureTextBox(
              ctx,
              text.text,
              text.fontSize,
              text.bold,
              1
            );
            const cx = text.x + maxWidth / 2;
            const cy = text.y + totalHeight / 2;
            const { lx, ly } = worldToLocal(x, y, cx, cy, text.rotation || 0);
            const knobY = -totalHeight / 2 - 2 - 26 / zoom;
            if (Math.hypot(lx, ly - knobY) <= rotHitRadius) {
              setRotatingAnnotation({ id: text.id, type: 'text', centerX: cx, centerY: cy });
              return;
            }
          }
        }
      }

      // 1. Check for resize handles on images (in rotated local coordinates)
      for (let i = pageImages.length - 1; i >= 0; i--) {
        const img = pageImages[i];
        const cx = img.x + img.width / 2;
        const cy = img.y + img.height / 2;
        const { lx, ly } = worldToLocal(x, y, cx, cy, img.rotation || 0);
        const halfW = img.width / 2;
        const halfH = img.height / 2;
        const handleSize = 8 / zoom;

        const handles = [
          { name: 'nw' as const, x: -halfW, y: -halfH },
          { name: 'ne' as const, x: halfW, y: -halfH },
          { name: 'sw' as const, x: -halfW, y: halfH },
          { name: 'se' as const, x: halfW, y: halfH },
          { name: 'n' as const, x: 0, y: -halfH },
          { name: 's' as const, x: 0, y: halfH },
          { name: 'w' as const, x: -halfW, y: 0 },
          { name: 'e' as const, x: halfW, y: 0 },
        ];

        for (const handle of handles) {
          if (
            lx >= handle.x - handleSize &&
            lx <= handle.x + handleSize &&
            ly >= handle.y - handleSize &&
            ly <= handle.y + handleSize
          ) {
            setResizingImage({
              id: img.id,
              handle: handle.name,
              startX: x,
              startY: y,
              originalX: img.x,
              originalY: img.y,
              originalWidth: img.width,
              originalHeight: img.height,
              rotation: img.rotation || 0,
            });
            setSelectedAnnotation({ id: img.id, type: 'image' });
            return;
          }
        }
      }

      // 2. Check text annotations (check before redactions so text over redaction can be selected)
      for (let i = pageTexts.length - 1; i >= 0; i--) {
        const text = pageTexts[i];
        if (!ctx) continue;

        const { maxWidth, totalHeight } = measureTextBox(
          ctx,
          text.text,
          text.fontSize,
          text.bold,
          1
        );
        const cx = text.x + maxWidth / 2;
        const cy = text.y + totalHeight / 2;
        const { lx, ly } = worldToLocal(x, y, cx, cy, text.rotation || 0);

        const hitPadding = 5 / zoom;
        if (
          lx >= -maxWidth / 2 - hitPadding &&
          lx <= maxWidth / 2 + hitPadding &&
          ly >= -totalHeight / 2 - hitPadding &&
          ly <= totalHeight / 2 + hitPadding
        ) {
          setDraggingAnnotation({
            id: text.id,
            type: 'text',
            startX: x,
            startY: y,
            offsetX: x - text.x,
            offsetY: y - text.y,
          });
          setSelectedAnnotation({ id: text.id, type: 'text' });
          setSelectedRedactionId(null);
          setShowTemplates(false);
          return;
        }
      }

      // 3. Check image annotations (for dragging)
      for (let i = pageImages.length - 1; i >= 0; i--) {
        const img = pageImages[i];
        const cx = img.x + img.width / 2;
        const cy = img.y + img.height / 2;
        const { lx, ly } = worldToLocal(x, y, cx, cy, img.rotation || 0);
        const hitPadding = 5 / zoom;

        if (
          lx >= -img.width / 2 - hitPadding &&
          lx <= img.width / 2 + hitPadding &&
          ly >= -img.height / 2 - hitPadding &&
          ly <= img.height / 2 + hitPadding
        ) {
          setDraggingAnnotation({
            id: img.id,
            type: 'image',
            startX: x,
            startY: y,
            offsetX: x - img.x,
            offsetY: y - img.y,
          });
          setSelectedAnnotation({ id: img.id, type: 'image' });
          setSelectedRedactionId(null);
          setShowTemplates(false);
          return;
        }
      }

      // 4. Check for redaction boxes (за settings & dragging)
      const pageRedactions = redactions.filter((r: any) => r.pageNumber === currentPage);
      for (let i = pageRedactions.length - 1; i >= 0; i--) {
        const redaction = pageRedactions[i];
        const hitPadding = 5;
        if (
          x >= redaction.x - hitPadding &&
          x <= redaction.x + redaction.width + hitPadding &&
          y >= redaction.y - hitPadding &&
          y <= redaction.y + redaction.height + hitPadding
        ) {
          if (currentTool === 'select') {
            setDraggingAnnotation({
              id: redaction.id,
              type: 'redaction',
              startX: x,
              startY: y,
              offsetX: x - redaction.x,
              offsetY: y - redaction.y,
            });
          }
          setSelectedRedactionId(redaction.id);
          setSelectedAnnotation(null);
          setShowTemplates(false);
          setEditingText(null);
          return;
        }
      }

      // Click на празно място - затвори всички панели
      setSelectedAnnotation(null);
      setSelectedRedactionId(null);
      setShowTemplates(false);
      setEditingText(null);

      // Redaction tool (само ако нищо друго не е hit-нато)
      if (currentTool === 'redact') {
        setDragState({
          isDragging: true,
          startPoint: { x, y },
          currentBox: { x, y, width: 0, height: 0 },
          selectedItemId: null,
          selectedItemType: null,
        });
      }
    },
    [currentTool, currentPage, textAnnotations, imageAnnotations, redactions, zoom, selectedAnnotation, editingText]
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (!overlayCanvasRef.current) return;

      const rect = overlayCanvasRef.current.getBoundingClientRect();
      const currentX = (e.clientX - rect.left) / zoom;
      const currentY = (e.clientY - rect.top) / zoom;

      // Handle rotating text or image annotation
      if (rotatingAnnotation) {
        if (hoveredItem) setHoveredItem(null);
        const rawAngle =
          (Math.atan2(
            currentY - rotatingAnnotation.centerY,
            currentX - rotatingAnnotation.centerX
          ) *
            180) /
            Math.PI +
          90;
        const angle = snapAngle(rawAngle, 3);
        if (rotatingAnnotation.type === 'text') {
          updateTextAnnotation(rotatingAnnotation.id, { rotation: angle });
        } else {
          updateImageAnnotation(rotatingAnnotation.id, { rotation: angle });
        }
        return;
      }

      // Handle dragging redaction boxes
      if (draggingAnnotation && draggingAnnotation.type === 'redaction') {
        if (hoveredItem) setHoveredItem(null);
        const redaction = redactions.find((r: any) => r.id === draggingAnnotation.id);
        if (redaction) {
          updateRedaction(redaction.id, {
            x: currentX - draggingAnnotation.offsetX,
            y: currentY - draggingAnnotation.offsetY,
          });
        }
        return;
      }

      // Handle resizing images (supports any rotation angle)
      if (resizingImage) {
        if (hoveredItem) setHoveredItem(null);
        const deltaX = currentX - resizingImage.startX;
        const deltaY = currentY - resizingImage.startY;

        const rad = (resizingImage.rotation * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);

        // Project world delta into local rotated axes
        const localDeltaX = deltaX * cos + deltaY * sin;
        const localDeltaY = -deltaX * sin + deltaY * cos;

        const w0 = resizingImage.originalWidth;
        const h0 = resizingImage.originalHeight;
        const aspectRatio = w0 / h0;

        let left = -w0 / 2;
        let right = w0 / 2;
        let top = -h0 / 2;
        let bottom = h0 / 2;

        switch (resizingImage.handle) {
          case 'se': {
            const nw = Math.max(20, w0 + localDeltaX);
            right = left + nw;
            bottom = top + nw / aspectRatio;
            break;
          }
          case 'sw': {
            const nw = Math.max(20, w0 - localDeltaX);
            left = right - nw;
            bottom = top + nw / aspectRatio;
            break;
          }
          case 'ne': {
            const nw = Math.max(20, w0 + localDeltaX);
            right = left + nw;
            top = bottom - nw / aspectRatio;
            break;
          }
          case 'nw': {
            const nw = Math.max(20, w0 - localDeltaX);
            left = right - nw;
            top = bottom - nw / aspectRatio;
            break;
          }
          case 'e':
            right = Math.max(left + 20, right + localDeltaX);
            break;
          case 'w':
            left = Math.min(right - 20, left + localDeltaX);
            break;
          case 's':
            bottom = Math.max(top + 20, bottom + localDeltaY);
            break;
          case 'n':
            top = Math.min(bottom - 20, top + localDeltaY);
            break;
        }

        const newWidth = right - left;
        const newHeight = bottom - top;
        const origCx = resizingImage.originalX + w0 / 2;
        const origCy = resizingImage.originalY + h0 / 2;
        const { x: newCx, y: newCy } = localToWorld(
          (left + right) / 2,
          (top + bottom) / 2,
          origCx,
          origCy,
          resizingImage.rotation
        );

        updateImageAnnotation(resizingImage.id, {
          x: newCx - newWidth / 2,
          y: newCy - newHeight / 2,
          width: newWidth,
          height: newHeight,
        });
        return;
      }

      // Handle dragging annotations
      if (draggingAnnotation) {
        if (hoveredItem) setHoveredItem(null);
        const newX = currentX - draggingAnnotation.offsetX;
        const newY = currentY - draggingAnnotation.offsetY;

        if (draggingAnnotation.type === 'text') {
          updateTextAnnotation(draggingAnnotation.id, { x: newX, y: newY });
        } else if (draggingAnnotation.type === 'image') {
          updateImageAnnotation(draggingAnnotation.id, { x: newX, y: newY });
        }
        return;
      }

      // Handle redaction box drawing
      if (dragState.isDragging && dragState.startPoint) {
        if (hoveredItem) setHoveredItem(null);
        const x = Math.min(dragState.startPoint.x, currentX);
        const y = Math.min(dragState.startPoint.y, currentY);
        const width = Math.abs(currentX - dragState.startPoint.x);
        const height = Math.abs(currentY - dragState.startPoint.y);

        setDragState((prev: any) => ({
          ...prev,
          currentBox: { x, y, width, height },
        }));
        return;
      }

      // Hover check for comment / hint when idle
      const mouseCanvasX = e.clientX - rect.left;
      const mouseCanvasY = e.clientY - rect.top;

      let foundHover: {
        type: 'redaction' | 'text' | 'image';
        id: string;
        text: string;
        x: number;
        y: number;
        width: number;
        height: number;
      } | null = null;

      // 1. Check text annotations first (on top)
      const ctx = overlayCanvasRef.current.getContext('2d');
      const pageTexts = textAnnotations.filter((t: any) => t.pageNumber === currentPage);
      if (ctx) {
        for (let i = pageTexts.length - 1; i >= 0; i--) {
          const text = pageTexts[i];
          if (editingText && editingText.id === text.id) continue;
          if (selectedAnnotation?.type === 'text' && selectedAnnotation?.id === text.id) continue;

          const { maxWidth, totalHeight } = measureTextBox(
            ctx,
            text.text,
            text.fontSize,
            text.bold,
            zoom
          );
          const cx = text.x * zoom + maxWidth / 2;
          const cy = text.y * zoom + totalHeight / 2;
          const { lx, ly } = worldToLocal(
            mouseCanvasX,
            mouseCanvasY,
            cx,
            cy,
            text.rotation || 0
          );
          const hitPadding = 4;

          if (
            lx >= -maxWidth / 2 - hitPadding &&
            lx <= maxWidth / 2 + hitPadding &&
            ly >= -totalHeight / 2 - hitPadding &&
            ly <= totalHeight / 2 + hitPadding
          ) {
            const aabb = getRotatedAABB(cx, cy, maxWidth, totalHeight, text.rotation || 0);
            foundHover = {
              type: 'text',
              id: text.id,
              text: '💡 Click за формат / завъртане',
              x: aabb.x,
              y: aabb.y,
              width: aabb.width,
              height: aabb.height,
            };
            break;
          }
        }
      }

      // 2. Check image annotations if no text hovered
      if (!foundHover) {
        const pageImages = imageAnnotations.filter((i: any) => i.pageNumber === currentPage);
        for (let i = pageImages.length - 1; i >= 0; i--) {
          const img = pageImages[i];
          if (selectedAnnotation?.type === 'image' && selectedAnnotation?.id === img.id) continue;

          const rw = img.width * zoom;
          const rh = img.height * zoom;
          const cx = img.x * zoom + rw / 2;
          const cy = img.y * zoom + rh / 2;
          const { lx, ly } = worldToLocal(
            mouseCanvasX,
            mouseCanvasY,
            cx,
            cy,
            img.rotation || 0
          );
          const hitPadding = 4;

          if (
            lx >= -rw / 2 - hitPadding &&
            lx <= rw / 2 + hitPadding &&
            ly >= -rh / 2 - hitPadding &&
            ly <= rh / 2 + hitPadding
          ) {
            const aabb = getRotatedAABB(cx, cy, rw, rh, img.rotation || 0);
            foundHover = {
              type: 'image',
              id: img.id,
              text: '💡 Click за завъртане / размер',
              x: aabb.x,
              y: aabb.y,
              width: aabb.width,
              height: aabb.height,
            };
            break;
          }
        }
      }

      // 3. Check redaction boxes if no text/image hovered
      if (!foundHover) {
        const pageRedactions = redactions.filter((r: any) => r.pageNumber === currentPage);
        for (let i = pageRedactions.length - 1; i >= 0; i--) {
          const redaction = pageRedactions[i];
          if (selectedRedactionId === redaction.id) continue;

          const rx = redaction.x * zoom;
          const ry = redaction.y * zoom;
          const rw = redaction.width * zoom;
          const rh = redaction.height * zoom;
          const hitPadding = 4;

          if (
            mouseCanvasX >= rx - hitPadding &&
            mouseCanvasX <= rx + rw + hitPadding &&
            mouseCanvasY >= ry - hitPadding &&
            mouseCanvasY <= ry + rh + hitPadding
          ) {
            foundHover = {
              type: 'redaction',
              id: redaction.id,
              text: '💡 Click за цвят',
              x: rx,
              y: ry,
              width: rw,
              height: rh,
            };
            break;
          }
        }
      }

      setHoveredItem((prev) => {
        if (!prev && !foundHover) return null;
        if (prev && foundHover && prev.id === foundHover.id && prev.type === foundHover.type) {
          if (
            Math.abs(prev.x - foundHover.x) < 1 &&
            Math.abs(prev.y - foundHover.y) < 1 &&
            Math.abs(prev.width - foundHover.width) < 1 &&
            Math.abs(prev.height - foundHover.height) < 1
          ) {
            return prev;
          }
        }
        return foundHover;
      });
    },
    [
      rotatingAnnotation,
      draggingAnnotation,
      resizingImage,
      dragState.isDragging,
      dragState.startPoint,
      zoom,
      redactions,
      imageAnnotations,
      updateRedaction,
      updateTextAnnotation,
      updateImageAnnotation,
      textAnnotations,
      currentPage,
      editingText,
      selectedAnnotation,
      selectedRedactionId,
      hoveredItem,
    ]
  );

  const handleMouseUp = useCallback(() => {
    // Stop rotating
    if (rotatingAnnotation) {
      setRotatingAnnotation(null);
      return;
    }

    // Stop resizing
    if (resizingImage) {
      setResizingImage(null);
      return;
    }

    // Stop dragging annotation
    if (draggingAnnotation) {
      setDraggingAnnotation(null);
      return;
    }

    // Complete redaction box
    if (dragState.isDragging && dragState.currentBox) {
      if (dragState.currentBox.width > 10 && dragState.currentBox.height > 10) {
        addRedaction({
          id: `redact-${Date.now()}`,
          pageNumber: currentPage,
          x: dragState.currentBox.x,
          y: dragState.currentBox.y,
          width: dragState.currentBox.width,
          height: dragState.currentBox.height,
          color: 'black',
        });
      }

      setDragState({
        isDragging: false,
        startPoint: null,
        currentBox: null,
        selectedItemId: null,
        selectedItemType: null,
      });

      // Auto-switch to select tool след добавяне на redaction
      setCurrentTool('select');
    }
  }, [dragState, draggingAnnotation, resizingImage, rotatingAnnotation, currentPage, addRedaction, setCurrentTool]);

  const handleTextClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (currentTool !== 'text' || !overlayCanvasRef.current) return;

      const rect = overlayCanvasRef.current.getBoundingClientRect();
      const x = (e.clientX - rect.left) / zoom;
      const y = (e.clientY - rect.top) / zoom;

      const ctx = overlayCanvasRef.current.getContext('2d');
      const pageTexts = textAnnotations.filter((t: any) => t.pageNumber === currentPage);
      if (ctx) {
        for (const text of pageTexts) {
          const { maxWidth, totalHeight } = measureTextBox(
            ctx,
            text.text,
            text.fontSize,
            text.bold,
            1
          );
          const cx = text.x + maxWidth / 2;
          const cy = text.y + totalHeight / 2;
          const { lx, ly } = worldToLocal(x, y, cx, cy, text.rotation || 0);
          const hitPadding = 5 / zoom;

          if (
            lx >= -maxWidth / 2 - hitPadding &&
            lx <= maxWidth / 2 + hitPadding &&
            ly >= -totalHeight / 2 - hitPadding &&
            ly <= totalHeight / 2 + hitPadding
          ) {
            setSelectedAnnotation({ id: text.id, type: 'text' });
            setEditingText({ id: text.id, value: text.text });
            setShowTemplates(false);
            setSelectedRedactionId(null);
            return;
          }
        }
      }

      // Click извън existing text - покажи templates
      setShowTemplates(true);
      setSelectedRedactionId(null);
      setSelectedAnnotation(null);
      setEditingText(null);

      // Запази позицията за по-късно
      (window as any).__pendingTextPosition = { x, y, pageNumber: currentPage };
    },
    [currentTool, currentPage, textAnnotations, zoom]
  );

  const handleTemplateSelect = useCallback((templateText: string) => {
    const pos = (window as any).__pendingTextPosition;
    if (!pos) return;

    const newText: any = {
      id: `text-${Date.now()}`,
      pageNumber: pos.pageNumber,
      x: pos.x,
      y: pos.y,
      text: templateText,
      fontSize: 14,
      color: '#000000',
      bold: false,
      rotation: 0,
    };

    addTextAnnotation(newText);
    setSelectedAnnotation({ id: newText.id, type: 'text' });
    setEditingText({ id: newText.id, value: newText.text });
    setShowTemplates(false);
    
    // Auto-switch to select tool след добавяне на текст
    setTimeout(() => setCurrentTool('select'), 100);
    
    delete (window as any).__pendingTextPosition;
  }, [addTextAnnotation, setCurrentTool]);

  const handleImageClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (currentTool !== 'image') return;

      const rect = overlayCanvasRef.current!.getBoundingClientRect();
      const x = (e.clientX - rect.left) / zoom;
      const y = (e.clientY - rect.top) / zoom;

      // Check if clicking on existing image
      const pageImages = imageAnnotations.filter((i: any) => i.pageNumber === currentPage);
      for (const img of pageImages) {
        const cx = img.x + img.width / 2;
        const cy = img.y + img.height / 2;
        const { lx, ly } = worldToLocal(x, y, cx, cy, img.rotation || 0);
        const hitPadding = 5 / zoom;
        if (
          lx >= -img.width / 2 - hitPadding &&
          lx <= img.width / 2 + hitPadding &&
          ly >= -img.height / 2 - hitPadding &&
          ly <= img.height / 2 + hitPadding
        ) {
          setSelectedAnnotation({ id: img.id, type: 'image' });
          setSelectedRedactionId(null);
          setShowTemplates(false);
          setEditingText(null);
          return;
        }
      }

      // Click извън existing images - upload нова
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/png,image/jpeg,image/jpg';
      input.onchange = async (event) => {
        const file = (event.target as HTMLInputElement).files?.[0];
        if (!file || !overlayCanvasRef.current) return;

        const reader = new FileReader();
        reader.onload = (e) => {
          const imageData = e.target?.result as string;
          
          const newImage: any = {
            id: `image-${Date.now()}`,
            pageNumber: currentPage,
            x: Math.max(0, x - 75), // Center at click
            y: Math.max(0, y - 75),
            width: 150,
            height: 150,
            imageData,
            lockAspectRatio: true,
            rotation: 0,
          };

          addImageAnnotation(newImage);
          setSelectedAnnotation({ id: newImage.id, type: 'image' });
          
          // Auto-switch to select tool след добавяне на снимка
          setTimeout(() => setCurrentTool('select'), 100);
        };
        reader.readAsDataURL(file);
      };
      input.click();
    },
    [currentTool, currentPage, imageAnnotations, addImageAnnotation, setCurrentTool, zoom]
  );

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (currentTool === 'text') {
      handleTextClick(e);
    } else if (currentTool === 'image') {
      handleImageClick(e);
    }
  };

  if (!file) {
    return (
      <div className="flex items-center justify-center h-full text-gray-400">
        Няма зареден документ
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="flex items-center justify-center h-full bg-gray-100 overflow-auto p-4"
    >
      <div className="relative">
        {/* Background PDF canvas */}
        <canvas
          ref={canvasRef}
          className="shadow-lg bg-white"
        />
        {/* Overlay canvas for annotations */}
        <canvas
          ref={overlayCanvasRef}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={() => setHoveredItem(null)}
          onClick={handleClick}
          className="absolute top-0 left-0"
          style={{
            cursor: draggingAnnotation || rotatingAnnotation
              ? 'grabbing'
              : resizingImage
              ? 'nwse-resize'
              : dragState.isDragging
              ? 'crosshair'
              : hoveredItem
              ? 'pointer'
              : currentTool === 'redact'
              ? 'crosshair'
              : currentTool === 'text'
              ? 'text'
              : currentTool === 'image'
              ? 'copy'
              : 'grab',
          }}
        />

        {/* Hover comment / tooltip for redactions, text and images */}
        {hoveredItem && !draggingAnnotation && !resizingImage && !rotatingAnnotation && !dragState.isDragging && (
          (() => {
            const isAbove = hoveredItem.y > 38;
            const rawTooltipX = hoveredItem.x + hoveredItem.width / 2;
            const canvasWidth = overlayCanvasRef.current?.width || 800;
            const clampedX = Math.max(65, Math.min(canvasWidth - 65, rawTooltipX));
            const arrowOffset = rawTooltipX - clampedX;
            const tooltipY = isAbove ? hoveredItem.y - 8 : hoveredItem.y + hoveredItem.height + 8;
            const isRedaction = hoveredItem.type === 'redaction';

            return (
              <div
                className="pointer-events-none absolute z-40 select-none transition-all duration-150 ease-out"
                style={{
                  left: `${clampedX}px`,
                  top: `${tooltipY}px`,
                  transform: isAbove ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
                }}
              >
                <div
                  className={`relative flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md shadow-lg border backdrop-blur-sm ${
                    isRedaction
                      ? 'bg-amber-50/95 border-amber-500 text-amber-900'
                      : 'bg-blue-50/95 border-blue-500 text-blue-900'
                  }`}
                >
                  {/* Arrow indicator */}
                  <div
                    className={`absolute left-1/2 w-2 h-2 rotate-45 border ${
                      isRedaction ? 'bg-amber-50 border-amber-500' : 'bg-blue-50 border-blue-500'
                    } ${
                      isAbove
                        ? '-bottom-1 border-t-0 border-l-0'
                        : '-top-1 border-b-0 border-r-0'
                    }`}
                    style={{
                      transform: `translateX(calc(-50% + ${Math.max(-40, Math.min(40, arrowOffset))}px))`,
                    }}
                  />
                  <span className="relative z-10 flex items-center gap-1">
                    {hoveredItem.text}
                  </span>
                </div>
              </div>
            );
          })()
        )}

        {/* Inline Text Editor */}
        {editingText && (() => {
          const text = textAnnotations.find((t: any) => t.id === editingText.id);
          if (!text || text.pageNumber !== currentPage) return null;

          return (
            <div
              style={{
                position: 'absolute',
                left: `${text.x * zoom}px`,
                top: `${text.y * zoom}px`,
                zIndex: 1000,
              }}
              className="inline-text-editor"
            >
              <textarea
                autoFocus
                value={editingText.value}
                onChange={(e: any) => {
                  setEditingText({ ...editingText, value: e.target.value });
                  updateTextAnnotation(text.id, { text: e.target.value });
                }}
                onBlur={() => {
                  if (editingText.value.trim() === '' || editingText.value === 'Въведете текст...') {
                    removeTextAnnotation(text.id);
                  }
                  setEditingText(null);
                }}
                onKeyDown={(e: any) => {
                  if (e.key === 'Escape') {
                    setEditingText(null);
                  }
                }}
                className="px-2 py-1 border-2 border-blue-500 rounded bg-white shadow-lg resize"
                style={{
                  fontSize: `${text.fontSize * zoom}px`,
                  fontWeight: text.bold ? 'bold' : 'normal',
                  fontFamily: 'Arial, sans-serif',
                  color: text.color || '#000000',
                  minWidth: '200px',
                  minHeight: `${text.fontSize * zoom * 3}px`,
                }}
                rows={3}
              />
              <div className="text-xs text-gray-500 mt-1 bg-white px-2 py-1 rounded shadow">
                ESC за затваряне • Resize с drag на ъгъла
              </div>
            </div>
          );
        })()}
      </div>

      {/* Text Format Panel */}
      {selectedAnnotation?.type === 'text' && !editingText && (
        <TextFormatPanel
          textId={selectedAnnotation.id}
          onClose={() => setSelectedAnnotation(null)}
        />
      )}

      {/* Image Format Panel */}
      {selectedAnnotation?.type === 'image' && (
        <ImageFormatPanel
          imageId={selectedAnnotation.id}
          onClose={() => setSelectedAnnotation(null)}
        />
      )}

      {/* Redaction Settings Panel */}
      {selectedRedactionId && (
        <RedactionSettingsPanel
          redactionId={selectedRedactionId}
          onClose={() => setSelectedRedactionId(null)}
        />
      )}

      {/* Template Texts Panel */}
      {showTemplates && currentTool === 'text' && (
        <TemplateTextsPanel
          onSelectTemplate={handleTemplateSelect}
        />
      )}
    </div>
  );
};
