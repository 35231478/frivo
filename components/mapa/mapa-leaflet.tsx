"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { MapContainer, Marker, Polyline, Popup, TileLayer, ZoomControl, useMap, useMapEvents } from "react-leaflet";
import { CartaoAtividade, CartaoPosicao } from "@/components/mapa/cartao-posicao";
import { FocoSemRolar } from "@/components/mapa/foco-sem-rolar";
import { iniciais } from "@/lib/utils";
import { frescor, vistoAs, type Frescor, type PosicaoNoMapa, type TecnicoNoMapa } from "@/lib/tecnico/posicao";
import { acento, status } from "@/lib/ui/tokens";
import { ROTULO_ATRASO, type Atraso } from "@/lib/operacao/atraso-do-dia";
import { COR_SITUACAO } from "@/lib/operacao/situacao";
import { MESMO_LUGAR_PX, RAIO_GRUPO_PX, ZOOM_SEM_GRUPOS, agrupar } from "@/lib/mapa/agrupar";
import type { AtividadeDoDia } from "@/lib/operacao/atividades-do-dia-server";

export type TecnicoComPosicao = TecnicoNoMapa & { posicao: PosicaoNoMapa };
/** A atividade do dia com o endereço no mapa (a unidade da OS com coordenadas) */
export type AtividadeNoMapa = AtividadeDoDia & { lat: number; lng: number; atraso?: Atraso | null; /** Com a rota de alguém no mapa: a ordem da parada */ ordem?: number | null };
/** A rota do dia de uma pessoa: o que já fez e a ordem do que falta (linhas retas entre os pontos) */
export interface RotaNoMapa { colaboradorId: string; feitas: L.LatLngTuple[]; faltam: L.LatLngTuple[] }

/** O endereço da empresa: um pino fixo, fora dos grupos e do enquadramento */
export interface EmpresaNoMapa { nome: string; lat: number; lng: number }

/** Sem nenhum marcador, o mapa abre no Brasil inteiro */
const BRASIL: L.LatLngTuple = [-14.2, -51.9];

/** O marcador do técnico muda com a idade da posição: cheio (atual), contorno (recente), cinza e apagado (antiga) */
const VISUAL: Record<Frescor, string> = {
  atual: "bg-acento text-white border-white",
  recente: "bg-white text-acento-hover border-acento",
  antiga: "bg-surface-linha text-ink-muted border-ink-subtle opacity-70",
};

/**
 * O ícone igual é o MESMO objeto: o Leaflet refaz o marcador no HTML a cada ícone novo, e com o relógio andando a cada 30 s
 * seriam todos os marcadores, o dia inteiro.
 */
const icones = new Map<string, L.DivIcon>();
function icone(o: L.DivIconOptions & { html: string }): L.DivIcon {
  const pronto = icones.get(o.html);
  if (pronto) return pronto;
  if (icones.size >= 500) icones.clear();
  const novo = L.divIcon(o);
  icones.set(o.html, novo);
  return novo;
}

const escapar = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

/** A foto do técnico na posição atual (sem foto, as iniciais); a borda diz a idade da posição */
function conteudoTecnico(nome: string, foto: string | null | undefined): string {
  return foto
    ? `<img src="${escapar(foto)}" alt="" class="w-full h-full object-cover rounded-full" />`
    : escapar(iniciais(nome));
}

function iconeTecnico(nome: string, foto: string | null | undefined, idade: Frescor, selecionado: boolean): L.DivIcon {
  const anel = selecionado ? " ring-4 ring-acento/30" : "";
  return icone({
    className: "",
    html: `<span data-marcador="${idade}" data-foto="${foto ? "1" : "0"}" class="flex items-center justify-center w-10 h-10 rounded-full border-2 overflow-hidden text-xs font-bold shadow-elevated ${VISUAL[idade]}${anel}">${conteudoTecnico(nome, foto)}</span>`,
    iconSize: [40, 40], iconAnchor: [20, 20], popupAnchor: [0, -22],
  });
}

