import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { CorridaPonto } from "@hercules/shared";

// Desenha o trajeto da corrida sobre o mapa (OpenStreetMap). Uma polyline por
// segmento — gaps de tela bloqueada NÃO viram linha reta. Marcadores de início/fim
// usam CircleMarker (sem imagem), evitando o bug de ícone do Leaflet no bundler.
export function MapaTrajeto({ pontos, seguir = false }: { pontos: CorridaPonto[]; seguir?: boolean }) {
  const elRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const camadasRef = useRef<L.LayerGroup | null>(null);
  const enquadrouRef = useRef(false);

  useEffect(() => {
    if (!elRef.current || mapRef.current) return;
    const map = L.map(elRef.current, { zoomControl: false, attributionControl: true }).setView([-14.235, -51.925], 4);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap",
    }).addTo(map);
    camadasRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    setTimeout(() => map.invalidateSize(), 0);
    return () => {
      map.remove();
      mapRef.current = null;
      camadasRef.current = null;
      enquadrouRef.current = false;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const camadas = camadasRef.current;
    if (!map || !camadas) return;
    map.invalidateSize();
    camadas.clearLayers();
    if (pontos.length === 0) return;

    const segmentos = new Map<number, L.LatLngTuple[]>();
    for (const p of pontos) {
      const arr = segmentos.get(p.segmento) ?? [];
      arr.push([p.lat, p.lng]);
      segmentos.set(p.segmento, arr);
    }
    const todas: L.LatLngTuple[] = [];
    for (const latlngs of segmentos.values()) {
      if (latlngs.length >= 2) L.polyline(latlngs, { color: "#c2f53b", weight: 5, opacity: 0.9 }).addTo(camadas);
      todas.push(...latlngs);
    }
    const inicio = todas[0];
    const fim = todas[todas.length - 1];
    if (inicio) L.circleMarker(inicio, { radius: 6, color: "#fff", fillColor: "#22c55e", fillOpacity: 1, weight: 2 }).addTo(camadas);
    if (fim && todas.length > 1) L.circleMarker(fim, { radius: 6, color: "#fff", fillColor: "#ef4444", fillOpacity: 1, weight: 2 }).addTo(camadas);

    if (seguir && enquadrouRef.current && fim) {
      map.panTo(fim);
    } else {
      map.fitBounds(L.latLngBounds(todas), { padding: [30, 30], maxZoom: 17 });
      enquadrouRef.current = true;
    }
  }, [pontos, seguir]);

  return <div ref={elRef} className="h-full w-full" />;
}
