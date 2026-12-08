"use client";

import { registrarVoltar } from "@/components/ui/camadas";
import { useEffect, useRef, useState } from "react";
import { AlertCircle, Camera, Images, Loader2, SkipForward, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { toqueLeve } from "@/lib/haptico";
import { toast } from "@/components/ui/avisos";
import { useTecnico } from "@/components/tecnico/contexto";
import { BotaoFoto, processarFoto, type MarcaFoto, type OrigemFoto } from "@/components/tecnico/captura";
import { podeGaleria, type OndeFoto } from "@/lib/tecnico/camera";
import { abrirCamera, causaSemCamera, pararCamera } from "@/lib/qr/leitor";
import { TelaCheia } from "@/components/tecnico/tela-cheia";
import { Obturador } from "@/components/tecnico/obturador";
import { anguloDaTela, giroEfetivo, pedirMovimento, quadroEmPe, useGiroDoAparelho } from "@/lib/tecnico/orientacao-foto";

/**
 * Uma foto da sequência: o que fotografar e para onde ela vai. `varias` (Antes, Depois, Fotos): a câmera fica no
 * passo e tira quantas fotos o técnico quiser, sem voltar à tela a cada uma; ele segue com "Próxima" ou "Concluir".
 * Sem `varias` (a foto pedida de um item), a câmera segue sozinha para o passo seguinte depois de uma foto.
 */
export interface PassoFoto {
  chave: string; rotulo: string;
  /** `origem`: a foto veio da galeria (P-06: onde a galeria vale), com a data em que foi tirada */
  onFoto: (dataUrl: string, origem?: OrigemFoto) => void | Promise<void>;
  varias?: boolean;
}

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

/**
 * CÂMERA DO EQUIPAMENTO: a câmera ao vivo dentro do app. 1 toque abre, 1 toque fotografa — sem a tela
 * "Usar foto" da câmera do sistema. Com várias fotos pedidas, ela segue para a próxima sozinha ("2 de 3")
 * e fecha na última. No passo de várias fotos (Antes, Depois, Fotos) ela fica aberta: o técnico tira quantas quiser
 * e toca "Concluir" (T2, leva de campo 05/12). Cada foto passa pelo MESMO caminho de toda foto do app (`processarFoto`). Se a câmera
 * ao vivo não abrir (bloqueada, sem câmera, navegador antigo), a câmera do sistema assume, sem perder a foto.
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
  const [fase, setFase] = useState<"abrindo" | "pronta" | "sem-camera">("abrindo");
  const [motivo, setMotivo] = useState("");
  const [i, setI] = useState(0);
  const [salvando, setSalvando] = useState(false);
  // T2 (5): quantas fotos neste passo e na câmera toda (o "Concluir" fecha como sequência feita)
  const [noPasso, setNoPasso] = useState(0);
  const [total, setTotal] = useState(0);
  const giro = useGiroDoAparelho();
  const passo = passos[Math.min(i, passos.length - 1)];
  const ultimo = i + 1 >= passos.length;
  const contagem = limite ? limite.usadas + total : 0;
  const cheia = !!limite && contagem >= limite.max;
  const avancar = () => { setI(i + 1); setNoPasso(0); };
  // D15: o voltar do aparelho fecha a câmera (o mesmo que o X: as fotos já tiradas ficam)
  const fecharRef = useRef(onFechar);
  fecharRef.current = onFechar;
  useEffect(() => registrarVoltar({ fechar: () => fecharRef.current(false) }), []);

  useEffect(() => {
    let cancelado = false;
    let stream: MediaStream | null = null;
    (async () => {
      try { stream = await abrirCamera({ alta: true }); } catch (e) {
        if (cancelado) return;
        lembrarRecusa(e); setMotivo(causaSemCamera(e)); setFase("sem-camera"); return;
      }
      if (cancelado) { pararCamera(stream); return; }
      const video = videoRef.current;
      if (!video) { pararCamera(stream); return; }
      video.srcObject = stream;
      video.setAttribute("playsinline", ""); video.muted = true;
      try { await video.play(); } catch { /* o navegador segura o play até carregar */ }
      if (!cancelado) setFase("pronta");
    })();
    return () => { cancelado = true; pararCamera(stream); };
  }, []);

  const galeria = podeGaleria(config, onde);
  const inputGaleria = useRef<HTMLInputElement>(null);

  async function guardar(dataUrl: string, origem?: OrigemFoto) {
    if (cheia) return;
    await passo.onFoto(dataUrl, origem);
    setTotal((n) => n + 1);
    const depois = depoisDaFoto(passos, i);
    if (depois === "fecha") onFechar(true);
    else if (depois === "segue") avancar();
    else setNoPasso((n) => n + 1);
  }

  async function disparar() {
    const video = videoRef.current;
    if (salvando || cheia || !video || !video.videoWidth) return;
    toqueLeve();
    // Foto em pé: com o celular deitado (app travado em retrato), o quadro sai girado como a foto foi tirada
    const quadro = quadroEmPe(video, video.videoWidth, video.videoHeight, giroEfetivo(giro.current, anguloDaTela()));
    setSalvando(true);
    try { await guardar(await processarFoto(await paraBlob(quadro), config, marca)); } catch {
      toast("A foto não pôde ser guardada. Tire de novo.", "erro");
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
      const { dataOriginalDaFoto } = await import("@/lib/tecnico/foto-app");
      for (const f of lote) {
        const quando = await dataOriginalDaFoto(f);
        await guardar(await processarFoto(f, config, marca, quando), { galeria: { tiradaEm: quando ? quando.toISOString() : null } });
      }
    } catch {
      toast("Não foi possível ler a foto. Tente de novo.", "erro");
    } finally { setSalvando(false); }
  }

  return (
    <TelaCheia>
    <div className={cn("fixed inset-0 h-[calc(100dvh+var(--tec-fundo,0px))] bg-black text-white flex flex-col", sobreModal ? "z-[75]" : "z-[60]")} role="dialog" aria-modal="true" aria-label={`Câmera: ${passo.rotulo}`} data-camera-sequencia data-fase={fase} data-passo={passo.chave}>
      <div className="flex items-center gap-2 pl-1 pr-3 pt-[var(--area-segura-topo)]">
        <button type="button" onClick={() => onFechar(false)} aria-label="Fechar a câmera" data-fechar-camera className="inline-flex items-center justify-center touch-target"><X className="w-6 h-6" /></button>
        <div className="min-w-0 flex-1">
          <p className="text-base font-bold truncate" data-rotulo-passo>{passo.rotulo}</p>
          <p className="text-xs text-white/80 truncate">{titulo}</p>
        </div>
        {limite
          ? <span className="text-sm font-semibold tabular-nums shrink-0" data-contador-camera>{Math.min(contagem, limite.max)} de {limite.max}</span>
          : passos.length > 1 && <span className="text-sm font-semibold tabular-nums shrink-0" data-contagem-passo>{i + 1} de {passos.length}</span>}
      </div>

      <div className="relative flex-1 min-h-0 overflow-hidden">
        {fase !== "sem-camera" && <video ref={videoRef} className="absolute inset-0 w-full h-full object-cover" muted playsInline autoPlay />}
        {fase === "abrindo" && <div className="absolute inset-0 flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-white/80" /></div>}
        {fase === "sem-camera" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center" data-sequencia-sem-camera>
            <p role="alert" className="text-sm text-white/90 inline-flex items-start gap-2 text-left"><AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /> {motivo}</p>
            <div className="w-full max-w-xs text-ink"><BotaoFoto grande onde={onde} rotulo="Usar a câmera do celular" marca={marca} onFoto={guardar} desabilitado={cheia} className="bg-white" /></div>
          </div>
        )}
      </div>

      {cheia && limite && (
        // T2: no limite (fotos gerais da OS), a câmera para de aceitar; o que já foi tirado está guardado. Faixa
        // própria acima dos controles (ao lado do disparo, o aviso quebrava em duas linhas a 390 px)
        <p className="bg-black px-4 pt-3 text-center text-sm font-semibold" data-limite-camera role="status">{limite.aviso}</p>
      )}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-3 pt-3 pb-[calc(1rem+var(--area-segura-baixo))] bg-black">
        {/* P-06: à esquerda, a galeria (só onde ela vale: `podeGaleria`) e, na câmera que junta várias fotos, a
            contagem do passo */}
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
          {passo.varias && noPasso > 0 && (
            <span className="text-sm font-semibold tabular-nums px-2" data-fotos-passo role="status">{textoFotos(noPasso)}</span>
          )}
        </div>
        <Obturador onClick={disparar} desabilitado={fase !== "pronta" || salvando || cheia} rotulo={`Fotografar: ${passo.rotulo}`} salvando={salvando} data-disparar />
        {!ultimo ? (
          // Passo com fotos tiradas: "Próxima"; sem foto ainda: "Pular"
          <button type="button" onClick={avancar} data-pular-passo data-proximo-passo={noPasso > 0 || undefined} className={cn("justify-self-end inline-flex items-center gap-1 text-sm font-semibold touch-target px-2")}>
            {noPasso > 0 ? "Próxima" : "Pular"} <SkipForward className="w-4 h-4" />
          </button>
        ) : passo.varias ? (
          // T2 (5): a câmera junta várias fotos; "Concluir" fecha (as fotos já estão guardadas, uma a uma)
          <button type="button" onClick={() => onFechar(total > 0)} data-concluir-camera
            className="justify-self-end rounded-full bg-white text-ink text-sm font-bold touch-target px-4 py-2">
            Concluir
          </button>
        ) : <span />}
      </div>
    </div>
    </TelaCheia>
  );
}