/** O pino da atividade, na cor da situação (as mesmas da Linha do tempo) */
function iconeAtividade(a: AtividadeNoMapa): L.DivIcon {
  const c = COR_SITUACAO[a.situacao];
  // Atrasada (a mesma regra da lista de Atividades): o contorno vermelho por fora, sem trocar a cor da situação
  const anel = a.atraso ? `box-shadow:0 0 0 3px ${status.atrasado.DEFAULT},0 1px 6px rgba(26,34,48,.45)` : "box-shadow:0 1px 4px rgba(26,34,48,.35)";
  const borda = a.situacao === "PENDENTE" ? `2px dashed ${c.borda}` : "2px solid #fff";
  return icone({
    className: "",
    html: `<span data-pino-atividade="${a.situacao}" data-atraso="${a.atraso ?? ""}" style="width:22px;height:22px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);display:flex;align-items:center;justify-content:center;background:${c.fundo};border:${borda};${anel}">${a.ordem ? `<b data-ordem="${a.ordem}" style="transform:rotate(45deg);font-size:11px;line-height:1;color:${c.texto}">${a.ordem}</b>` : ""}</span>`,
    iconSize: [22, 22], iconAnchor: [11, 27], popupAnchor: [0, -26],
  });
}

/** O grupo: o número de itens; com técnico dentro, a foto do primeiro com o número ao lado (como no Field) */
function iconeGrupo(atrasadas: number, total: number, tecnico: TecnicoComPosicao | null, foto: string | null | undefined, agora: number): L.DivIcon {
  const antiga = !!tecnico && frescor(tecnico.posicao.registradoEm, agora) === "antiga";
  const cor = atrasadas ? "bg-atrasado" : "bg-ok";
  const numero = `<span class="absolute -bottom-1 -right-1 min-w-[1.25rem] h-5 px-1 rounded-full ${cor} text-white text-[11px] font-bold flex items-center justify-center border-2 border-white">${total}</span>`;
  const html = tecnico
    ? `<span data-grupo="${total}" data-grupo-antiga="${antiga ? "1" : "0"}" class="relative flex items-center justify-center w-11 h-11 rounded-full border-2 ${antiga ? VISUAL.antiga : VISUAL.atual} text-xs font-bold shadow-elevated"><span class="w-full h-full rounded-full overflow-hidden flex items-center justify-center">${conteudoTecnico(tecnico.nome, foto)}</span>${numero}</span>`
    : `<span data-grupo="${total}" data-grupo-atrasadas="${atrasadas}" class="flex items-center justify-center w-10 h-10 rounded-full border-4 border-white/70 ${cor} text-white text-sm font-bold shadow-elevated">${total}</span>`;
  return icone({ className: "", html, iconSize: [44, 44], iconAnchor: [22, 22] });
}

/** O pino da empresa (o prédio, escuro), como na legenda */
const TRACOS_DO_PREDIO = ["M9 22v-4h6v4", "M8 6h.01M16 6h.01M12 6h.01", "M12 10h.01M12 14h.01", "M16 10h.01M16 14h.01", "M8 10h.01M8 14h.01"];
const iconeEmpresa = () => icone({
  className: "",
  html: [
    `<span data-pino-empresa class="flex items-center justify-center w-8 h-8 rounded-lg border-2 border-white bg-ink text-white shadow-elevated">`,
    `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" `, `stroke="currentColor" stroke-width="2" aria-hidden="true">`,
    `<rect width="16" height="20" x="4" y="2" rx="2"/>`, ...TRACOS_DO_PREDIO.map((d) => `<path d="${d}"/>`), `</svg></span>`,
  ].join(""),
  iconSize: [32, 32], iconAnchor: [16, 16], popupAnchor: [0, -18],
});

/** A folga do cartão até a borda do mapa e as margens de dentro dele (leaflet.css) */
const FOLGA_CARTAO = 12, MARGENS_CARTAO = 47;
/** O cartão do pino cabe na largura do mapa: no celular, os 300 px do Leaflet mais as margens passavam da borda e cortavam */
export function cartaoNaLargura(larguraMapa: number) {
  const maxWidth = Math.min(300, larguraMapa - 2 * FOLGA_CARTAO - MARGENS_CARTAO);
  return { maxWidth, autoPanPaddingTopLeft: [maxWidth < 300 ? FOLGA_CARTAO : 56, 12] as L.PointTuple, autoPanPaddingBottomRight: [FOLGA_CARTAO, 12] as L.PointTuple };
}

