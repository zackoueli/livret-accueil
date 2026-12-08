"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useTranslations } from "next-intl";
import { GripVertical, Eye, EyeOff, Check, X, Loader2, Link, ImagePlus, Trash2, Lock } from "lucide-react";
import { ref, uploadBytes, getDownloadURL, deleteObject } from "firebase/storage";
import { storage } from "@/lib/firebase";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useEditorStore } from "@/store/editorStore";
import { MODULE_META, CORE_MODULES, OPTIONAL_MODULES } from "@/lib/modules";
import { BookletModule, ModuleType } from "@/types";
import { bookletUrl } from "@/lib/url";
import { usePlan } from "@/hooks/usePlan";
import { UpgradeModal } from "@/components/ui/UpgradeModal";

const TIDES_WEATHER_TYPES: ModuleType[] = ["tides", "weather"];
// Disponible sur tous les plans, y compris gratuit : la commission plateforme
// (plus élevée sur le plan gratuit) incite déjà à upgrader, pas besoin de
// verrouiller la fonctionnalité elle-même.
const FREE_MODULE_TYPES: ModuleType[] = ["addons"];

export function EditorSidebar({ onModuleSelect }: { onModuleSelect?: () => void } = {}) {
  const t = useTranslations("editor");
  const tMeta = useTranslations("moduleMeta");
  const { booklet, activeModuleId, setActiveModule, toggleModule, reorderModules, addModule, removeModule } = useEditorStore();
  const [tab, setTab] = useState<"modules" | "appearance">("appearance");
  const { isPaid, can } = usePlan();
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<string | undefined>(undefined);

  const canAddModule = (type: ModuleType) => {
    if (FREE_MODULE_TYPES.includes(type)) return true;
    if (TIDES_WEATHER_TYPES.includes(type)) return can("tides_weather");
    return can("all_modules");
  };

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  if (!booklet) return null;

  const sortedModules = [...booklet.modules].sort((a, b) => a.order - b.order);

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = sortedModules.findIndex((m) => m.id === active.id);
    const newIndex = sortedModules.findIndex((m) => m.id === over.id);
    const reordered = arrayMove(sortedModules, oldIndex, newIndex).map((m, i) => ({ ...m, order: i }));
    reorderModules(reordered);
  };

  const existingTypes = new Set(booklet?.modules.map((m) => m.type) ?? []);

  return (
    <aside className="w-full lg:w-64 bg-white border-r border-gray-100 flex flex-col shrink-0 overflow-hidden">

      {/* Tabs — seulement Modules + Apparence */}
      <div className="flex border-b border-gray-100 p-2 gap-1">
        <button onClick={() => setTab("appearance")}
          className={`flex-1 text-xs font-semibold py-2 rounded-lg transition-colors ${tab === "appearance" ? "bg-orange-50 text-orange-600" : "text-gray-400 hover:text-gray-600"}`}>
          {t("appearance")}
        </button>
        <button onClick={() => setTab("modules")}
          className={`flex-1 text-xs font-semibold py-2 rounded-lg transition-colors ${tab === "modules" ? "bg-orange-50 text-orange-600" : "text-gray-400 hover:text-gray-600"}`}>
          {t("tabModules")}
        </button>
      </div>

      {tab === "modules" && (
        <div className="flex-1 overflow-y-auto p-3">
          <p className="text-xs text-gray-400 px-2 mb-3">
            {t("dragHint")}
          </p>

          {/* Modules actifs */}
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={sortedModules.map((m) => m.id)} strategy={verticalListSortingStrategy}>
              {sortedModules.map((module) => (
                <SortableModuleItem
                  key={module.id}
                  module={module}
                  isActive={module.id === activeModuleId}
                  onClick={() => { setActiveModule(module.id); onModuleSelect?.(); }}
                  onToggle={() => toggleModule(module.id)}
                  onRemove={MODULE_META[module.type].optional ? () => {
                    if (!confirm(t("removeModuleConfirm", { name: tMeta(`${module.type}.label`) }))) return;
                    if (activeModuleId === module.id) {
                      const fallback = sortedModules.find(m => m.id !== module.id);
                      if (fallback) setActiveModule(fallback.id);
                    }
                    removeModule(module.id);
                  } : undefined}
                />
              ))}
            </SortableContext>
          </DndContext>

          {/* Séparateur + modules optionnels */}
          {OPTIONAL_MODULES.some(t => !existingTypes.has(t)) && (
            <div className="mt-4">
              <div className="flex items-center gap-2 px-2 mb-2">
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">{t("toAdd")}</p>
                {!isPaid && (
                  <span className="flex items-center gap-1 text-[10px] font-bold text-orange-500 bg-orange-50 px-1.5 py-0.5 rounded-full">
                    <Lock className="w-2.5 h-2.5" /> Starter
                  </span>
                )}
              </div>
              {OPTIONAL_MODULES.filter(t => !existingTypes.has(t)).map((type) => {
                const meta = MODULE_META[type];
                const unlocked = canAddModule(type);
                const isTidesWeather = TIDES_WEATHER_TYPES.includes(type);
                return (
                  <div key={type} className={`flex items-center gap-2 px-3 py-2 rounded-xl mb-1 transition-colors ${unlocked ? "hover:bg-gray-50" : "opacity-60"}`}>
                    <span className="text-base leading-none">{meta.emoji}</span>
                    <span className="flex-1 text-sm text-gray-500 truncate">{tMeta(`${type}.label`)}</span>
                    {unlocked ? (
                      <button
                        onClick={() => addModule(type)}
                        className="flex items-center gap-1 text-xs font-bold text-orange-500 hover:text-orange-700 bg-orange-50 hover:bg-orange-100 px-2.5 py-1 rounded-lg transition-colors shrink-0">
                        {t("add")}
                      </button>
                    ) : (
                      <button
                        onClick={() => {
                          setUpgradeReason(isTidesWeather ? t("tidesReason") : t("optionalReason"));
                          setShowUpgrade(true);
                        }}
                        className="flex items-center gap-1 text-xs font-bold text-gray-400 hover:text-orange-500 bg-gray-100 hover:bg-orange-50 px-2.5 py-1 rounded-lg transition-colors shrink-0">
                        <Lock className="w-3 h-3" /> {isTidesWeather ? "Pro" : "Starter"}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {showUpgrade && (
            <UpgradeModal
              reason={upgradeReason}
              onClose={() => setShowUpgrade(false)}
            />
          )}
        </div>
      )}

      {tab === "appearance" && <SidebarAppearance />}
    </aside>
  );
}

function SortableModuleItem({
  module, isActive, onClick, onToggle, onRemove,
}: {
  module: BookletModule;
  isActive: boolean;
  onClick: () => void;
  onToggle: () => void;
  onRemove?: () => void;
}) {
  const t = useTranslations("editor");
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: module.id });
  const tMeta = useTranslations("moduleMeta");
  const meta = MODULE_META[module.type];

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-center gap-2 px-2 py-2 rounded-xl mb-1 cursor-pointer transition-colors ${
        isActive
          ? "bg-orange-50 border border-orange-100"
          : module.enabled
            ? "hover:bg-gray-50"
            : "bg-gray-50 opacity-60 hover:opacity-80"
      }`}
      onClick={onClick}>
      {/* Drag handle */}
      <button
        {...attributes}
        {...listeners}
        className="text-gray-300 hover:text-gray-500 cursor-grab active:cursor-grabbing shrink-0 p-0.5"
        onClick={(e) => e.stopPropagation()}>
        <GripVertical className="w-3.5 h-3.5" />
      </button>

      <span className="text-base leading-none shrink-0">{meta.emoji}</span>

      <span className={`flex-1 text-sm font-medium truncate ${isActive ? "text-orange-700" : module.enabled ? "text-gray-700" : "text-gray-400"}`}>
        {tMeta(`${module.type}.label`)}
      </span>

      {/* Retirer — modules optionnels uniquement (les modules principaux se masquent) */}
      {onRemove && (
        <button
          onClick={(e) => { e.stopPropagation(); onRemove(); }}
          aria-label={t("removeModule")}
          title={t("removeModule")}
          className="shrink-0 p-1.5 rounded-lg text-gray-300 hover:text-red-500 hover:bg-red-50 transition-all">
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      )}

      {/* Toggle visibility — toujours visible */}
      <button
        onClick={(e) => { e.stopPropagation(); onToggle(); }}
        className={`shrink-0 p-1.5 rounded-lg transition-all ${
          module.enabled
            ? "bg-green-50 text-green-600 hover:bg-green-100"
            : "bg-gray-100 text-gray-400 hover:bg-gray-200"
        }`}>
        {module.enabled
          ? <Eye className="w-3.5 h-3.5" />
          : <EyeOff className="w-3.5 h-3.5" />}
      </button>
    </div>
  );
}

function AddressForm({ address, onChange, ibase }: { address: string; onChange: (full: string) => void; ibase: string }) {
  const t = useTranslations("editor");
  // Parse l'adresse existante en champs séparés (format : "rue, CP ville, pays")
  const parse = (addr: string) => {
    const parts = addr.split(",").map(s => s.trim());
    const street = parts[0] ?? "";
    const cpCity = parts[1] ?? "";
    const country = parts[2] ?? "France";
    const cpMatch = cpCity.match(/^(\d{4,5})\s+(.+)$/);
    return {
      street,
      zip: cpMatch ? cpMatch[1] : "",
      city: cpMatch ? cpMatch[2] : cpCity,
      country,
    };
  };

  const parsed = parse(address);
  const [street, setStreet] = useState(parsed.street);
  const [zip, setZip] = useState(parsed.zip);
  const [city, setCity] = useState(parsed.city);
  const [country, setCountry] = useState(parsed.country || "France");

  const rebuild = (s: string, z: string, ci: string, co: string) => {
    const parts = [s, [z, ci].filter(Boolean).join(" "), co].filter(Boolean);
    onChange(parts.join(", "));
  };

  return (
    <div>
      <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{t("addressTitle")}</label>
      <div className="space-y-2">
        <input type="text" value={street} placeholder={t("street")} className={ibase}
          onChange={e => { setStreet(e.target.value); rebuild(e.target.value, zip, city, country); }} />
        <div className="grid grid-cols-2 gap-2">
          <input type="text" value={zip} placeholder={t("zip")} className={ibase}
            onChange={e => { setZip(e.target.value); rebuild(street, e.target.value, city, country); }} />
          <input type="text" value={city} placeholder={t("city")} className={ibase}
            onChange={e => { setCity(e.target.value); rebuild(street, zip, e.target.value, country); }} />
        </div>
        <input type="text" value={country} placeholder={t("country")} className={ibase}
          onChange={e => { setCountry(e.target.value); rebuild(street, zip, city, e.target.value); }} />
        {address && (
          <p className="text-xs text-gray-400 flex items-center gap-1">
            <span>📍</span> {address}
          </p>
        )}
      </div>
    </div>
  );
}

function SidebarAppearance() {
  const t = useTranslations("editor");
  const { booklet, updateBookletField } = useEditorStore();
  const { can } = usePlan();
  const canCustomSlug = can("custom_slug");
  const canUseAllDesigns = can("template_grid");
  const [showDesignUpgrade, setShowDesignUpgrade] = useState(false);
  const [slugInput, setSlugInput] = useState("");
  const [slugStatus, setSlugStatus] = useState<"idle" | "checking" | "available" | "taken" | "too_short">("idle");
  const [uploading, setUploading] = useState(false);
  const [showSlugUpgrade, setShowSlugUpgrade] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (booklet) setSlugInput(booklet.slug);
  }, [booklet?.id]);

  const checkSlug = (value: string) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const clean = value.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
    setSlugInput(clean);
    if (clean === booklet?.slug) { setSlugStatus("idle"); return; }
    if (clean.length < 3) { setSlugStatus("too_short"); return; }
    setSlugStatus("checking");
    debounceRef.current = setTimeout(async () => {
      const res = await fetch(`/api/booklets/check-slug?slug=${clean}&excludeId=${booklet?.id}`);
      const data = await res.json();
      if (data.available) { setSlugStatus("available"); updateBookletField("slug", clean); }
      else setSlugStatus(data.reason === "too_short" ? "too_short" : "taken");
    }, 500);
  };

  const uploadCover = async (file: File) => {
    if (!booklet) return;
    setUploading(true);
    try {
      const storageRef = ref(storage, `booklets/${booklet.id}/cover-${Date.now()}`);
      await uploadBytes(storageRef, file);
      const url = await getDownloadURL(storageRef);
      updateBookletField("coverImage", url);
    } catch (e) {
      console.error(e);
    } finally {
      setUploading(false);
    }
  };

  const removeCover = async () => {
    if (!booklet?.coverImage) return;
    try {
      const storageRef = ref(storage, booklet.coverImage);
      await deleteObject(storageRef).catch(() => {});
    } finally {
      updateBookletField("coverImage", "");
    }
  };

  if (!booklet) return null;

  const COLORS = [
    { hex: "#007AFF", name: "Bleu iOS" },
    { hex: "#f97316", name: "Orange" },
    { hex: "#ef4444", name: "Rouge" },
    { hex: "#8b5cf6", name: "Violet" },
    { hex: "#10b981", name: "Vert" },
    { hex: "#ec4899", name: "Rose" },
    { hex: "#1a1a1a", name: "Noir" },
    { hex: "#34C759", name: "Vert iOS" },
  ];

  const ibase = "w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 focus:border-transparent";

  return (
    <div className="flex-1 overflow-y-auto">
      {/* ── Photo de couverture ── */}
      <div className="p-4 border-b border-gray-100">
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">{t("coverPhoto")}</p>

        {booklet.coverImage ? (
          <div className="relative rounded-2xl overflow-hidden" style={{ aspectRatio: "16/9" }}>
            <img src={booklet.coverImage} alt="Couverture" className="w-full h-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
            <div className="absolute bottom-2 right-2 flex gap-1.5">
              <button
                onClick={() => fileRef.current?.click()}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/90 text-gray-700 text-xs font-semibold hover:bg-white transition-colors">
                <ImagePlus className="w-3.5 h-3.5" /> {t("change")}
              </button>
              <button
                onClick={removeCover}
                className="p-1.5 rounded-lg bg-white/90 text-red-400 hover:text-red-600 hover:bg-white transition-colors">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <button
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="w-full flex flex-col items-center justify-center gap-2 py-8 rounded-2xl border-2 border-dashed border-gray-200 text-gray-400 hover:border-orange-300 hover:text-orange-400 hover:bg-orange-50 transition-all disabled:opacity-50">
            {uploading ? <Loader2 className="w-6 h-6 animate-spin" /> : <ImagePlus className="w-6 h-6" />}
            <span className="text-sm font-medium">{uploading ? t("uploading") : t("addPhoto")}</span>
            <span className="text-xs text-gray-300">{t("photoFormats")}</span>
          </button>
        )}

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadCover(f); e.target.value = ""; }}
        />
      </div>

      <div className="p-4 space-y-4">
        {/* Nom interne du livret (tableau de bord) */}
        <div>
          <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{t("bookletTitle")}</label>
          <input type="text" value={booklet.title} onChange={(e) => updateBookletField("title", e.target.value)}
            onBlur={(e) => { if (!e.target.value.trim()) updateBookletField("title", booklet.propertyName || "Livret"); }}
            className={ibase} />
          <p className="text-[11px] text-gray-400 mt-1.5 leading-relaxed">{t("bookletTitleHint")}</p>
        </div>

        {/* Nom */}
        <div>
          <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{t("propertyName")}</label>
          <input type="text" value={booklet.propertyName} onChange={(e) => updateBookletField("propertyName", e.target.value)}
            placeholder={t("propertyPlaceholder")} className={ibase} />
        </div>

        {/* Adresse structurée */}
        <AddressForm
          address={booklet.address || ""}
          onChange={(full) => updateBookletField("address", full)}
          ibase={ibase}
        />

        {/* Lien affiché sous l'adresse */}
        <div>
          <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{t("websiteUrl")}</label>
          <input type="url" value={booklet.websiteUrl || ""} onChange={(e) => updateBookletField("websiteUrl", e.target.value)}
            placeholder={t("websiteUrlPlaceholder")} className={ibase} />
        </div>

        {/* Description */}
        <div>
          <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{t("shortDesc")}</label>
          <textarea value={booklet.description || ""} onChange={(e) => updateBookletField("description", e.target.value)}
            rows={2} placeholder={t("descPlaceholder")} className={`${ibase} resize-none`} />
        </div>

        {/* Couleur */}
        <div>
          <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{t("mainColor")}</label>
          <div className="grid grid-cols-4 gap-2">
            {COLORS.map((c) => (
              <button key={c.hex} onClick={() => updateBookletField("accentColor", c.hex)}
                title={c.name}
                className={`relative h-8 rounded-xl transition-transform hover:scale-105 ${booklet.accentColor === c.hex ? "ring-2 ring-offset-2 ring-gray-400 scale-105" : ""}`}
                style={{ backgroundColor: c.hex }}>
                {booklet.accentColor === c.hex && (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <Check className="w-4 h-4 text-white drop-shadow" />
                  </div>
                )}
              </button>
            ))}
          </div>
          {/* Couleur personnalisée */}
          <div className="flex items-center gap-2 mt-2">
            <input type="color" value={booklet.accentColor || "#007AFF"}
              onChange={(e) => updateBookletField("accentColor", e.target.value)}
              className="w-8 h-8 rounded-lg border border-gray-200 cursor-pointer p-0.5" />
            <span className="text-xs text-gray-400">{t("customColor")}</span>
            <span className="text-xs font-mono text-gray-500 ml-auto">{booklet.accentColor}</span>
          </div>
        </div>

        {/* Template */}
        <div>
          <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{t("design")}</label>
          <div className="grid grid-cols-2 gap-2">
            {[
              { id: "simple", label: t("designScroll"), desc: t("designScrollDesc"), emoji: "📜" },
              { id: "grid",   label: t("designGrid"),   desc: t("designGridDesc"),   emoji: "📱" },
              { id: "pastel", label: t("designPastel"), desc: t("designPastelDesc"), emoji: "🌸" },
              { id: "clean",  label: t("designClean"),  desc: t("designCleanDesc"),  emoji: "✨" },
            ].map((d) => {
              // Plan gratuit : seul le design Scroll peut être choisi
              const isLocked = d.id !== "simple" && !canUseAllDesigns;
              const isActive = (booklet.templateId ?? "simple") === d.id;
              return (
                <button key={d.id} onClick={() => isLocked ? setShowDesignUpgrade(true) : updateBookletField("templateId", d.id)}
                  className={`relative flex flex-col items-center gap-1.5 p-3 rounded-2xl border-2 transition-all text-center ${isActive ? "border-orange-400 bg-orange-50" : isLocked ? "border-gray-100 opacity-60" : "border-gray-200 hover:border-gray-300"}`}>
                  {isLocked && <Lock className="absolute top-2 right-2 w-3 h-3 text-orange-500" />}
                  <span className="text-2xl">{d.emoji}</span>
                  <span className={`text-xs font-bold ${isActive ? "text-orange-500" : "text-gray-600"}`}>{d.label}</span>
                  <span className="text-[10px] text-gray-400 leading-tight">{d.desc}</span>
                </button>
              );
            })}
          </div>
          {!canUseAllDesigns && (booklet.templateId ?? "simple") !== "simple" && (
            <p className="mt-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 leading-relaxed">
              {t("designPublishLocked")}
            </p>
          )}
        </div>

        {/* URL */}
        <div>
          <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{t("url")}</label>
          <div className="relative">
            <Link className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-300" />
            <input type="text" value={slugInput}
              disabled={!canCustomSlug}
              onChange={(e) => checkSlug(e.target.value)}
              onClick={() => { if (!canCustomSlug) setShowSlugUpgrade(true); }}
              className={`w-full border rounded-xl pl-8 pr-8 py-2.5 text-sm focus:outline-none focus:ring-2 focus:border-transparent transition-colors ${
                !canCustomSlug ? "bg-gray-50 text-gray-400 cursor-pointer" :
                slugStatus === "available" ? "border-green-300 focus:ring-green-400" :
                slugStatus === "taken" || slugStatus === "too_short" ? "border-red-300 focus:ring-red-400" :
                "border-gray-200 focus:ring-orange-400"
              }`}
              placeholder="villa-les-pins" spellCheck={false} />
            <div className="absolute right-3 top-1/2 -translate-y-1/2">
              {!canCustomSlug && <Lock className="w-3.5 h-3.5 text-gray-300" />}
              {canCustomSlug && slugStatus === "checking" && <Loader2 className="w-3.5 h-3.5 text-gray-400 animate-spin" />}
              {canCustomSlug && slugStatus === "available" && <Check className="w-3.5 h-3.5 text-green-500" />}
              {canCustomSlug && (slugStatus === "taken" || slugStatus === "too_short") && <X className="w-3.5 h-3.5 text-red-400" />}
            </div>
          </div>
          <p className={`text-xs mt-1.5 ${slugStatus === "available" ? "text-green-500" : slugStatus === "taken" || slugStatus === "too_short" ? "text-red-400" : "text-gray-400"}`}>
            {!canCustomSlug ? t("slugLocked") :
              slugStatus === "available" ? t("slugAvailable") : slugStatus === "taken" ? t("slugTaken") : slugStatus === "too_short" ? t("slugTooShort") : bookletUrl(slugInput || booklet.slug)}
          </p>
        </div>
      </div>

      {showDesignUpgrade && (
        <UpgradeModal
          reason={t("designReason")}
          onClose={() => setShowDesignUpgrade(false)}
        />
      )}

      {showSlugUpgrade && (
        <UpgradeModal
          reason={t("slugReason")}
          onClose={() => setShowSlugUpgrade(false)}
        />
      )}
    </div>
  );
}
