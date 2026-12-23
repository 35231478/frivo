"use client";

import { registrarVoltar } from "@/components/ui/camadas";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode, type TouchEvent } from "react";
import { AlertCircle, Camera, Flashlight, FlashlightOff, Images, Loader2, SkipForward, SwitchCamera, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { toqueLeve } from "@/lib/haptico";
import { toast } from "@/components/ui/avisos";
import { useTecnico } from "@/components/tecnico/contexto";
import { BotaoFoto, processarFoto, type MarcaFoto, type OrigemFoto } from "@/components/tecnico/captura";
import { dataOriginalDaFoto } from "@/lib/tecnico/foto-app";
import { fotoTiradaAgora, MSG_SO_CAMERA, podeGaleria, type OndeFoto } from "@/lib/tecnico/camera";
import {
  atalhoAtivo, atalhosDeZoom, DICA_MINIATURA, faixaDeZoom, limitarZoom, MSG_FOTO_APAGADA, recorteDoZoom, ROTULO_APAGAR_FOTO,
  ROTULO_CAMERA_DO_CELULAR, ROTULO_PRONTO, textoZoom, zoomDaPinca, type FaixaZoom,
} from "@/lib/tecnico/zoom-camera";
import { abrirCamera, causaSemCamera, pararCamera } from "@/lib/qr/leitor";
import { TelaCheia } from "@/components/tecnico/tela-cheia";
import { Obturador } from "@/components/tecnico/obturador";
import { anguloDaTela, giroEfetivo, pedirMovimento, quadroEmPe, useGiroDoAparelho } from "@/lib/tecnico/orientacao-foto";
import { jaAvisado } from "@/lib/tecnico/offline/armazenamento";

/**
 * Uma foto da sequência: o que fotografar e para onde ela vai. `varias` (Antes, Depois, Fotos): a câmera fica no
 * passo e tira quantas fotos o técnico quiser, sem voltar à tela a cada uma; ele segue com "Próxima" ou "Concluir".
 * Sem `varias` (a foto pedida de um item), a câmera segue sozinha para o passo seguinte depois de uma foto.
 */
export interface PassoFoto {
  chave: string; rotulo: string;
  /**
   * `origem`: a foto veio da galeria (P-06: onde a galeria vale), com a data em que foi tirada. App de campo, item 3: quem
   * grava pode devolver como desfazer a foto (a miniatura na câmera apaga com um toque); sem isso, a miniatura só mostra.
   */
  onFoto: (dataUrl: string, origem?: OrigemFoto) => void | DesfazerFoto | Promise<void | DesfazerFoto>;
  varias?: boolean;
}
/** Desfaz uma foto guardada (a fila tira a foto do equipamento) */
export type DesfazerFoto = () => void | Promise<void>;

/**
 * T2 (5): o que a câmera faz depois de uma foto guardada — fica no passo (`varias`), segue para o próximo ou fecha
 * (a última foto de uma sequência só de fotos pedidas). Regra pura: a tela só desenha.
 */
export function depoisDaFoto(passos: readonly Pick<PassoFoto, "varias">[], i: number): "fica" | "segue" | "fecha" {
  if (passos[i]?.varias) return "fica";
  return i + 1 >= passos.length ? "fecha" : "segue";
}

/** "1 foto", "3 fotos" (a contagem do passo, em texto) */
export const textoFotos = (n: number) => (n === 1 ? "1 foto" : `${n} fotos`);

/** A câmera ao vivo foi recusada neste aparelho (nesta sessão): as próximas fotos vão direto à câmera do sistema */
const CHAVE_RECUSADA = "frivo:camera-ao-vivo-recusada";
export function cameraAoVivoDisponivel(): boolean {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) return false;
  try { return sessionStorage.getItem(CHAVE_RECUSADA) !== "1"; } catch { return true; }
}
function lembrarRecusa(erro: unknown) {
  const nome = (erro as { name?: string } | null)?.name;
  if (nome !== "NotAllowedError" && nome !== "SecurityError" && nome !== "NotFoundError") return;
  try { sessionStorage.setItem(CHAVE_RECUSADA, "1"); } catch { /* sem armazenamento: pergunta de novo */ }
}