type Item = { tipo: "tecnico"; id: string; lat: number; lng: number; t: TecnicoComPosicao } | { tipo: "atividade"; id: string; lat: number; lng: number; a: AtividadeNoMapa };

/** Enquadra todos os marcadores (na chegada dos dados e a cada pedido) e leva ao técnico escolhido */
function Enquadramento({ itens, selecionado, enquadrar, tamanho, marcadores, foraDaCidade }: {
  /** O ponto na cidade errada não puxa o mapa para longe */ foraDaCidade?: Record<string, unknown>;
  itens: Item[]; selecionado: string | null; enquadrar: number; tamanho: number; marcadores: React.MutableRefObject<Map<string, L.Marker>>;
}) {
  const mapa = useMap();
  const tem = itens.length > 0;
  const pontos = useRef(itens);
  pontos.current = itens;
  const foraRef = useRef(foraDaCidade);
  foraRef.current = foraDaCidade;
  useEffect(() => { mapa.invalidateSize(); }, [mapa, tamanho]);
  useEffect(() => {
    // O cartão aberto empurraria o mapa para caber, e a rota ou os pinos sairiam da tela
    mapa.closePopup();
    const certos = pontos.current.filter((i) => !foraRef.current?.[i.id]), p = certos.length ? certos : pontos.current;
    if (!p.length) { mapa.setView(BRASIL, 4); return; }
    mapa.fitBounds(L.latLngBounds(p.map((t) => [t.lat, t.lng] as L.LatLngTuple)), { padding: [48, 48], maxZoom: 15 });
  }, [mapa, enquadrar, tem]);
  useEffect(() => {
    const t = selecionado ? pontos.current.find((x) => x.tipo === "tecnico" && x.id === selecionado) : null;
    if (!t) return;
    const zoom = Math.max(mapa.getZoom(), 15);
    // O marcador fica um pouco abaixo do centro: sobra espaço em cima para o cartão (mapa baixo no celular)
    const centro = mapa.unproject(mapa.project([t.lat, t.lng], zoom).subtract([0, mapa.getSize().y * 0.22]), zoom);
    // O cartão abre quando o mapa chega: assim o Leaflet o encaixa na área visível
    // só com o marcador no mapa: o que acabou de entrar num grupo (ou saiu com a tela) não tem onde abrir o cartão e o
    // Leaflet quebrava no ajuste da posição (varredura 22/12, /mapa no celular)
    const abrir = () => { const m = marcadores.current.get(t.id); if (m && mapa.hasLayer(m) && !m.isPopupOpen()) m.openPopup(); };
    mapa.flyTo(centro, zoom, { duration: 0.6 });
    mapa.once("moveend", abrir);
    // Garantia: se o movimento foi interrompido (outro toque, o cartão anterior fechando), abre assim mesmo
    const garantia = setTimeout(abrir, 900);
    return () => { mapa.off("moveend", abrir); clearTimeout(garantia); };
  }, [mapa, selecionado, marcadores]);
  return null;
}

