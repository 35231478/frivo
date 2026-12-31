"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { ExternalLink, MapPinOff } from "lucide-react";
import { buscarEndereco, textoSemPosicao, type SemPosicaoNoMapa } from "@/lib/geocode";

const MapContainer = dynamic(
  () => import("react-leaflet").then((m) => m.MapContainer),
  { ssr: false }
);
const FocoSemRolar = dynamic(
  () => import("@/components/mapa/foco-sem-rolar").then((m) => m.FocoSemRolar),
  { ssr: false }
);
const TileLayer = dynamic(
  () => import("react-leaflet").then((m) => m.TileLayer),
  { ssr: false }
);
const Marker = dynamic(
  () => import("react-leaflet").then((m) => m.Marker),
  { ssr: false }
);
const Popup = dynamic(
  () => import("react-leaflet").then((m) => m.Popup),
  { ssr: false }
);

interface MapaEnderecoProps {
  logradouro?: string;
  numero?: string;
  cidade?: string;
  estado?: string;
  /** A posição que o cadastro já tem: é ela que aparece, sem consulta. No formulário, quem consulta é o useAutoGeocode. */
  posicao?: { lat?: number | null; lng?: number | null };
  /** Por que o endereço ficou sem posição (do useAutoGeocode) */
  problema?: SemPosicaoNoMapa | null;
}

interface Coords {
  lat: number;
  lng: number;
}

function googleMapsUrl(coords: Coords): string {
  return `https://www.google.com/maps/search/?api=1&query=${coords.lat},${coords.lng}`;
}

export function MapaEndereco(props: MapaEnderecoProps) {
  const [achada, setAchada] = useState<Coords | null>(null);
  const [semResposta, setSemResposta] = useState<SemPosicaoNoMapa | null>(null);
  const [loading, setLoading] = useState(false);
  const [leafletReady, setLeafletReady] = useState(false);
  const [icon, setIcon] = useState<any>(null);

  const temEndereco = !!(props.logradouro && props.cidade && props.estado);
  const { logradouro, numero, cidade, estado } = props;
  const doFormulario = !!props.posicao;
  const { lat, lng } = props.posicao ?? {};
  const coords = typeof lat === "number" && typeof lng === "number" ? { lat, lng } : doFormulario ? null : achada;
  const problema = props.problema ?? semResposta;

  useEffect(() => {
    import("leaflet").then((L) => {
      // Fix default marker icons for webpack/next.js
      delete (L.Icon.Default.prototype as any)._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
        iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
        shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
      });
      setIcon(new L.Icon.Default());
      setLeafletReady(true);
    });
  }, []);

  const consultar = !doFormulario && temEndereco;
  useEffect(() => {
    if (!consultar) return;
    let vale = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      const r = await buscarEndereco({ logradouro: logradouro!, numero, cidade: cidade!, estado: estado! });
      if (!vale) return;
      setAchada(r.status === "ACHOU" ? r : null); setSemResposta(r.status === "ACHOU" ? null : r); setLoading(false);
    }, 800);
    return () => { vale = false; clearTimeout(timer); };
  }, [consultar, logradouro, numero, cidade, estado]);

  if (!temEndereco) return null;

  if (loading) {
    return (
      <div className="h-[200px] rounded-lg bg-surface-linha flex items-center justify-center">
        <span className="text-xs text-ink-muted">Carregando mapa…</span>
      </div>
    );
  }

  if (!coords && problema) {
    return (
      <p className="flex items-start gap-1.5 text-xs text-atrasado-texto" role="status" data-endereco-sem-posicao={problema.status}>
        <MapPinOff className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden /> {textoSemPosicao(problema)}
      </p>
    );
  }
  if (!coords || !leafletReady || !icon) return null;

  return (
    <>
      <link
        rel="stylesheet"
        href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"
        crossOrigin=""
      />
      <div className="rounded-lg overflow-hidden border border-surface-border">
        <MapContainer
          center={[coords.lat, coords.lng]}
          zoom={16}
          style={{ height: "200px", width: "100%" }}
          scrollWheelZoom={false}
          key={`${coords.lat}-${coords.lng}`}
        >
          <FocoSemRolar />
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <Marker position={[coords.lat, coords.lng]} icon={icon}>
            <Popup>
              <div className="text-xs space-y-1">
                <p className="font-medium">{props.logradouro}{props.numero ? `, ${props.numero}` : ""}</p>
                <p className="text-ink-muted">{props.cidade} — {props.estado}</p>
                <a
                  href={googleMapsUrl(coords)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-acento hover:underline mt-1"
                >
                  <ExternalLink className="w-3 h-3" />
                  Abrir no Google Maps
                </a>
              </div>
            </Popup>
          </Marker>
        </MapContainer>
      </div>
    </>
  );
}
