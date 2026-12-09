import React, { useEffect } from 'react';
import { BookOpen, Download, ExternalLink, X } from 'lucide-react';

interface UserGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const UserGuideModal: React.FC<UserGuideModalProps> = ({ isOpen, onClose }) => {
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="max-w-5xl w-full h-[88vh] flex flex-col bg-white rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3 bg-gray-50 border-b border-gray-200">
          <div className="flex items-center space-x-2 text-gray-800">
            <BookOpen size={20} className="text-primary-600" />
            <h2 className="text-lg font-semibold">Ръководство за работа</h2>
          </div>

          <div className="flex items-center space-x-2">
            <a
              href="./USER_GUIDE.pdf"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center space-x-1.5 px-3 py-1.5 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-100 transition-colors"
            >
              <ExternalLink size={16} />
              <span>Нов раздел</span>
            </a>
            <a
              href="./USER_GUIDE.pdf"
              download="USER_GUIDE.pdf"
              className="flex items-center space-x-1.5 px-3 py-1.5 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-100 transition-colors"
            >
              <Download size={16} />
              <span>Изтегли PDF</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-gray-500 hover:text-gray-800 hover:bg-gray-200 rounded-lg transition-colors"
              title="Затвори (ESC)"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        <iframe
          src="./USER_GUIDE.pdf"
          title="Ръководство за работа"
          className="w-full flex-1 border-0 bg-gray-100"
        />
      </div>
    </div>
  );
};