/** Os marcadores, agrupados por região no zoom atual (o técnico escolhido fica sempre fora do grupo) */
function Camada({ itens, agora, selecionado, fotos, nomes, onSelecionar, marcadores, comRota }: {
  comRota: boolean; itens: Item[]; agora: number; selecionado: string | null; fotos: Record<string, string | null>; nomes: Record<string, string>;
  onSelecionar: (id: string | null) => void; marcadores: React.MutableRefObject<Map<string, L.Marker>>;
}) {
  const mapa = useMap();
  const [zoom, setZoom] = useState(() => mapa.getZoom());
  const cartao = cartaoNaLargura(mapa.getSize().x);
  useMapEvents({ zoomend: () => setZoom(mapa.getZoom()) });
  const grupos = useMemo(() => {
    const soltos = itens.filter((i) => i.tipo === "tecnico" && i.id === selecionado);
    const agrupaveis = itens.filter((i) => !soltos.includes(i));
    // De perto (zoom 16 em diante) só se juntam os que estão no mesmo lugar: senão um pino escondia o outro
    const raio = comRota || zoom >= ZOOM_SEM_GRUPOS ? MESMO_LUGAR_PX : RAIO_GRUPO_PX;
    const g = agrupar(agrupaveis.map((i) => { const p = mapa.project([i.lat, i.lng], zoom); return { item: i, x: p.x, y: p.y }; }), raio);
    return [...soltos.map((i) => ({ itens: [i] })), ...g];
  }, [itens, selecionado, mapa, zoom, comRota]);

  return (
    <>
      {grupos.map((g) => {
        if (g.itens.length > 1) {
          // A cara do grupo é a de quem foi visto por último: a posição antiga não esconde a de agora
          const tecnico = g.itens.flatMap((i) => (i.tipo === "tecnico" ? [i.t] : [])).sort((x, y) => Date.parse(y.posicao.registradoEm) - Date.parse(x.posicao.registradoEm))[0] ?? null;
          const atrasadas = g.itens.filter((i) => i.tipo === "atividade" && i.a.atraso).length;
          const limites = L.latLngBounds(g.itens.map((i) => [i.lat, i.lng] as L.LatLngTuple));
          const chave = `g:${g.itens.map((i) => i.id).sort().join(",")}`;
          // No mesmo lugar (ou já de perto), aproximar não separa: o clique abre a lista do que está ali
          const noMesmoLugar = zoom >= ZOOM_SEM_GRUPOS || limites.getNorthEast().distanceTo(limites.getSouthWest()) < 1;
          if (noMesmoLugar) {
            return (
              <Marker key={chave} position={limites.getCenter()} icon={iconeGrupo(atrasadas, g.itens.length, tecnico, tecnico ? fotos[tecnico.id] : null, agora)}
                title={`${g.itens.length} no mesmo lugar${atrasadas ? `, ${atrasadas} em atraso` : ""}: clique para ver`} alt={`${g.itens.length} itens`} zIndexOffset={300}>
                <Popup {...cartao}>
                  <div data-lista-do-lugar className="max-h-72 overflow-y-auto space-y-3 pr-1">
                    {g.itens.map((i) => (
                      <div key={i.id} className="border-b border-surface-border last:border-0 pb-2 last:pb-0">
                        {i.tipo === "tecnico"
                          ? <CartaoPosicao nome={i.t.nome} os={i.t.os} posicao={i.t.posicao} agora={agora} />
                          : <CartaoAtividade atividade={i.a} nomes={nomes} />}
                      </div>
                    ))}
                  </div>
                </Popup>
              </Marker>
            );
          }
          return (
            <Marker key={chave} position={limites.getCenter()} icon={iconeGrupo(atrasadas, g.itens.length, tecnico, tecnico ? fotos[tecnico.id] : null, agora)}
              title={`${g.itens.length} no mapa${atrasadas ? `, ${atrasadas} em atraso` : ""}: clique para aproximar`} alt={`${g.itens.length} itens`} zIndexOffset={300}
              eventHandlers={{ click: () => mapa.fitBounds(limites, { padding: [64, 64], maxZoom: ZOOM_SEM_GRUPOS }) }} />
          );
        }
        const i = g.itens[0];
        if (i.tipo === "tecnico") {
          const t = i.t;
          const idade = frescor(t.posicao.registradoEm, agora);
          return (
            <Marker key={`t:${t.id}`} position={[i.lat, i.lng]} icon={iconeTecnico(t.nome, fotos[t.id], idade, selecionado === t.id)} title={`${t.nome} · ${vistoAs(t.posicao.registradoEm, agora)}`} alt={t.nome}
              zIndexOffset={idade === "antiga" ? -500 : selecionado === t.id ? 500 : 200}
              ref={(m) => { if (m) marcadores.current.set(t.id, m); else marcadores.current.delete(t.id); }}
              eventHandlers={{ click: () => onSelecionar(t.id) }}>
              <Popup {...cartao}><CartaoPosicao nome={t.nome} os={t.os} posicao={t.posicao} agora={agora} /></Popup>
            </Marker>
          );
        }
        const a = i.a;
        return (
          <Marker key={`a:${a.id}`} position={[i.lat, i.lng]} icon={iconeAtividade(a)} title={`${a.numero} · ${a.cliente}${a.atraso ? ` · ${ROTULO_ATRASO[a.atraso]}` : ""}`} alt={`${a.numero} · ${a.cliente}`}>
            <Popup {...cartao}><CartaoAtividade atividade={a} nomes={nomes} /></Popup>
          </Marker>
        );
      })}
    </>
  );
}

