"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import L from "leaflet";
import { MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { FocoSemRolar } from "@/components/mapa/foco-sem-rolar";
import { agrupar, MESMO_LUGAR_PX, RAIO_GRUPO_PX, ZOOM_SEM_GRUPOS } from "@/lib/mapa/agrupar";
import { escalaCalor } from "@/lib/ui/tokens";
import { pintarCalor } from "@/lib/mapa/escala-calor";
import type { LocalNoMapa } from "@/lib/relatorios-operacional/mapa-server";

const BRASIL: L.LatLngTuple = [-14.2, -51.9];
const RAIO_PX = 46;

/**
 * As manchas de calor: uma por local, do azul (poucas atividades) ao vermelho (muitas); as próximas se somam. Um canvas
 * por cima do mapa, refeito quando ele para de se mover.
 */
function Manchas({ locais }: { locais: LocalNoMapa[] }) {
  const mapa = useMap();
  useEffect(() => {
    const canvas = L.DomUtil.create("canvas", "leaflet-zoom-hide") as HTMLCanvasElement;
    canvas.style.pointerEvents = "none";
    canvas.dataset.manchas = String(locais.length);
    mapa.getPanes().overlayPane.appendChild(canvas);
    const maior = Math.max(1, ...locais.map((l) => l.quantas));
    const desenhar = () => {
      const { x: w, y: h } = mapa.getSize();
      if (!w || !h) return;
      const dpr = 1; // a mancha é borrada: a resolução da tela só custaria tempo
      L.DomUtil.setPosition(canvas, mapa.containerPointToLayerPoint([0, 0]));
      canvas.width = w * dpr; canvas.height = h * dpr;
      canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
      const g = canvas.getContext("2d", { willReadFrequently: true });
      if (!g) return;
      g.scale(dpr, dpr);
      for (const l of locais) {
        const p = mapa.latLngToContainerPoint([l.lat, l.lng]);
        if (p.x < -RAIO_PX || p.y < -RAIO_PX || p.x > w + RAIO_PX || p.y > h + RAIO_PX) continue;
        // A raiz deixa visível o local com poucas atividades ao lado de um com muitas
        const forca = 0.3 + 0.7 * Math.sqrt(l.quantas / maior);
        const mancha = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, RAIO_PX);
        mancha.addColorStop(0, `rgba(0,0,0,${forca})`);
        mancha.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = mancha;
        g.fillRect(p.x - RAIO_PX, p.y - RAIO_PX, RAIO_PX * 2, RAIO_PX * 2);
      }
      const imagem = g.getImageData(0, 0, canvas.width, canvas.height);
      pintarCalor(imagem.data);
      g.putImageData(imagem, 0, 0);
    };
    desenhar();
    mapa.on("moveend zoomend resize viewreset", desenhar);
    return () => { mapa.off("moveend zoomend resize viewreset", desenhar); canvas.remove(); };
  }, [mapa, locais]);
  return null;
}

const icone = (n: number) => L.divIcon({
  className: "",
  html: `<span data-calor="${n}" class="flex items-center justify-center min-w-[1.75rem] h-7 px-1.5 rounded-full border-2 border-white bg-acento-hover text-white text-xs font-bold tabular-nums shadow-elevated">${n.toLocaleString("pt-BR")}</span>`,
  iconSize: [36, 28], iconAnchor: [18, 14], popupAnchor: [0, -14],
});

