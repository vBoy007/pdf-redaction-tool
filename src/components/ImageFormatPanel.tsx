import React from 'react';
import { useDocumentStore } from '@/stores/useDocumentStore';
import { RotationControls } from './RotationControls';

interface ImageFormatPanelProps {
  imageId: string;
  onClose: () => void;
}

export const ImageFormatPanel: React.FC<ImageFormatPanelProps> = ({
  imageId,
  onClose,
}) => {
  const { imageAnnotations, updateImageAnnotation, removeImageAnnotation } =
    useDocumentStore();

  const image = imageAnnotations.find((img) => img.id === imageId);
  if (!image) return null;

  return (
    <div
      className="image-format-panel absolute bg-white border border-gray-300 rounded-lg shadow-lg p-3 z-50"
      style={{
        top: '80px',
        right: '20px',
        minWidth: '215px',
      }}
    >
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-gray-700">
          Настройки на картинка
        </h3>
        <button
          onClick={onClose}
          className="text-gray-500 hover:text-gray-700"
        >
          ✕
        </button>
      </div>

      {/* Rotation Controls */}
      <RotationControls
        rotation={image.rotation || 0}
        onChange={(rotation) => updateImageAnnotation(imageId, { rotation })}
      />

      {/* Size Info */}
      <div className="mb-3 p-2 bg-gray-50 rounded text-xs">
        <div className="text-gray-600">Размер:</div>
        <div className="font-mono text-gray-800">
          {Math.round(image.width)} × {Math.round(image.height)} px
        </div>
      </div>

      {/* Delete */}
      <button
        onClick={() => {
          removeImageAnnotation(imageId);
          onClose();
        }}
        className="w-full px-3 py-1 bg-red-500 text-white rounded text-sm hover:bg-red-600"
      >
        Изтрий картинка
      </button>
    </div>
  );
};
