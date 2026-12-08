"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { X, Plus, Loader2, Lock, ChevronLeft, ChevronRight } from "lucide-react";
import {
  DndContext, closestCenter, KeyboardSensor, MouseSensor, TouchSensor, useSensor, useSensors, DragEndEvent,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { uploadImage } from "@/lib/upload";
import { useAuthStore } from "@/store/authStore";
import { useEditorStore } from "@/store/editorStore";
import { usePlan } from "@/hooks/usePlan";
import { countBookletPhotos } from "@/lib/plans";
import { UpgradeModal } from "@/components/ui/UpgradeModal";
import toast from "react-hot-toast";

interface Props {
  bookletId: string;
  moduleId: string;
}

// Photos d'un module (parking, rangement atypique…).
// La limite (5 en gratuit, 20 en payant) porte sur l'ensemble du livret.
export function ModulePhotoUploader({ bookletId, moduleId }: Props) {
  const t = useTranslations("editor");
  const { user } = useAuthStore();
  const { booklet, updateModuleImages } = useEditorStore();
  const { photoLimit, isFree } = usePlan();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [showUpgrade, setShowUpgrade] = useState(false);

  const images = booklet?.modules.find(m => m.id === moduleId)?.images ?? [];
  const used = booklet ? countBookletPhotos(booklet.modules) : 0;
  const full = used + uploading >= photoLimit;

  // Lit l'état à jour du store : plusieurs envois peuvent se terminer en même temps
  const currentImages = () =>
    useEditorStore.getState().booklet?.modules.find(m => m.id === moduleId)?.images ?? [];
  const currentCount = () => {
    const b = useEditorStore.getState().booklet;
    return b ? countBookletPhotos(b.modules) : 0;
  };

  const handleFiles = async (files: File[]) => {
    if (!user || !files.length) return;
    const imageFiles = files.filter(f => f.type.startsWith("image/"));
    if (imageFiles.length < files.length) toast.error(t("imageOnly"));
    const sized = imageFiles.filter(f => f.size <= 10 * 1024 * 1024);
    if (sized.length < imageFiles.length) toast.error(t("photoTooBig"));

    const room = Math.max(0, photoLimit - currentCount() - uploading);
    const batch = sized.slice(0, room);
    if (sized.length > room) {
      toast.error(t("photoLimitReached", { limit: photoLimit }));
      if (isFree) setShowUpgrade(true);
    }
    if (!batch.length) return;

    setUploading(n => n + batch.length);
    // Envois en parallèle, mais ajout dans l'ordre de sélection (et non dans l'ordre de fin d'envoi)
    const urls = await Promise.all(batch.map(async (file, i) => {
      try {
        const safeName = file.name.replace(/[^\w.-]+/g, "_");
        const path = `users/${user.uid}/booklets/${bookletId}/modules/${moduleId}/${Date.now()}_${i}_${safeName}`;
        return await uploadImage(file, path);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : t("uploadError"));
        return null;
      } finally {
        setUploading(n => n - 1);
      }
    }));
    const added = urls.filter((u): u is string => !!u);
    if (added.length > 0) {
      updateModuleImages(moduleId, [...currentImages(), ...added]);
      toast.success(t("photoAdded"));
    }
  };

  const openPicker = () => {
    if (full) {
      toast.error(t("photoLimitReached", { limit: photoLimit }));
      if (isFree) setShowUpgrade(true);
      return;
    }
    inputRef.current?.click();
  };

  const removePhoto = (index: number) => {
    updateModuleImages(moduleId, currentImages().filter((_, i) => i !== index));
  };

  const movePhoto = (from: number, to: number) => {
    const list = currentImages();
    if (from < 0 || to < 0 || to >= list.length || from === to) return;
    updateModuleImages(moduleId, arrayMove(list, from, to));
  };

  // Souris : glisser direct ; tactile : appui long pour ne pas bloquer le défilement
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const list = currentImages();
    movePhoto(list.indexOf(String(active.id)), list.indexOf(String(over.id)));
  };

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3 mb-1">
        <label className="block text-sm font-semibold text-gray-700">{t("modulePhotos")}</label>
        <span className={`text-xs font-medium shrink-0 ${used >= photoLimit ? "text-orange-500" : "text-gray-400"}`}>
          {t("photosUsed", { used, limit: photoLimit })}
        </span>
      </div>
      <p className="text-xs text-gray-400 mb-3 leading-relaxed">{t("modulePhotosHint")}</p>

      {images.length > 0 && (
        <>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={images} strategy={rectSortingStrategy}>
              <div className="grid grid-cols-3 gap-2 mb-2">
                {images.map((url, i) => (
                  <SortablePhoto key={url} url={url} index={i} count={images.length}
                    onRemove={() => removePhoto(i)}
                    onMove={(to) => movePhoto(i, to)} />
                ))}
              </div>
            </SortableContext>
          </DndContext>
          {images.length > 1 && <p className="text-[11px] text-gray-400 mb-3">{t("photoDragHint")}</p>}
        </>
      )}

      <div
        onDrop={(e) => { e.preventDefault(); setDragOver(false); handleFiles(Array.from(e.dataTransfer.files)); }}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onClick={openPicker}
        className={`border-2 border-dashed rounded-xl p-4 flex items-center justify-center gap-2 cursor-pointer transition-all ${
          full
            ? "border-gray-100 bg-gray-50"
            : dragOver ? "border-orange-400 bg-orange-50" : "border-gray-200 hover:border-orange-300 hover:bg-orange-50/30"
        }`}>
        {uploading > 0 ? (
          <><Loader2 className="w-4 h-4 text-orange-400 animate-spin" /><span className="text-xs text-gray-400">{t("uploadingPhoto")}</span></>
        ) : full ? (
          <><Lock className="w-4 h-4 text-gray-300" /><span className="text-xs text-gray-400">{t("photoLimitReached", { limit: photoLimit })}</span></>
        ) : (
          <><Plus className="w-4 h-4 text-gray-400" /><span className="text-xs text-gray-500">{t("addPhotos")}</span><span className="text-xs text-gray-300">· {t("photoFormats10")}</span></>
        )}
      </div>

      <input ref={inputRef} type="file" accept="image/*" multiple className="hidden"
        onChange={(e) => { handleFiles(Array.from(e.target.files ?? [])); e.target.value = ""; }} />

      {showUpgrade && (
        <UpgradeModal reason={t("photoLimitUpgrade")} onClose={() => setShowUpgrade(false)} />
      )}
    </div>
  );
}

