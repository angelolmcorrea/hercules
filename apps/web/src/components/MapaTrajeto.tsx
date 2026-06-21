import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { CorridaPonto } from "@hercules/shared";
import { paceEntrePontos, corDoPace } from "@hercules/shared";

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

    const todas: L.LatLngTuple[] = pontos.map((p) => [p.lat, p.lng]);

    for (let i = 1; i < pontos.length; i++) {
      const a = pontos[i - 1]!;
      const b = pontos[i]!;
      if (a.segmento !== b.segmento) continue;
      const pace = paceEntrePontos(a, b);
      const cor = pace != null ? corDoPace(pace) : "#94a3b8";
      L.polyline([[a.lat, a.lng], [b.lat, b.lng]], { color: cor, weight: 5, opacity: 0.9 }).addTo(camadas);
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