const paraBlob = (canvas: HTMLCanvasElement) => new Promise<Blob>((ok, falha) => canvas.toBlob((b) => (b ? ok(b) : falha(new Error("sem imagem"))), "image/jpeg", 0.92));

/** Uma foto tirada nesta abertura da câmera (a miniatura embaixo) */
interface Tirada { id: number; dataUrl: string; passo: number; desfazer?: DesfazerFoto }

/** As capacidades da trilha de vídeo que a câmera usa (zoom e lanterna não estão nos tipos do DOM) */
type Capacidades = { zoom?: { min?: number; max?: number }; torch?: boolean };
type TrilhaVideo = MediaStreamTrack;
const trilhaDe = (stream: MediaStream | null): TrilhaVideo | null =>
  ((stream?.getVideoTracks?.()[0] ?? stream?.getTracks?.()[0]) as TrilhaVideo | undefined) ?? null;
const distancia = (t: TouchEvent["touches"]) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

/** Zoom digital: o centro do quadro, recortado como a prévia mostra */
function recortar(quadro: HTMLCanvasElement, zoom: number): HTMLCanvasElement {
  if (zoom <= 1) return quadro;
  const r = recorteDoZoom(quadro.width, quadro.height, zoom);
  const c = document.createElement("canvas");
  c.width = r.sw; c.height = r.sh;
  c.getContext("2d")?.drawImage(quadro, r.sx, r.sy, r.sw, r.sh, 0, 0, r.sw, r.sh);
  return c;
}

/**
 * CÂMERA DO APP (app de campo, item 3, Edione 19/12): um jeito só de fotografar. A câmera ao vivo dentro do app, sem a
 * tela "Usar foto" da câmera do sistema, que tira várias fotos seguidas sem sair:
 *  - contador e miniaturas das fotos desta vez (tocar numa miniatura e em "Apagar" tira a foto);
 *  - "Pronto (N)" fecha (as fotos já estão guardadas, uma a uma);
 *  - zoom por pinça com atalhos 1x e 2x (o do aparelho quando ele tem; senão digital, a foto sai recortada como a prévia),
 *    lanterna (onde o aparelho deixa) e troca de câmera;
 *  - "Usar câmera do celular": a câmera nativa (input com capture), com o zoom completo do aparelho. A foto passa pelo
 *    mesmo caminho (`processarFoto`: data, hora e local na marca d'água, como em toda foto do app).
 * Com várias fotos pedidas (itens do checklist), ela segue para a próxima sozinha ("2 de 3") e fecha na última. Se a
 * câmera ao vivo não abrir (bloqueada, sem câmera, navegador antigo), a câmera do sistema assume, sem perder a foto.
 */