function SortablePhoto({ url, index, count, onRemove, onMove }: {
  url: string; index: number; count: number; onRemove: () => void; onMove: (to: number) => void;
}) {
  const t = useTranslations("editor");
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: url });
  const style = { transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 10 : undefined };
  // Les boutons ne doivent pas déclencher le glisser-déposer
  const stop = {
    onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
    onMouseDown: (e: React.MouseEvent) => e.stopPropagation(),
    onTouchStart: (e: React.TouchEvent) => e.stopPropagation(),
    onKeyDown: (e: React.KeyboardEvent) => e.stopPropagation(),
  };
  const btn = "w-6 h-6 bg-black/60 text-white rounded-full flex items-center justify-center transition-all sm:opacity-0 sm:group-hover:opacity-100";

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}
      className={`relative group aspect-square rounded-xl overflow-hidden border border-gray-100 cursor-grab active:cursor-grabbing select-none ${isDragging ? "opacity-70 shadow-lg ring-2 ring-orange-300" : ""}`}>
      <img src={url} alt="" draggable={false} className="w-full h-full object-cover pointer-events-none" />
      <span className="absolute top-1 left-1 min-w-5 h-5 px-1 bg-black/60 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
        {index + 1}
      </span>
      <button type="button" {...stop} onClick={onRemove} aria-label={t("deletePhoto")}
        className={`absolute top-1 right-1 hover:bg-red-500 ${btn}`}>
        <X className="w-3 h-3" />
      </button>
      {count > 1 && (
        <div className="absolute bottom-1 inset-x-1 flex justify-between">
          {index > 0 ? (
            <button type="button" {...stop} onClick={() => onMove(index - 1)} aria-label={t("movePhotoLeft")} title={t("movePhotoLeft")}
              className={`hover:bg-orange-500 ${btn}`}>
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          ) : <span />}
          {index < count - 1 && (
            <button type="button" {...stop} onClick={() => onMove(index + 1)} aria-label={t("movePhotoRight")} title={t("movePhotoRight")}
              className={`hover:bg-orange-500 ${btn}`}>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
