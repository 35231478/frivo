"use client";

import "leaflet/dist/leaflet.css";
import { useEffect } from "react";
import Link from "next/link";
import L from "leaflet";
import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import { FocoSemRolar } from "@/components/mapa/foco-sem-rolar";
import type { PontoCliente } from "@/lib/clientes/mapa";

const BRASIL: L.LatLngTuple = [-14.2, -51.9];

const icone = (principal: boolean) => L.divIcon({
  className: "",
  html: `<span data-marcador-cliente class="block w-4 h-4 rounded-full border-2 border-white shadow-elevated ${principal ? "bg-acento" : "bg-primary-300"}"></span>`,
  iconSize: [16, 16], iconAnchor: [8, 8], popupAnchor: [0, -10],
});

/** Enquadra todos os locais quando os pontos chegam */
function Enquadrar({ pontos }: { pontos: PontoCliente[] }) {
  const mapa = useMap();
  useEffect(() => {
    if (!pontos.length) { mapa.setView(BRASIL, 4); return; }
    mapa.fitBounds(L.latLngBounds(pontos.map((p) => [p.lat, p.lng] as L.LatLngTuple)), { padding: [40, 40], maxZoom: 15 });
  }, [mapa, pontos]);
  return null;
}

/** Os locais dos clientes da lista no mapa; o cartão de cada um leva ao cliente */
export function MapaClientesLeaflet({ pontos }: { pontos: PontoCliente[] }) {
  return (
    <MapContainer center={BRASIL} zoom={4} className="w-full h-full" scrollWheelZoom>
      <FocoSemRolar />
      <TileLayer attribution="&copy; OpenStreetMap" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <Enquadrar pontos={pontos} />
      {pontos.map((p) => (
        <Marker key={`${p.clienteId}:${p.local}:${p.lat}:${p.lng}`} position={[p.lat, p.lng]} icon={icone(p.principal)}>
          <Popup>
            <div className="space-y-0.5 text-sm">
              <Link href={`/clientes/${p.clienteId}`} className="font-semibold text-primary-700 hover:underline">{p.cliente}</Link>
              <p className="text-ink">{p.local}{p.principal ? " (Principal)" : ""}</p>
              {p.endereco && <p className="text-xs text-ink-muted">{p.endereco}</p>}
            </div>
          </Popup>
        </Marker>
      ))}
    </MapContainer>
  );
}