export function CameraSequencia({ passos, titulo, marca, onFechar, limite, onde, aoEscolherGaleria, sobreModal }: {
  passos: PassoFoto[]; titulo: string; marca?: MarcaFoto;
  /** P-06: onde é a foto; com a galeria aceita aqui (`podeGaleria`), a câmera mostra o botão da galeria */
  onde: OndeFoto;
  /**
   * P-20: quem abriu a câmera tem o caminho próprio da galeria (o chat: a fila de fotos com a leitura do QR): o atalho
   * entrega os arquivos escolhidos, como vieram, e quem abriu fecha a câmera. Sem isso, a foto da galeria entra no
   * passo, como a da câmera.
   */
  aoEscolherGaleria?: (arquivos: File[]) => void;
  /** P-20: aberta de dentro de um modal (o cupom da despesa): a câmera fica acima dele (a camada da foto em tela cheia) */
  sobreModal?: boolean;
  /** `completou`: a última foto da sequência foi tirada (não fechou no X) */
  onFechar: (completou: boolean) => void;
  /**
   * T2: fotos com limite (as gerais da OS): `usadas` ao abrir a câmera e o `max`. A câmera mostra "12 de 60" e, no
   * limite, para de aceitar e mostra o `aviso`
   */
  limite?: { usadas: number; max: number; aviso: string };
}) {
  const { config } = useTecnico();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [fase, setFase] = useState<"abrindo" | "pronta" | "sem-camera">("abrindo");
  const [motivo, setMotivo] = useState("");
  const [i, setI] = useState(0);
  const [salvando, setSalvando] = useState(false);
  // As fotos desta abertura (contador, miniaturas e "Pronto (N)"); apagar uma tira da conta
  const [tiradas, setTiradas] = useState<Tirada[]>([]);
  const [escolhida, setEscolhida] = useState<number | null>(null);
  const proximoId = useRef(1);
  // Zoom, lanterna e troca de câmera (o que o aparelho deixa)
  const [frente, setFrente] = useState(false);
  const [variasCameras, setVariasCameras] = useState(false);
  const [faixa, setFaixa] = useState<FaixaZoom>(() => faixaDeZoom(null));
  const [zoom, setZoom] = useState(1);
  const [temLanterna, setTemLanterna] = useState(false);
  const [lanterna, setLanterna] = useState(false);
  const pinca = useRef<{ zoom: number; distancia: number } | null>(null);
  // "Usar câmera do celular": a câmera do app solta a câmera enquanto a nativa está aberta (no iPhone, as duas juntas
  // deixam a prévia preta na volta) e reabre depois
  const [pausada, setPausada] = useState(false);
  const inputNativa = useRef<HTMLInputElement>(null);
  const giro = useGiroDoAparelho();
  const passo = passos[Math.min(i, passos.length - 1)];
  const ultimo = i + 1 >= passos.length;
  const total = tiradas.length;
  const noPasso = tiradas.filter((t) => t.passo === i).length;
  const contagem = limite ? limite.usadas + total : 0;
  const cheia = !!limite && contagem >= limite.max;
  const avancar = () => { setI(i + 1); setEscolhida(null); };
  // D15: o voltar do aparelho fecha a câmera (o mesmo que o X: as fotos já tiradas ficam)
  const fecharRef = useRef(onFechar);
  fecharRef.current = onFechar;
  useEffect(() => registrarVoltar({ fechar: () => fecharRef.current(false) }), []);

  useEffect(() => {
    if (pausada) return;
    let cancelado = false;
    let stream: MediaStream | null = null;
    setFase("abrindo");
    (async () => {
      try { stream = await abrirCamera({ alta: true, frente }); } catch (e) {
        if (cancelado) return;
        lembrarRecusa(e); setMotivo(causaSemCamera(e)); setFase("sem-camera"); return;
      }
      if (cancelado) { pararCamera(stream); return; }
      const video = videoRef.current;
      if (!video) { pararCamera(stream); return; }
      streamRef.current = stream;
      video.srcObject = stream;
      video.setAttribute("playsinline", ""); video.muted = true;
      try { await video.play(); } catch { /* o navegador segura o play até carregar */ }
      if (cancelado) return;
      // O que esta câmera oferece: zoom do aparelho (senão o digital) e lanterna
      let cap: Capacidades | undefined;
      try { cap = trilhaDe(stream)?.getCapabilities?.() as Capacidades | undefined; } catch { cap = undefined; }
      setFaixa(faixaDeZoom(cap?.zoom)); setZoom(1);
      setTemLanterna(!!cap?.torch); setLanterna(false);
      setFase("pronta");
      try {
        const aparelhos = await navigator.mediaDevices?.enumerateDevices?.();
        if (!cancelado) setVariasCameras((aparelhos ?? []).filter((d) => d.kind === "videoinput").length > 1);
      } catch { /* sem a lista: sem o botão de troca */ }
    })();
    return () => { cancelado = true; streamRef.current = null; pararCamera(stream); };
  }, [frente, pausada]);

  const aplicarZoom = useCallback((z: number) => {
    const novo = limitarZoom(z, faixa);
    setZoom(novo);
    if (faixa.aparelho) void trilhaDe(streamRef.current)?.applyConstraints?.({ advanced: [{ zoom: novo } as MediaTrackConstraintSet] })?.catch(() => undefined);
  }, [faixa]);

  function trocarLanterna() {
    const liga = !lanterna;
    const t = trilhaDe(streamRef.current);
    if (!t?.applyConstraints) return;
    t.applyConstraints({ advanced: [{ torch: liga } as MediaTrackConstraintSet] }).then(() => setLanterna(liga), () => setTemLanterna(false));
  }

  const galeria = podeGaleria(config, onde);
  const inputGaleria = useRef<HTMLInputElement>(null);

  async function guardar(dataUrl: string, origem?: OrigemFoto) {
    if (cheia) return;
    const desfazer = await passo.onFoto(dataUrl, origem);
    setTiradas((ts) => [...ts, { id: proximoId.current++, dataUrl, passo: i, desfazer: typeof desfazer === "function" ? desfazer : undefined }]);
    const depois = depoisDaFoto(passos, i);
    if (depois === "fecha") onFechar(true);
    else if (depois === "segue") avancar();
  }

  async function apagar(t: Tirada) {
    if (!t.desfazer) return;
    try { await t.desfazer(); } catch { toast("A foto não pôde ser excluída. Tente de novo.", "erro"); return; }
    setTiradas((ts) => ts.filter((x) => x.id !== t.id));
    setEscolhida(null);
    toast(MSG_FOTO_APAGADA);
  }

  async function disparar() {
    const video = videoRef.current;
    if (salvando || cheia || !video || !video.videoWidth) return;
    toqueLeve();
    // Foto em pé: com o celular deitado (app travado em retrato), o quadro sai girado como a foto foi tirada; com zoom
    // digital, sai o centro ampliado (o que a prévia mostra)
    const emPe = quadroEmPe(video, video.videoWidth, video.videoHeight, giroEfetivo(giro.current, anguloDaTela()));
    const quadro = faixa.aparelho ? emPe : recortar(emPe, zoom);
    setSalvando(true);
    try { await guardar(await processarFoto(await paraBlob(quadro), config, marca)); } catch (e) {
      // memória cheia: o aviso de espaço já saiu (um aviso só por problema)
      if (!jaAvisado(e)) toast("A foto não pôde ser guardada. Tire de novo.", "erro");
    } finally { setSalvando(false); }
  }

  /**
   * P-06: fotos escolhidas da galeria, no passo atual (várias só no passo de várias; até o limite, nas fotos gerais).
   * Cada uma passa pelo mesmo caminho da foto da câmera, com a marca d'água na data em que foi tirada.
   */
  async function daGaleria(arquivos: File[]) {
    if (!arquivos.length || salvando) return;
    const vagas = limite ? Math.max(0, limite.max - contagem) : arquivos.length;
    const lote = arquivos.slice(0, passo.varias ? vagas : Math.min(1, vagas));
    if (limite && lote.length < arquivos.length) toast(limite.aviso);
    if (!lote.length) return;
    setSalvando(true);
    try {
      for (const f of lote) {
        const quando = await dataOriginalDaFoto(f);
        await guardar(await processarFoto(f, config, marca, quando), { galeria: { tiradaEm: quando ? quando.toISOString() : null } });
      }
    } catch (e) {
      if (!jaAvisado(e)) toast("Não foi possível ler a foto. Tente de novo.", "erro");
    } finally { setSalvando(false); }
  }

  /** A foto da câmera nativa: tirada agora, o mesmo caminho; arquivo antigo só onde a galeria vale */
  async function daNativa(f: File | undefined) {
    setPausada(false);
    if (!f) return;
    if (!fotoTiradaAgora(f)) {
      if (galeria) await daGaleria([f]); else toast(MSG_SO_CAMERA, "erro");
      return;
    }
    setSalvando(true);
    try { await guardar(await processarFoto(f, config, marca)); } catch (e) {
      if (!jaAvisado(e)) toast("A foto não pôde ser guardada. Tire de novo.", "erro");
    } finally { setSalvando(false); }
  }

  function abrirNativa() {
    if (salvando || cheia) return;
    pararCamera(streamRef.current); streamRef.current = null;
    setPausada(true);
    inputNativa.current?.click();
  }
  // Fechou a câmera nativa sem foto: alguns navegadores avisam ("cancel"); os outros, na volta do foco
  useEffect(() => {
    if (!pausada) return;
    const voltar = () => window.setTimeout(() => setPausada(false), 600);
    window.addEventListener("focus", voltar);
    return () => window.removeEventListener("focus", voltar);
  }, [pausada]);

  function tocar(e: TouchEvent<HTMLDivElement>) {
    if (e.touches.length !== 2 || fase !== "pronta") return;
    if (!pinca.current) pinca.current = { zoom, distancia: distancia(e.touches) };
    else aplicarZoom(zoomDaPinca(pinca.current.zoom, pinca.current.distancia, distancia(e.touches), faixa));
  }

  const escolhidaFoto = tiradas.find((t) => t.id === escolhida) ?? null;
  const atalhos = atalhosDeZoom(faixa);

  return (
    <TelaCheia>
    <div className={cn("fixed inset-0 h-[100dvh] bg-black text-white flex flex-col", sobreModal ? "z-[75]" : "z-[60]")} role="dialog" aria-modal="true" aria-label={`Câmera: ${passo.rotulo}`} data-camera-sequencia data-fase={fase} data-passo={passo.chave}>
      <div className="flex items-center gap-1 pl-1 pr-2 pt-[var(--area-segura-topo)]">
        <button type="button" onClick={() => onFechar(false)} aria-label="Fechar a câmera" data-fechar-camera className="inline-flex items-center justify-center touch-target"><X className="w-6 h-6" /></button>
        <div className="min-w-0 flex-1">
          <p className="text-base font-bold truncate" data-rotulo-passo>{passo.rotulo}</p>
          <p className="text-xs text-white/80 truncate">{titulo}</p>
        </div>
        {limite
          ? <span className="text-sm font-semibold tabular-nums shrink-0 px-1" data-contador-camera>{Math.min(contagem, limite.max)} de {limite.max}</span>
          : passos.length > 1
            ? <span className="text-sm font-semibold tabular-nums shrink-0 px-1" data-contagem-passo>{i + 1} de {passos.length}</span>
            : passo.varias && <span className="text-sm font-semibold tabular-nums shrink-0 px-1" data-fotos-passo role="status">{textoFotos(noPasso)}</span>}
        {temLanterna && (
          <button type="button" onClick={trocarLanterna} aria-label={lanterna ? "Desligar a lanterna" : "Ligar a lanterna"} aria-pressed={lanterna} data-camera-lanterna={lanterna || undefined}
            className={cn("inline-flex items-center justify-center w-11 h-11 rounded-full touch-target", lanterna ? "bg-white text-ink" : "bg-white/15")}>
            {lanterna ? <Flashlight className="w-5 h-5" /> : <FlashlightOff className="w-5 h-5" />}
          </button>
        )}
        {variasCameras && (
          <button type="button" onClick={() => setFrente((f) => !f)} aria-label={frente ? "Usar a câmera de trás" : "Usar a câmera da frente"} data-camera-trocar
            className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-white/15 touch-target">
            <SwitchCamera className="w-5 h-5" />
          </button>
        )}
      </div>

      <div className="relative flex-1 min-h-0 overflow-hidden touch-none" onTouchStart={tocar} onTouchMove={tocar} onTouchEnd={() => { pinca.current = null; }} data-camera-area>
        {fase !== "sem-camera" && (
          <video ref={videoRef} className="absolute inset-0 w-full h-full object-cover origin-center" muted playsInline autoPlay data-zoom={zoom}
            style={!faixa.aparelho && zoom > 1 ? { transform: `scale(${zoom})` } : undefined} />
        )}
        {fase === "abrindo" && <div className="absolute inset-0 flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-white/80" /></div>}
        {fase === "sem-camera" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center" data-sequencia-sem-camera>
            <p role="alert" className="text-sm text-white/90 inline-flex items-start gap-2 text-left"><AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /> {motivo}</p>
            <div className="w-full max-w-xs text-ink"><BotaoFoto grande onde={onde} rotulo={ROTULO_CAMERA_DO_CELULAR} marca={marca} onFoto={guardar} desabilitado={cheia} className="bg-white" /></div>
          </div>
        )}
        {fase === "pronta" && (
          <>
            {/* A câmera nativa (zoom completo do aparelho, sobretudo no iPhone, onde o zoom da câmera no navegador é limitado) */}
            <button type="button" onClick={abrirNativa} disabled={salvando || cheia} data-camera-nativa
              className="absolute top-2 right-2 rounded-full bg-black/55 px-3 py-2 text-xs font-semibold touch-target inline-flex items-center gap-1.5 disabled:opacity-40">
              <Camera className="w-4 h-4" aria-hidden /> {ROTULO_CAMERA_DO_CELULAR}
            </button>
            {atalhos.length > 1 && (
              // Atalhos 1x e 2x; com a pinça num zoom entre eles, o número de agora aparece aceso ao lado
              <div className="absolute bottom-3 inset-x-0 flex justify-center gap-2" data-zoom-atalhos>
                {!atalhos.some((a) => atalhoAtivo(zoom, a)) && (
                  <span className="min-w-11 h-11 rounded-full px-2 text-sm font-bold tabular-nums bg-white text-ink inline-flex items-center justify-center" data-zoom-atual role="status">{textoZoom(zoom)}</span>
                )}
                {atalhos.map((a) => (
                  <button key={a} type="button" onClick={() => aplicarZoom(a)} aria-pressed={atalhoAtivo(zoom, a)} data-zoom-atalho={a}
                    className={cn("min-w-11 h-11 rounded-full px-2 text-sm font-bold tabular-nums touch-target", atalhoAtivo(zoom, a) ? "bg-white text-ink" : "bg-black/55 text-white")}>
                    {textoZoom(a)}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {tiradas.length > 0 && (
        // As fotos desta vez: tocar numa escolhe; "Apagar" tira (a fila desfaz a foto)
        <div className="bg-black px-3 pt-3" data-miniaturas-camera>
          <div className="flex items-center gap-2 overflow-x-auto">
            {tiradas.map((t, n) => (
              <button key={t.id} type="button" onClick={() => setEscolhida(escolhida === t.id ? null : t.id)} aria-pressed={escolhida === t.id}
                aria-label={`Foto ${n + 1}`} data-miniatura-camera={t.id}
                className={cn("relative shrink-0 w-12 h-12 rounded-md overflow-hidden border-2", escolhida === t.id ? "border-white" : "border-transparent")}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={t.dataUrl} alt="" className="w-full h-full object-cover" />
                {escolhida === t.id && t.desfazer && <span className="absolute inset-0 bg-black/45 flex items-center justify-center"><Trash2 className="w-5 h-5" aria-hidden /></span>}
              </button>
            ))}
          </div>
          {escolhidaFoto ? (
            escolhidaFoto.desfazer ? (
              <div className="mt-2 flex items-center justify-between gap-2" data-apagar-confirmacao>
                <button type="button" onClick={() => setEscolhida(null)} className="text-sm font-semibold touch-target px-2">Manter</button>
                <button type="button" onClick={() => void apagar(escolhidaFoto)} data-apagar-foto
                  className="rounded-full bg-atrasado text-white text-sm font-bold touch-target px-4 py-2 inline-flex items-center gap-1.5">
                  <Trash2 className="w-4 h-4" aria-hidden /> {ROTULO_APAGAR_FOTO}
                </button>
              </div>
            ) : null
          ) : tiradas.some((t) => t.desfazer) && <p className="mt-1 text-xs text-white/70" data-dica-miniatura>{DICA_MINIATURA}</p>}
        </div>
      )}
      {cheia && limite && (
        // T2: no limite (fotos gerais da OS), a câmera para de aceitar; o que já foi tirado está guardado. Faixa
        // própria acima dos controles (ao lado do disparo, o aviso quebrava em duas linhas a 390 px)
        <p className="bg-black px-4 pt-3 text-center text-sm font-semibold" data-limite-camera role="status">{limite.aviso}</p>
      )}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-3 pt-3 pb-[calc(1rem+var(--area-segura-baixo))] bg-black">
        {/* P-06: à esquerda, a galeria (só onde ela vale: `podeGaleria`) */}
        <div className="justify-self-start flex items-center gap-1 min-w-0">
          {galeria && (
            <>
              <button type="button" onClick={() => inputGaleria.current?.click()} disabled={salvando || cheia} aria-label="Escolher da galeria" data-camera-galeria
                className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-white/15 touch-target disabled:opacity-40">
                <Images className="w-6 h-6" aria-hidden />
              </button>
              <input ref={inputGaleria} type="file" accept="image/*" multiple={!!passo.varias} className="hidden" data-camera-galeria-input
                onChange={(e) => {
                  const arquivos = Array.from(e.target.files ?? []); e.target.value = "";
                  if (aoEscolherGaleria) { if (arquivos.length) aoEscolherGaleria(arquivos); } else void daGaleria(arquivos);
                }} />
            </>
          )}
          <input ref={inputNativa} type="file" accept="image/*" capture="environment" className="hidden" data-camera-nativa-input
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void daNativa(f); }}
            // @ts-expect-error o evento "cancel" do input de arquivo ainda não está nos tipos do React
            onCancel={() => setPausada(false)} />
        </div>
        <Obturador onClick={disparar} desabilitado={fase !== "pronta" || salvando || cheia} rotulo={`Fotografar: ${passo.rotulo}`} salvando={salvando} data-disparar />
        {!ultimo ? (
          // Passo com fotos tiradas: "Próxima"; sem foto ainda: "Pular"
          <button type="button" onClick={avancar} data-pular-passo data-proximo-passo={noPasso > 0 || undefined} className={cn("justify-self-end inline-flex items-center gap-1 text-sm font-semibold touch-target px-2")}>
            {noPasso > 0 ? "Próxima" : "Pular"} <SkipForward className="w-4 h-4" />
          </button>
        ) : passo.varias ? (
          // Item 3: "Pronto (N)" fecha (as fotos já estão guardadas, uma a uma)
          <button type="button" onClick={() => onFechar(total > 0)} data-concluir-camera data-pronto={total}
            className="justify-self-end rounded-full bg-white text-ink text-sm font-bold touch-target px-4 py-2 tabular-nums">
            {ROTULO_PRONTO(total)}
          </button>
        ) : <span />}
      </div>
    </div>
    </TelaCheia>
  );
}

/**
 * Item 3: UMA câmera por tela. A tela (o equipamento) guarda a câmera aberta: os botões só pedem para abrir. Antes, a
 * câmera morava dentro do botão, e o botão que some depois da primeira foto ("Tirar foto de antes" vira "Iniciar
 * limpeza") fechava a câmera junto — tirava uma e voltava.
 */
interface PedidoCamera { passos: PassoFoto[]; titulo: string; marca?: MarcaFoto; onde: OndeFoto; sobreModal?: boolean; aoCompletar?: () => void }
const AnfitriaoCamera = createContext<((p: PedidoCamera) => void) | null>(null);

export function HostDaCamera({ children }: { children: ReactNode }) {
  const [pedido, setPedido] = useState<PedidoCamera | null>(null);
  return (
    <AnfitriaoCamera.Provider value={setPedido}>
      {children}
      {pedido && pedido.passos.length > 0 && (
        <CameraSequencia onde={pedido.onde} sobreModal={pedido.sobreModal} passos={pedido.passos} titulo={pedido.titulo} marca={pedido.marca}
          onFechar={(completou) => { const p = pedido; setPedido(null); if (completou) p.aoCompletar?.(); }} />
      )}
    </AnfitriaoCamera.Provider>
  );
}

/**
 * O botão de foto do equipamento: abre a câmera ao vivo (sem a tela "Usar foto"); `passos` diz o que
 * fotografar em sequência a partir deste toque. Sem câmera ao vivo no aparelho, é o botão de sempre
 * (câmera do sistema), só para o primeiro passo.
 */
export function BotaoCamera({ rotulo, titulo, passos, marca, className, aoCompletar, aoPronto, rotuloAcessivel, onde = "equipamento", grande, sobreModal }: {
  rotulo: string; titulo: string; passos: () => PassoFoto[]; marca?: MarcaFoto; className?: string;
  /** O mesmo tamanho do BotaoFoto `grande` (a largura toda) */
  grande?: boolean;
  /** P-20: o botão está dentro de um modal (o cupom da despesa): a câmera abre acima dele */
  sobreModal?: boolean;
  /** P-06: as fotos de serviço do equipamento (a galeria segue a chave "Foto somente pela câmera") */
  onde?: OndeFoto;
  /** Depois da última foto da sequência (o guia segue para o próximo passo) */
  aoCompletar?: () => void;
  /** Só a câmera ao vivo: o "Pronto" com ao menos uma foto (a câmera do celular volta a cada foto: não chama) */
  aoPronto?: () => void;
  /** A1: o nome lido pelo leitor de tela quando o rótulo visível é curto ("Antes" na câmera do rodapé) */
  rotuloAcessivel?: string;
}) {
  const [aberta, setAberta] = useState<PassoFoto[] | null>(null);
  const [aoVivo, setAoVivo] = useState(false);
  const anfitriao = useContext(AnfitriaoCamera);
  useEffect(() => { setAoVivo(cameraAoVivoDisponivel()); }, []);
  const completou = aoPronto ? () => { aoCompletar?.(); aoPronto(); } : aoCompletar;
  if (!aoVivo) return <BotaoFoto onde={onde} rotulo={rotulo} rotuloAcessivel={rotuloAcessivel} marca={marca} grande={grande} onFoto={async (d, o) => { await passos()[0]?.onFoto(d, o); aoCompletar?.(); }} className={className} />;
  return (
    <>
      <button type="button" onClick={() => {
        void pedirMovimento();
        // Item 3: na tela com anfitrião, a câmera fica com a tela (não fecha quando este botão some)
        if (anfitriao) anfitriao({ passos: passos(), titulo, marca, onde, sobreModal, aoCompletar: completou }); else setAberta(passos());
      }} data-botao-camera aria-label={rotuloAcessivel}
        // g3-50: o mesmo desenho do BotaoFoto (components/tecnico/captura): borda e letra azuis
        className={cn("inline-flex items-center justify-center gap-2 rounded-card border border-primary-300 bg-white text-primary-700 font-semibold touch-target active:bg-primary-50",
          grande ? "px-4 py-4 text-base w-full" : "px-3 py-2 text-sm", className)}>
        <Camera className="w-5 h-5" /> {rotulo}
      </button>
      {aberta && aberta.length > 0 && <CameraSequencia onde={onde} sobreModal={sobreModal} passos={aberta} titulo={titulo} marca={marca} onFechar={(fim) => { setAberta(null); if (fim) completou?.(); }} />}
    </>
  );
}
