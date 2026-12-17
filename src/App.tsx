/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useCallback, useRef } from 'react';
import {
  Upload,
  FileText,
  Download,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Trash2,
  Smartphone,
  Info,
  Share2,
  Check,
  Moon,
  Sun,
  Copy,
  FolderOpen,
  Eye,
  Settings,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { QRCodeSVG } from 'qrcode.react';
import { NoteStyle, widenPdfBytes } from './lib/widenPdf';

interface FileItem {
  id: string;
  file: File;
  status: 'pending' | 'processing' | 'completed' | 'error';
  downloadUrl?: string;
  error?: string;
  pageCount?: number;
  selected?: boolean;
}

const DEFAULT_CLEAR_SHORTCUT_NAME = 'WidePDF-Ordner-leeren';

const STATUS_LABELS: Record<FileItem['status'], string> = {
  pending: 'Wartend',
  processing: 'Verarbeite…',
  completed: 'Fertig',
  error: 'Fehler',
};

export default function App() {
  const [files, setFiles] = useState<FileItem[]>([]);
  const [isProcessingAll, setIsProcessingAll] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [showInstallInfo, setShowInstallInfo] = useState(false);
  const [showShortcutInfo, setShowShortcutInfo] = useState(false);
  const [copiedShortcutName, setCopiedShortcutName] = useState(false);
  const [isOfflineReady, setIsOfflineReady] = useState(false);

  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const [noteStyle, setNoteStyle] = useState<NoteStyle>(() => {
    const saved = localStorage.getItem('wide-pdf-style');
    return saved === 'lines' || saved === 'dotted' ? saved : 'plain';
  });

  const [spacing, setSpacing] = useState(() => {
    const saved = localStorage.getItem('wide-pdf-spacing');
    return saved ? parseInt(saved, 10) : 20;
  });

  const [widthMultiplier, setWidthMultiplier] = useState(() => {
    const saved = localStorage.getItem('wide-pdf-multiplier');
    return saved ? parseFloat(saved) : 1;
  });

  const [clearShortcutName, setClearShortcutName] = useState(() => {
    return (
      localStorage.getItem('wide-pdf-clear-shortcut-name') ||
      DEFAULT_CLEAR_SHORTCUT_NAME
    );
  });

  const [isDarkMode, setIsDarkMode] = useState(() => {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  React.useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (e: MediaQueryListEvent) => setIsDarkMode(e.matches);
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  React.useEffect(() => {
    if (folderInputRef.current) {
      folderInputRef.current.setAttribute('webkitdirectory', '');
      folderInputRef.current.setAttribute('directory', '');
    }
  }, []);

  React.useEffect(() => {
    localStorage.setItem('wide-pdf-style', noteStyle);
  }, [noteStyle]);

  React.useEffect(() => {
    localStorage.setItem('wide-pdf-spacing', spacing.toString());
  }, [spacing]);

  React.useEffect(() => {
    localStorage.setItem('wide-pdf-multiplier', widthMultiplier.toString());
  }, [widthMultiplier]);

  React.useEffect(() => {
    localStorage.setItem('wide-pdf-clear-shortcut-name', clearShortcutName);
  }, [clearShortcutName]);

  React.useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  React.useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready.then(() => {
        setIsOfflineReady(true);
      });
    }
  }, []);

  const appUrl =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://wide-pdf-v2.vercel.app';
  const effectiveShortcutName =
    clearShortcutName.trim() || DEFAULT_CLEAR_SHORTCUT_NAME;
  const clearShortcutHref = `shortcuts://run-shortcut?name=${encodeURIComponent(
    effectiveShortcutName,
  )}`;

  const processFile = useCallback(
    async (
      fileItem: FileItem,
      style: NoteStyle,
      currentSpacing: number,
      currentMultiplier: number,
    ) => {
      setFiles((prev) =>
        prev.map((f) =>
          f.id === fileItem.id
            ? { ...f, status: 'processing', error: undefined }
            : f,
        ),
      );

      try {
        const fileArrayBuffer = await fileItem.file.arrayBuffer();
        const result = await widenPdfBytes(new Uint8Array(fileArrayBuffer), {
          style,
          spacing: currentSpacing,
          widthMultiplier: currentMultiplier,
        });

        const blob = new Blob([result.bytes], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);

        setFiles((prev) =>
          prev.map((f) => {
            if (f.id !== fileItem.id) return f;
            if (f.downloadUrl) {
              URL.revokeObjectURL(f.downloadUrl);
            }
            return {
              ...f,
              status: 'completed',
              downloadUrl: url,
              pageCount: result.pageCount,
              selected: f.selected ?? true,
            };
          }),
        );
      } catch (err) {
        console.error(err);
        const errorMessage =
          err instanceof Error ? err.message : 'Fehler bei der Verarbeitung';
        setFiles((prev) =>
          prev.map((f) =>
            f.id === fileItem.id
              ? { ...f, status: 'error', error: errorMessage, selected: false }
              : f,
          ),
        );
      }
    },
    [],
  );

  const generateAll = useCallback(
    async (
      style: NoteStyle = noteStyle,
      currentSpacing: number = spacing,
      currentMultiplier: number = widthMultiplier,
      targetFiles?: FileItem[],
    ) => {
      setIsProcessingAll(true);

      const filesToProcess = targetFiles || files;

      for (const fileItem of filesToProcess) {
        await processFile(fileItem, style, currentSpacing, currentMultiplier);
      }

      setIsProcessingAll(false);
    },
    [files, noteStyle, processFile, spacing, widthMultiplier],
  );

  const addFilesToProcess = useCallback(
    (incomingFiles: File[], fromFolder = false) => {
      const pdfFiles = incomingFiles
        .filter((f) => {
          if (f.name.startsWith('.') || f.name.startsWith('._')) {
            return false;
          }
          return (
            f.type === 'application/pdf' ||
            f.name.toLowerCase().endsWith('.pdf')
          );
        })
        .sort((a, b) =>
          a.name.localeCompare(b.name, 'de', {
            numeric: true,
            sensitivity: 'base',
          }),
        );

      if (pdfFiles.length === 0) {
        setNotice(
          fromFolder
            ? 'In diesem Ordner wurden keine PDF-Dateien gefunden.'
            : 'Bitte wähle mindestens eine PDF-Datei aus.',
        );
        return;
      }

      setNotice(null);
      const newFileItems: FileItem[] = pdfFiles.map((f) => ({
        id: Math.random().toString(36).substring(2, 9),
        file: f,
        status: 'pending',
      }));

      setFiles((prev) => [...prev, ...newFileItems]);
      void generateAll(noteStyle, spacing, widthMultiplier, newFileItems);
    },
    [generateAll, noteStyle, spacing, widthMultiplier],
  );

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files || []) as File[];
    if (selectedFiles.length > 0) {
      addFilesToProcess(selectedFiles, false);
    }
    e.target.value = '';
  };

  const onFolderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files || []) as File[];
    if (selectedFiles.length > 0) {
      addFilesToProcess(selectedFiles, true);
    }
    e.target.value = '';
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const droppedFiles = Array.from(e.dataTransfer.files || []) as File[];
    if (droppedFiles.length > 0) {
      addFilesToProcess(droppedFiles, false);
    }
  };

  const removeFile = (id: string) => {
    setFiles((prev) => {
      const fileToRemove = prev.find((f) => f.id === id);
      if (fileToRemove?.downloadUrl) {
        URL.revokeObjectURL(fileToRemove.downloadUrl);
      }
      return prev.filter((f) => f.id !== id);
    });
  };

  const toggleFileSelection = (id: string) => {
    setFiles((prev) =>
      prev.map((f) => (f.id === id ? { ...f, selected: !f.selected } : f)),
    );
  };

  const shareSelectedFiles = async () => {
    const selectedFiles = files.filter((f) => f.selected && f.downloadUrl);
    if (selectedFiles.length === 0) return;

    try {
      const filesToShare: File[] = [];
      for (const item of selectedFiles) {
        const response = await fetch(item.downloadUrl!);
        const blobData = await response.blob();
        const file = new File(
          [blobData],
          item.file.name.replace(/\.pdf$/i, '') + '_wide.pdf',
          { type: 'application/pdf' },
        );
        filesToShare.push(file);
      }

      if (navigator.canShare && navigator.canShare({ files: filesToShare })) {
        await navigator.share({
          files: filesToShare,
        });
      } else {
        setNotice(
          'Teilen wird von diesem Browser nicht unterstützt oder die Dateien sind zu groß.',
        );
      }
    } catch (err) {
      console.error('Sharing failed:', err);
      setNotice('Teilen wurde abgebrochen oder ist fehlgeschlagen.');
    }
  };

  const resetAll = () => {
    files.forEach((f) => {
      if (f.downloadUrl) URL.revokeObjectURL(f.downloadUrl);
    });
    setFiles([]);
  };

  const copyShortcutName = async () => {
    try {
      await navigator.clipboard.writeText(effectiveShortcutName);
      setCopiedShortcutName(true);
      window.setTimeout(() => setCopiedShortcutName(false), 2000);
    } catch (err) {
      console.error('Copy failed:', err);
      setNotice('Kopieren in die Zwischenablage fehlgeschlagen.');
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F5F4] dark:bg-stone-950 text-[#1C1917] dark:text-stone-100 font-sans p-4 md:p-8 flex flex-col items-center justify-center transition-colors duration-200">
      {isOfflineReady && (
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="fixed top-4 right-4 bg-white/80 dark:bg-stone-900/80 backdrop-blur-sm border border-stone-200 dark:border-stone-800 px-3 py-1.5 rounded-full flex items-center space-x-2 shadow-sm z-50 transition-colors duration-200"
        >
          <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
          <span className="text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
            Offline bereit
          </span>
        </motion.div>
      )}

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-2xl bg-white dark:bg-stone-900 rounded-3xl shadow-xl shadow-stone-200 dark:shadow-none overflow-hidden border border-stone-200 dark:border-stone-800 transition-colors duration-200"
      >
        <div className="p-8 md:p-12">
          <header className="mb-8 flex justify-between items-center">
            <h1 className="text-4xl font-bold tracking-tight text-stone-900 dark:text-white">
              Wide PDF
            </h1>
            <button
              onClick={() => setIsDarkMode(!isDarkMode)}
              className="p-2 rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-500 dark:text-stone-400 transition-colors"
              aria-label="Toggle Dark Mode"
            >
              {isDarkMode ? <Sun size={24} /> : <Moon size={24} />}
            </button>
          </header>

          <div className="space-y-6">
            {notice && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-900/50 text-amber-800 dark:text-amber-300 px-4 py-3 rounded-xl flex items-start justify-between gap-3"
              >
                <div className="flex items-start space-x-3">
                  <AlertCircle size={20} className="shrink-0 mt-0.5" />
                  <span className="text-sm font-medium">{notice}</span>
                </div>
                <button
                  onClick={() => setNotice(null)}
                  className="text-xs font-bold hover:underline shrink-0"
                >
                  Schließen
                </button>
              </motion.div>
            )}

            <div
              className="relative group"
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              <input
                type="file"
                accept=".pdf,application/pdf"
                multiple
                onChange={onFileChange}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
              />
              <div
                className={`border-2 border-dashed rounded-2xl p-10 text-center transition-all duration-300 ${
                  isDragging
                    ? 'border-stone-900 dark:border-white bg-stone-100 dark:bg-stone-800'
                    : 'border-stone-300 dark:border-stone-700 group-hover:border-stone-400 dark:group-hover:border-stone-500 group-hover:bg-stone-50 dark:group-hover:bg-stone-800/50'
                }`}
              >
                <div className="bg-stone-100 dark:bg-stone-800 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 group-hover:scale-110 transition-transform">
                  <Upload className="text-stone-500 dark:text-stone-400" size={28} />
                </div>
                <p className="text-stone-900 dark:text-white font-medium text-lg">
                  PDFs hier hochladen
                </p>
                <p className="text-xs text-stone-400 dark:text-stone-500 mt-1">
                  Einzelne Dateien wählen oder hier ablegen
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="relative overflow-hidden rounded-2xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800/60 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors">
                <input
                  ref={folderInputRef}
                  type="file"
                  multiple
                  onChange={onFolderChange}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                  aria-label="Ordner laden"
                />
                <div className="flex items-center space-x-3 px-4 py-3.5">
                  <div className="w-10 h-10 rounded-xl bg-stone-900 dark:bg-white text-white dark:text-stone-900 flex items-center justify-center shrink-0">
                    <FolderOpen size={18} />
                  </div>
                  <div className="text-left">
                    <p className="text-sm font-bold text-stone-900 dark:text-white">
                      Ordner laden
                    </p>
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      Alle PDFs aus einem Ordner
                    </p>
                  </div>
                </div>
              </div>

              <a
                href={clearShortcutHref}
                className="flex items-center space-x-3 px-4 py-3.5 rounded-2xl border border-red-200 dark:border-red-900/50 bg-red-50/70 dark:bg-red-950/20 hover:bg-red-100/70 dark:hover:bg-red-900/30 transition-colors"
              >
                <div className="w-10 h-10 rounded-xl bg-red-600 dark:bg-red-500 text-white flex items-center justify-center shrink-0">
                  <Trash2 size={18} />
                </div>
                <div className="text-left overflow-hidden">
                  <p className="text-sm font-bold text-red-700 dark:text-red-300">
                    Ordner leeren
                  </p>
                  <p className="text-xs text-red-600/80 dark:text-red-400/80 truncate">
                    Kurzbefehl „{effectiveShortcutName}“
                  </p>
                </div>
              </a>
            </div>

            {files.length > 0 && (
              <div className="space-y-4">
                <div className="flex flex-col space-y-2">
                  <label className="text-sm font-semibold text-stone-500 dark:text-stone-400 uppercase tracking-wider">
                    Notiz-Stil:
                  </label>
                  <div className="grid grid-cols-3 gap-3">
                    {[
                      {
                        id: 'plain',
                        label: 'Blanko',
                        icon: (
                          <div className="w-4 h-4 border border-stone-300 dark:border-stone-600 rounded-sm bg-white dark:bg-stone-800" />
                        ),
                      },
                      {
                        id: 'lines',
                        label: 'Liniert',
                        icon: (
                          <div className="w-4 h-4 flex flex-col space-y-1">
                            {[1, 2, 3].map((i) => (
                              <div
                                key={i}
                                className="h-[1px] bg-stone-300 dark:bg-stone-600 w-full"
                              />
                            ))}
                          </div>
                        ),
                      },
                      {
                        id: 'dotted',
                        label: 'Punktiert',
                        icon: (
                          <div className="grid grid-cols-2 gap-1 w-4 h-4">
                            {[1, 2, 3, 4].map((i) => (
                              <div
                                key={i}
                                className="w-1 h-1 bg-stone-300 dark:bg-stone-600 rounded-full"
                              />
                            ))}
                          </div>
                        ),
                      },
                    ].map((style) => (
                      <button
                        key={style.id}
                        onClick={() => {
                          const newStyle = style.id as NoteStyle;
                          setNoteStyle(newStyle);
                          void generateAll(newStyle, spacing, widthMultiplier);
                        }}
                        className={`flex items-center justify-center space-x-2 py-3 px-2 rounded-xl border-2 transition-all ${
                          noteStyle === style.id
                            ? 'border-stone-900 bg-stone-900 text-white dark:border-white dark:bg-white dark:text-stone-900'
                            : 'border-stone-100 bg-stone-50 text-stone-600 hover:border-stone-200 dark:border-stone-800 dark:bg-stone-950 dark:text-stone-400 dark:hover:border-stone-700'
                        }`}
                      >
                        {style.icon}
                        <span className="text-sm font-bold">{style.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  className="space-y-6 bg-stone-50 dark:bg-stone-950/50 p-6 rounded-2xl border border-stone-100 dark:border-stone-800"
                >
                  <div className="space-y-3">
                    <div className="flex justify-between items-center">
                      <label className="text-xs font-bold text-stone-500 dark:text-stone-400 uppercase tracking-wider">
                        Notiz-Breite: {widthMultiplier}x
                      </label>
                      <span className="text-[10px] text-stone-400 font-mono">
                        1x - 5x
                      </span>
                    </div>
                    <input
                      type="range"
                      min="1"
                      max="5"
                      step="0.5"
                      value={widthMultiplier}
                      onChange={(e) => {
                        const newMultiplier = parseFloat(e.target.value);
                        setWidthMultiplier(newMultiplier);
                      }}
                      onMouseUp={() =>
                        void generateAll(noteStyle, spacing, widthMultiplier)
                      }
                      onTouchEnd={() =>
                        void generateAll(noteStyle, spacing, widthMultiplier)
                      }
                      className="w-full h-2 bg-stone-200 dark:bg-stone-800 rounded-lg appearance-none cursor-pointer accent-stone-900 dark:accent-white"
                    />
                  </div>

                  {noteStyle !== 'plain' && (
                    <div className="space-y-3">
                      <div className="flex justify-between items-center">
                        <label className="text-xs font-bold text-stone-500 dark:text-stone-400 uppercase tracking-wider">
                          Linien-Abstand: {spacing}px
                        </label>
                        <span className="text-[10px] text-stone-400 font-mono">
                          10px - 30px
                        </span>
                      </div>
                      <input
                        type="range"
                        min="10"
                        max="30"
                        step="1"
                        value={spacing}
                        onChange={(e) => {
                          const newSpacing = parseInt(e.target.value, 10);
                          setSpacing(newSpacing);
                        }}
                        onMouseUp={() =>
                          void generateAll(noteStyle, spacing, widthMultiplier)
                        }
                        onTouchEnd={() =>
                          void generateAll(noteStyle, spacing, widthMultiplier)
                        }
                        className="w-full h-2 bg-stone-200 dark:bg-stone-800 rounded-lg appearance-none cursor-pointer accent-stone-900 dark:accent-white"
                      />
                    </div>
                  )}
                </motion.div>
              </div>
            )}

            {files.length > 0 && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h2 className="text-sm font-semibold text-stone-500 dark:text-stone-400 uppercase tracking-wider">
                    Deine Dateien ({files.length})
                  </h2>
                  <div className="flex items-center space-x-3">
                    {files.some((f) => f.selected && f.status === 'completed') && (
                      <button
                        onClick={shareSelectedFiles}
                        className="text-xs text-stone-900 dark:text-white hover:underline font-bold flex items-center space-x-1"
                      >
                        <Share2 size={12} />
                        <span>Auswahl teilen</span>
                      </button>
                    )}
                    {files.some((f) => f.status === 'completed') && (
                      <button
                        onClick={() => {
                          const completed = files.filter(
                            (f) => f.status === 'completed',
                          );
                          const allSelected = completed.every((f) => f.selected);
                          setFiles((prev) =>
                            prev.map((f) =>
                              f.status === 'completed'
                                ? { ...f, selected: !allSelected }
                                : f,
                            ),
                          );
                        }}
                        className="text-xs text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white font-medium"
                      >
                        {files
                          .filter((f) => f.status === 'completed')
                          .every((f) => f.selected)
                          ? 'Auswahl aufheben'
                          : 'Alle auswählen'}
                      </button>
                    )}
                    <button
                      onClick={() => {
                        const hasSelection = files.some((f) => f.selected);
                        if (hasSelection) {
                          setFiles((prev) => {
                            const toRemove = prev.filter((f) => f.selected);
                            toRemove.forEach((f) => {
                              if (f.downloadUrl) URL.revokeObjectURL(f.downloadUrl);
                            });
                            return prev.filter((f) => !f.selected);
                          });
                        } else {
                          resetAll();
                        }
                      }}
                      className="text-xs text-red-500 hover:underline font-medium"
                    >
                      {files.some((f) => f.selected)
                        ? 'Auswahl entfernen'
                        : 'Alle entfernen'}
                    </button>
                  </div>
                </div>

                <div className="space-y-3 max-h-80 overflow-y-auto pr-2 custom-scrollbar">
                  <AnimatePresence>
                    {files.map((fileItem) => (
                      <motion.div
                        key={fileItem.id}
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        className="bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-700 rounded-2xl p-4 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center space-x-3 overflow-hidden">
                            {fileItem.status === 'completed' && (
                              <button
                                onClick={() => toggleFileSelection(fileItem.id)}
                                className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all shrink-0 ${
                                  fileItem.selected
                                    ? 'bg-stone-900 border-stone-900 dark:bg-white dark:border-white'
                                    : 'border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-900'
                                }`}
                                aria-label="Datei auswählen"
                              >
                                {fileItem.selected && (
                                  <Check
                                    size={14}
                                    className="text-white dark:text-stone-900"
                                  />
                                )}
                              </button>
                            )}
                            <div
                              className={`p-2 rounded-xl text-white shrink-0 ${
                                fileItem.status === 'completed'
                                  ? 'bg-green-500 dark:bg-green-600'
                                  : fileItem.status === 'error'
                                    ? 'bg-red-500 dark:bg-red-600'
                                    : 'bg-stone-900 dark:bg-stone-700'
                              }`}
                            >
                              {fileItem.status === 'completed' ? (
                                <CheckCircle2 size={20} />
                              ) : fileItem.status === 'error' ? (
                                <AlertCircle size={20} />
                              ) : (
                                <FileText size={20} />
                              )}
                            </div>
                            <div className="overflow-hidden">
                              <p className="font-semibold text-stone-900 dark:text-white truncate text-sm">
                                {fileItem.file.name}
                              </p>
                              <p className="text-stone-400 dark:text-stone-500 text-xs">
                                {(fileItem.file.size / 1024 / 1024).toFixed(2)} MB
                                {typeof fileItem.pageCount === 'number'
                                  ? ` • ${fileItem.pageCount} ${
                                      fileItem.pageCount === 1 ? 'Seite' : 'Seiten'
                                    }`
                                  : ''}
                                {` • ${STATUS_LABELS[fileItem.status]}`}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center space-x-1 shrink-0">
                            {fileItem.status === 'completed' &&
                              fileItem.downloadUrl && (
                                <>
                                  <a
                                    href={fileItem.downloadUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title="Vorschau öffnen"
                                    aria-label="Vorschau öffnen"
                                    className="p-2 text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700 rounded-lg transition-colors"
                                  >
                                    <Eye size={18} />
                                  </a>
                                  <a
                                    href={fileItem.downloadUrl}
                                    download={
                                      fileItem.file.name.replace(/\.pdf$/i, '') +
                                      '_wide.pdf'
                                    }
                                    title="Herunterladen"
                                    aria-label="Herunterladen"
                                    className="p-2 text-green-600 dark:text-green-400 hover:bg-green-100 dark:hover:bg-green-900/30 rounded-lg transition-colors"
                                  >
                                    <Download size={18} />
                                  </a>
                                </>
                              )}
                            {fileItem.status === 'processing' && (
                              <Loader2
                                className="animate-spin text-stone-400 mx-1"
                                size={18}
                              />
                            )}
                            <button
                              onClick={() => removeFile(fileItem.id)}
                              disabled={
                                fileItem.status === 'processing' || isProcessingAll
                              }
                              title="Entfernen"
                              aria-label="Entfernen"
                              className="p-2 text-stone-400 dark:text-stone-500 hover:text-red-500 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors disabled:opacity-50"
                            >
                              <Trash2 size={18} />
                            </button>
                          </div>
                        </div>

                        {fileItem.status === 'error' && fileItem.error && (
                          <div className="flex items-start gap-2 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-900/50 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                            <AlertCircle size={14} className="shrink-0 mt-0.5" />
                            <span>{fileItem.error}</span>
                          </div>
                        )}
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              </div>
            )}

            {files.length > 0 && files.every((f) => f.status === 'completed') && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-green-50 dark:bg-green-900/20 border border-green-100 dark:border-green-900/50 text-green-700 dark:text-green-400 px-4 py-3 rounded-xl flex items-center space-x-3"
              >
                <CheckCircle2 size={20} />
                <span className="text-sm font-medium">
                  Alle PDFs erfolgreich erstellt!
                </span>
              </motion.div>
            )}
          </div>
        </div>

        <footer className="bg-stone-50 dark:bg-stone-950 p-6 border-t border-stone-100 dark:border-stone-800 text-center relative transition-colors duration-200">
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              onClick={() => setShowInstallInfo(!showInstallInfo)}
              className="inline-flex items-center justify-center space-x-2 text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white transition-colors text-sm font-medium border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 rounded-full px-4 py-2 min-w-44"
            >
              <Smartphone size={16} />
              <span>Als App nutzen</span>
            </button>
            <button
              onClick={() => setShowShortcutInfo(!showShortcutInfo)}
              className="inline-flex items-center justify-center space-x-2 text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white transition-colors text-sm font-medium border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 rounded-full px-4 py-2 min-w-44"
            >
              <Settings size={16} />
              <span>Ordner-Kurzbefehl</span>
            </button>
          </div>

          <AnimatePresence>
            {showInstallInfo && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="mt-6 text-left bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-6 text-sm text-stone-600 dark:text-stone-400 overflow-hidden"
              >
                <div className="flex flex-col md:flex-row items-center md:items-start space-y-6 md:space-y-0 md:space-x-6">
                  <div className="bg-white dark:bg-stone-800 p-3 border border-stone-100 dark:border-stone-700 rounded-xl shadow-sm shrink-0">
                    <QRCodeSVG
                      value={appUrl}
                      size={140}
                      bgColor={isDarkMode ? '#292524' : '#ffffff'}
                      fgColor={isDarkMode ? '#ffffff' : '#000000'}
                    />
                    <p className="text-[10px] text-stone-400 dark:text-stone-500 text-center mt-2 font-mono uppercase tracking-wider">
                      Scan mit iOS
                    </p>
                  </div>

                  <div className="space-y-3 flex-1">
                    <div className="flex items-center space-x-2 text-stone-900 dark:text-white font-bold mb-1">
                      <Info size={18} />
                      <span>iOS Offline-Installation</span>
                    </div>

                    <ol className="list-decimal list-inside space-y-2 ml-1">
                      <li>
                        Scanne den <b>QR-Code</b> links mit deinem iOS-Gerät oder öffne:{' '}
                        <br />
                        <a
                          href={appUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="bg-stone-100 dark:bg-stone-800 px-1 py-0.5 rounded text-blue-600 dark:text-blue-400 hover:underline break-all font-mono"
                        >
                          {appUrl}
                        </a>
                      </li>
                      <li>
                        Tippe in Safari auf das <b>Teilen-Symbol</b>.
                      </li>
                      <li>
                        Wähle <b>„Zum Home-Bildschirm“</b> aus.
                      </li>
                      <li>
                        Als <b>Web-App</b> öffnen und auf <b>„Hinzufügen“</b> tippen —
                        läuft danach 100 % offline.
                      </li>
                    </ol>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {showShortcutInfo && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="mt-6 text-left bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-6 text-sm text-stone-600 dark:text-stone-400 overflow-hidden"
              >
                <div className="space-y-5">
                  <div className="flex items-center space-x-2 text-stone-900 dark:text-white font-bold">
                    <Settings size={18} />
                    <span>Offline-Kurzbefehl „Ordner leeren“ einrichten</span>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      Name des Kurzbefehls auf deinem iPad
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={clearShortcutName}
                        onChange={(e) => setClearShortcutName(e.target.value)}
                        placeholder={DEFAULT_CLEAR_SHORTCUT_NAME}
                        className="flex-1 px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 font-mono text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-stone-900 dark:focus:ring-white"
                      />
                      <button
                        onClick={() => void copyShortcutName()}
                        className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
                      >
                        {copiedShortcutName ? (
                          <Check size={14} className="text-green-600" />
                        ) : (
                          <Copy size={14} />
                        )}
                        <span>{copiedShortcutName ? 'Kopiert' : 'Kopieren'}</span>
                      </button>
                    </div>
                  </div>

                  <ol className="list-decimal space-y-3 ml-5">
                    <li>
                      In der Apple-App <b>Kurzbefehle</b> einen neuen Kurzbefehl
                      erstellen und exakt{' '}
                      <span className="font-mono font-semibold text-stone-900 dark:text-white">
                        {effectiveShortcutName}
                      </span>{' '}
                      nennen.
                    </li>
                    <li>
                      Aktion <b>Inhalt von Ordner abrufen</b> hinzufügen → deinen
                      festen PDF-Ordner auswählen (z. B.{' '}
                      <span className="font-mono">WidePDF-Inbox</span>).
                    </li>
                    <li>
                      Aktion <b>Dateien filtern</b> hinzufügen → Filter:{' '}
                      <b>Dateierweiterung ist pdf</b> (damit nur PDFs gelöscht werden).
                    </li>
                    <li>
                      Aktion <b>Wenn</b> hinzufügen:{' '}
                      <span className="font-mono">Dateien</span>{' '}
                      <b>hat einen beliebigen Wert</b> → darin{' '}
                      <b>Dateien löschen</b> mit Eingabe <b>Dateien</b> (aus{' '}
                      <i>Dateien filtern</i>). Über den kleinen Pfeil optional{' '}
                      <b>Sofort löschen</b> aktivieren.
                    </li>
                  </ol>

                  <div className="rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-900/10 p-4 text-xs text-amber-800 dark:text-amber-200 space-y-1">
                    <p className="font-semibold">
                      Damit iPadOS nicht jedes Mal nachfragt:
                    </p>
                    <p>
                      Öffne am iPad <b>Einstellungen → Apps → Kurzbefehle → Erweitert</b>{' '}
                      und aktiviere <b>„Ohne Bestätigung löschen“</b> sowie{' '}
                      <b>„Löschen großer Datenmengen erlauben“</b>.
                    </p>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </footer>
      </motion.div>
    </div>
  );
}
