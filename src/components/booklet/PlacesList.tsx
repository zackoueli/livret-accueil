"use client";

import { MapPin, Navigation } from "lucide-react";

export interface Place { name: string; address: string }

/** Lit un champ de type "places" : une ligne par lieu, au format « Nom | Adresse ». */
export function parsePlacesField(raw: string | undefined): Place[] {
  return (raw ?? "").split("\n").map(line => {
    const [name, address] = line.split("|").map(s => s.trim());
    return name ? { name, address: address ?? "" } : null;
  }).filter(Boolean) as Place[];
}

/**
 * Liste de lieux (nom + adresse) avec lien vers Google Maps.
 * Utilisée par tous les designs de livret ; les couleurs s'adaptent au design.
 */
export function PlacesList({ raw, label, accent, labelColor = "#111827", subColor = "#6B7280", sepColor = "#F3F4F6", style }: {
  raw: string | undefined;
  label?: string;
  accent: string;
  labelColor?: string;
  subColor?: string;
  sepColor?: string;
  style?: React.CSSProperties;
}) {
  const places = parsePlacesField(raw);
  if (!places.length) return null;
  return (
    <div style={style}>
      {label && (
        <p style={{ margin: "0 0 6px", fontSize: 11, fontWeight: 700, color: subColor, textTransform: "uppercase", letterSpacing: 0.7 }}>{label}</p>
      )}
      {places.map((p, i) => {
        const query = encodeURIComponent(p.address ? `${p.name}, ${p.address}` : p.name);
        return (
          <a key={i} href={`https://www.google.com/maps/search/?api=1&query=${query}`} target="_blank" rel="noopener noreferrer"
            style={{ display: "flex", alignItems: "center", gap: 12, padding: "11px 0", borderBottom: i < places.length - 1 ? `1px solid ${sepColor}` : "none", textDecoration: "none" }}>
            <MapPin size={17} color={accent} style={{ flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: labelColor, lineHeight: 1.4 }}>{p.name}</p>
              {p.address && <p style={{ margin: "2px 0 0", fontSize: 12.5, color: subColor, lineHeight: 1.4 }}>{p.address}</p>}
            </div>
            <Navigation size={15} color={accent} style={{ flexShrink: 0, opacity: 0.8 }} />
          </a>
        );
      })}
    </div>
  );
}