/**
 * O mapa (Leaflet + OpenStreetMap: sem chave de API e sem custo). Um marcador por técnico, na última posição
 * conhecida (com a foto), e um pino por atividade do dia no endereço do cliente, na cor da situação; perto um do
 * outro, viram um grupo com o número. Recebe só dados — a mesma tela serve quando as posições passarem a chegar do
 * app nativo, em segundo plano: muda a frequência com que `tecnicos` é atualizado, não o mapa.
 */
export function MapaLeaflet({ tecnicos, atividades = [], fotos = {}, nomes = {}, agora, selecionado, enquadrar, tamanho = 0, onSelecionar, empresa = null, rota = null, foraDaCidade }: {
  rota?: RotaNoMapa | null;
  /** As atividades com o ponto fora da cidade do cadastro */ foraDaCidade?: Record<string, unknown>;
  empresa?: EmpresaNoMapa | null;
  tecnicos: TecnicoComPosicao[]; atividades?: AtividadeNoMapa[]; fotos?: Record<string, string | null>; nomes?: Record<string, string>; agora: number; selecionado: string | null;
  /** Muda quando alguém pede "Enquadrar todos" */ enquadrar: number;
  /** Muda quando a área do mapa muda de tamanho (tela cheia) */ tamanho?: number;
  onSelecionar: (id: string | null) => void;
}) {
  const marcadores = useRef(new Map<string, L.Marker>());
  const itens = useMemo<Item[]>(() => [
    ...tecnicos.map((t) => ({ tipo: "tecnico" as const, id: t.id, lat: t.posicao.lat, lng: t.posicao.lng, t })),
    ...atividades.map((a) => ({ tipo: "atividade" as const, id: a.id, lat: a.lat, lng: a.lng, a })),
  ], [tecnicos, atividades]);
  const centro = useMemo<L.LatLngTuple>(() => (itens[0] ? [itens[0].lat, itens[0].lng] : empresa ? [empresa.lat, empresa.lng] : BRASIL), []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <MapContainer center={centro} zoom={itens.length ? 13 : 4} scrollWheelZoom zoomControl={false} className="h-full w-full" data-mapa-leaflet>
      <FocoSemRolar />
      {/* O zoom embaixo à direita, como no Field */}
      <ZoomControl position="bottomright" zoomInTitle="Aproximar" zoomOutTitle="Afastar" />
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <Enquadramento foraDaCidade={foraDaCidade} itens={itens} selecionado={selecionado} enquadrar={enquadrar} tamanho={tamanho} marcadores={marcadores} />
      {empresa && <Marker position={[empresa.lat, empresa.lng]} icon={iconeEmpresa()} title={empresa.nome} alt={`Empresa: ${empresa.nome}`} zIndexOffset={-200}><Popup>{empresa.nome}</Popup></Marker>}
      {rota && rota.feitas.length > 1 && <Polyline positions={rota.feitas} pathOptions={{ color: status.previsto.DEFAULT, weight: 3, opacity: 0.6 }} />}
      {rota && rota.faltam.length > 1 && <Polyline positions={rota.faltam} pathOptions={{ color: acento.DEFAULT, weight: 4, opacity: 0.9, dashArray: "8 8" }} />}
      <Camada comRota={!!rota} itens={itens} agora={agora} selecionado={selecionado} fotos={fotos} nomes={nomes} onSelecionar={onSelecionar} marcadores={marcadores} />
    </MapContainer>
  );
}