/** Os números: os locais próximos juntos. O clique mostra os locais que somam o número, cada um com a lista dele, e o Aproximar */
function Numeros({ locais, hrefDe }: { locais: LocalNoMapa[]; hrefDe: (local: string) => string }) {
  const mapa = useMap();
  const [zoom, setZoom] = useState(() => mapa.getZoom());
  useMapEvents({ zoomend: () => setZoom(mapa.getZoom()) });
  const grupos = useMemo(
    () => agrupar(locais.map((l) => { const p = mapa.project([l.lat, l.lng], zoom); return { item: l, x: p.x, y: p.y }; }), zoom >= ZOOM_SEM_GRUPOS ? MESMO_LUGAR_PX : RAIO_GRUPO_PX),
    [locais, mapa, zoom],
  );
  // Sempre ao menos um nível: o clique nunca fica sem efeito
  const aproximar = (l: L.LatLngBounds) => {
    mapa.closePopup();
    mapa.setView(l.getCenter(), Math.min(ZOOM_SEM_GRUPOS, Math.max(zoom + 1, mapa.getBoundsZoom(l, false, L.point(64, 64)))));
  };
  return (
    <>
      {grupos.map(({ itens }) => {
        const n = itens.reduce((s, l) => s + l.quantas, 0);
        const limites = L.latLngBounds(itens.map((l) => [l.lat, l.lng] as L.LatLngTuple));
        const separa = itens.length > 1 && zoom < ZOOM_SEM_GRUPOS && limites.getNorthEast().distanceTo(limites.getSouthWest()) >= 1;
        const nome = itens.length === 1 ? `${itens[0].cliente}, ${itens[0].local}` : `${itens.length} locais`;
        return (
          <Marker key={itens.map((l) => l.id).join(",")} position={limites.getCenter()} icon={icone(n)} title={`${nome}: ${n.toLocaleString("pt-BR")}`} alt={`${nome}: ${n}`}>
            <Popup autoPanPaddingTopLeft={[56, 12]} autoPanPaddingBottomRight={[12, 12]}>
              <ul className="max-h-60 overflow-y-auto space-y-1.5 pr-1" data-balao-locais>
                {itens.map((l) => (
                  <li key={l.id}>
                    <span className="block font-semibold text-ink">{l.cliente}</span>
                    <span className="block text-xs text-ink-muted">{[l.local, l.cidade].filter(Boolean).join(" · ")}</span>
                    <Link href={hrefDe(l.id)} prefetch={false} className="text-acento font-semibold hover:underline">{l.quantas === 1 ? "1 atividade" : `${l.quantas.toLocaleString("pt-BR")} atividades`}</Link>
                  </li>
                ))}
              </ul>
              {separa && (
                <button type="button" onClick={() => aproximar(limites)} className="mt-2 w-full rounded-lg border border-surface-border px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-alt" data-aproximar>Aproximar</button>
              )}
            </Popup>
          </Marker>
        );
      })}
    </>
  );
}

function Enquadrar({ locais, tamanho }: { locais: LocalNoMapa[]; tamanho: number }) {
  const mapa = useMap();
  useEffect(() => { mapa.invalidateSize(); }, [mapa, tamanho]);
  useEffect(() => {
    if (locais.length) mapa.fitBounds(L.latLngBounds(locais.map((l) => [l.lat, l.lng] as L.LatLngTuple)), { padding: [48, 48], maxZoom: 14, animate: false });
    else mapa.setView(BRASIL, 4, { animate: false });
  }, [mapa, locais]);
  return null;
}

export function MapaCalor({ locais, hrefDe, tamanho }: { locais: LocalNoMapa[]; hrefDe: (local: string) => string; /** Muda quando a área muda (tela cheia) */ tamanho: number }) {
  return (
    <>
    <div className="absolute bottom-3 left-3 z-[1000] rounded-lg bg-white/95 border border-surface-border px-2.5 py-1.5 text-xs text-ink-muted shadow-sm" data-legenda-calor>
      <span className="block">Atividades</span>
      <span className="block h-2 w-32 my-1 rounded-sm" style={{ background: `linear-gradient(to right, ${escalaCalor.join(", ")})` }} aria-hidden />
      <span className="flex justify-between"><span>Menos</span><span>Mais</span></span>
    </div>
    <MapContainer center={BRASIL} zoom={4} scrollWheelZoom className="h-full w-full [&_.leaflet-tile-pane]:[filter:saturate(0.4)_brightness(1.05)]" data-mapa-leaflet>
      <FocoSemRolar />
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <Manchas locais={locais} />
      <Numeros locais={locais} hrefDe={hrefDe} />
      {/* Por último: as manchas e os números já ouvem o mapa quando ele se enquadra */}
      <Enquadrar locais={locais} tamanho={tamanho} />
    </MapContainer>
    </>
  );
}