/**
 * O botão de foto do equipamento: abre a câmera ao vivo (sem a tela "Usar foto"); `passos` diz o que
 * fotografar em sequência a partir deste toque. Sem câmera ao vivo no aparelho, é o botão de sempre
 * (câmera do sistema), só para o primeiro passo.
 */
export function BotaoCamera({ rotulo, titulo, passos, marca, className, aoCompletar, rotuloAcessivel, onde = "equipamento", grande, sobreModal }: {
  rotulo: string; titulo: string; passos: () => PassoFoto[]; marca?: MarcaFoto; className?: string;
  /** O mesmo tamanho do BotaoFoto `grande` (a largura toda) */
  grande?: boolean;
  /** P-20: o botão está dentro de um modal (o cupom da despesa): a câmera abre acima dele */
  sobreModal?: boolean;
  /** P-06: as fotos de serviço do equipamento (a galeria segue a chave "Foto somente pela câmera") */
  onde?: OndeFoto;
  /** Depois da última foto da sequência (o guia segue para o próximo passo) */
  aoCompletar?: () => void;
  /** A1: o nome lido pelo leitor de tela quando o rótulo visível é curto ("Antes" na câmera do rodapé) */
  rotuloAcessivel?: string;
}) {
  const [aberta, setAberta] = useState<PassoFoto[] | null>(null);
  const [aoVivo, setAoVivo] = useState(false);
  useEffect(() => { setAoVivo(cameraAoVivoDisponivel()); }, []);
  if (!aoVivo) return <BotaoFoto onde={onde} rotulo={rotulo} marca={marca} grande={grande} onFoto={async (d, o) => { await passos()[0]?.onFoto(d, o); aoCompletar?.(); }} className={className} />;
  return (
    <>
      <button type="button" onClick={() => { void pedirMovimento(); setAberta(passos()); }} data-botao-camera aria-label={rotuloAcessivel}
        // g3-50: o mesmo desenho do BotaoFoto (components/tecnico/captura): borda e letra azuis
        className={cn("inline-flex items-center justify-center gap-2 rounded-card border border-primary-300 bg-white text-primary-700 font-semibold touch-target active:bg-primary-50",
          grande ? "px-4 py-4 text-base w-full" : "px-3 py-2 text-sm", className)}>
        <Camera className="w-5 h-5" /> {rotulo}
      </button>
      {aberta && aberta.length > 0 && <CameraSequencia onde={onde} sobreModal={sobreModal} passos={aberta} titulo={titulo} marca={marca} onFechar={(completou) => { setAberta(null); if (completou) aoCompletar?.(); }} />}
    </>
  );
}
