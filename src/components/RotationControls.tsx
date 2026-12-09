import React from 'react';
import { RotateCcw, RotateCw } from 'lucide-react';
import { normalizeAngle } from '@/lib/annotationGeometry';

interface RotationControlsProps {
  rotation: number;
  onChange: (rotation: number) => void;
}

const PRESETS = [0, 90, 180, 270];

export const RotationControls: React.FC<RotationControlsProps> = ({
  rotation,
  onChange,
}) => {
  const angle = normalizeAngle(rotation || 0);

  return (
    <div className="mb-3">
      <div className="flex items-center justify-between mb-1">
        <label className="text-xs font-medium text-gray-600">
          Завъртане
        </label>
        <span className="text-xs font-mono text-gray-700">{angle}°</span>
      </div>

      {/* -90 / +90 quick step buttons */}
      <div className="grid grid-cols-2 gap-1.5 mb-2">
        <button
          type="button"
          onClick={() => onChange(normalizeAngle(angle - 90))}
          className="flex items-center justify-center gap-1 px-2 py-1 text-xs font-medium bg-gray-100 hover:bg-gray-200 text-gray-700 rounded border border-gray-300"
          title="Завърти наляво с 90°"
        >
          <RotateCcw size={13} />
          <span>-90°</span>
        </button>
        <button
          type="button"
          onClick={() => onChange(normalizeAngle(angle + 90))}
          className="flex items-center justify-center gap-1 px-2 py-1 text-xs font-medium bg-gray-100 hover:bg-gray-200 text-gray-700 rounded border border-gray-300"
          title="Завърти надясно с 90°"
        >
          <RotateCw size={13} />
          <span>+90°</span>
        </button>
      </div>

      {/* Preset angles */}
      <div className="grid grid-cols-4 gap-1 mb-2">
        {PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => onChange(preset)}
            className={`py-1 text-xs font-medium rounded border transition-colors ${
              angle === preset
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-100'
            }`}
          >
            {preset}°
          </button>
        ))}
      </div>

      {/* Fine slider + numeric input */}
      <div className="flex items-center gap-2">
        <input
          type="range"
          min={0}
          max={359}
          value={angle}
          onChange={(e) => onChange(normalizeAngle(Number(e.target.value)))}
          className="flex-1 cursor-pointer accent-blue-600"
        />
        <input
          type="number"
          min={-360}
          max={360}
          value={angle}
          onChange={(e) => {
            const val = Number(e.target.value);
            if (!Number.isNaN(val)) {
              onChange(normalizeAngle(val));
            }
          }}
          className="w-14 px-1.5 py-0.5 border border-gray-300 rounded text-xs text-center"
        />
      </div>
    </div>
  );
};
