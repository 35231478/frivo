"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Loader2, Mic, Square, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { confirmar } from "@/components/ui/avisos";
import { useTecnico } from "@/components/tecnico/contexto";
import type { ConfigApp } from "@/lib/tecnico/config-app";
import { dataHoraMarca } from "@/lib/fuso";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { useAoSairDaTela } from "@/lib/tecnico/ao-sair-da-tela";
import { fotoTiradaAgora, MSG_SO_CAMERA, podeGaleria, type OndeFoto } from "@/lib/tecnico/camera";
// Varredura do app (22/12): o caminho da foto é importado junto do app, nunca na hora do clique. Sem sinal (e sem o
// service worker com os arquivos guardados), o import tardio esperava o código até o prazo do navegador: o botão da
// câmera ficava parado e a foto se perdia, sem aviso
import { dataOriginalDaFoto, reduzirFotoApp } from "@/lib/tecnico/foto-app";
import { aplicarMarcaDagua } from "@/lib/imagem-cliente";
import { formatarCoord, posicaoAtual } from "@/lib/tecnico/geo";
import { agoraAcertado } from "@/lib/tecnico/relogio";

/* ───────── Foto: câmera do celular, comprimida no aparelho (~200–400 KB) ───────── */

/** Dados da OS para a marca d'água (o que incluir é decidido pela Configuracao da empresa). */
export interface MarcaFoto { osNumero?: string | null; endereco?: string | null }

/**
 * Monta as linhas da marca d'água: data/hora sempre; OS/endereço/coordenadas conforme a config. A hora é a do relógio
 * acertado pelo servidor (lib/tecnico/relogio): o celular com o relógio errado carimbava a hora errada no relatório.
 */
export async function montarLinhasMarca(config: ConfigApp, marca: MarcaFoto | undefined, quando: Date = agoraAcertado()): Promise<string[]> {
  const linhas: string[] = [dataHoraMarca(quando)];
  // O número já pode trazer o "OS" (OS-1285): a foto dizia "OS OS-1285" (varredura do app, 22/12)
  if (config.marcaDaguaOs && marca?.osNumero) linhas.push(rotuloDaOs(marca.osNumero));
  if (config.marcaDaguaEndereco && marca?.endereco) linhas.push(marca.endereco);
  if (config.marcaDaguaCoordenadas) {
    const pos = await posicaoAtual();
    if (pos) linhas.push(formatarCoord(pos));
  }
  return linhas;
}

/**
 * O caminho ÚNICO de toda foto do app: reduz no aparelho (T2, item 20: `reduzirFotoApp` — lado maior 1600 px, ~200 KB,
 * orientação do EXIF) e, se a empresa ligou, carimba a marca d'água (data/hora sempre; OS, endereço e coordenadas
 * conforme as permissões). Vale para o botão de foto e para a câmera rápida — nenhuma foto entra por fora das
 * permissões. `quando`: a data da marca (a foto da galeria leva a data em que foi tirada).
 */
export async function processarFoto(arquivo: Blob, config: ConfigApp, marca: MarcaFoto | undefined, quando?: Date | null): Promise<string> {
  const { dataUrl, qualidade } = await reduzirFotoApp(arquivo);
  if (!config.marcaDagua) return dataUrl;
  return aplicarMarcaDagua(dataUrl, await montarLinhasMarca(config, marca, quando ?? undefined), qualidade);
}

/** A foto veio da galeria (arquivo antigo): a data em que foi tirada (EXIF, senão a do arquivo) */
export interface OrigemFoto { galeria: { tiradaEm: string | null } }

export function BotaoFoto({ onFoto, aoEscolher, rotulo = "Tirar foto", grande, desabilitado, className, marca, icone: Icone = Camera, onde }: {
  /**
   * Sem `onFoto` (só `aoEscolher`), a foto só é lida (ex.: etiqueta): não passa pela redução nem pela marca d'água (g3-27).
   * `origem`: a foto veio da galeria (só quando a galeria é aceita aqui)
   */
  onFoto?: (dataUrl: string, origem?: OrigemFoto) => void | Promise<void>; rotulo?: string; grande?: boolean; desabilitado?: boolean; className?: string;
  /** O arquivo ORIGINAL, assim que é escolhido (antes da marca d'água e da localização): a leitura da etiqueta começa já */
  aoEscolher?: (arquivo: File) => void;
  /** Dados da OS para a marca d'água (quando ligada na empresa) */
  marca?: MarcaFoto;
  icone?: typeof Camera;
  /** P-06: onde é a foto; `podeGaleria` (lib/tecnico/camera) decide se a galeria vale aqui */
  onde: OndeFoto;
}) {
  const { config } = useTecnico();
  const soCamera = !podeGaleria(config, onde);
  const ref = useRef<HTMLInputElement>(null);
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  return (
    <>
      <button type="button" disabled={desabilitado || lendo} onClick={() => ref.current?.click()}
        className={cn("inline-flex items-center justify-center gap-2 rounded-card border border-primary-300 bg-white text-primary-700 font-semibold touch-target active:bg-primary-50 disabled:opacity-50",
          grande ? "px-4 py-4 text-base w-full" : "px-3 py-2 text-sm", className)}>
        {lendo ? <Loader2 className="w-5 h-5 animate-spin" /> : <Icone className="w-5 h-5" />} {rotulo}
      </button>
      {erro && <p className="text-xs text-atrasado mt-1" role="alert" data-erro-foto>{erro}</p>}
      {/* Só pela câmera ("Foto somente pela câmera" ligado onde ela vale): capture=environment força a câmera e tira a
          galeria no celular. Galeria liberada: sem capture, o aparelho deixa escolher da galeria também. */}
      <input ref={ref} type="file" accept="image/*" capture={soCamera ? "environment" : undefined} className="hidden" data-foto-input data-somente-camera={soCamera || undefined} onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (!f) return;
        // Só pela câmera: arquivo antigo (galeria/pasta) é recusado — nada é gravado
        if (soCamera && !fotoTiradaAgora(f)) { setErro(MSG_SO_CAMERA); return; }
        setErro(null);
        aoEscolher?.(f);
        if (!onFoto) return;
        setLendo(true);
        try {
          // P-06: da galeria (arquivo antigo, onde a galeria vale), a marca d'água leva a data em que a foto foi tirada
          if (fotoTiradaAgora(f)) await onFoto(await processarFoto(f, config, marca));
          else {
            const quando = await dataOriginalDaFoto(f);
            await onFoto(await processarFoto(f, config, marca, quando), { galeria: { tiradaEm: quando ? quando.toISOString() : null } });
          }
        } catch {
          setErro("Não foi possível ler a foto. Tente de novo.");
        } finally { setLendo(false); }
      }} />
    </>
  );
}

/** O título e o texto da pergunta antes de excluir uma foto (um toque no X apagava sem volta) */
export const perguntaExcluirFoto = (alt: string) => ({ titulo: "Excluir foto?", mensagem: `A ${alt} sai daqui e não volta.`, perigo: true, confirmarTexto: "Excluir" });

export function Miniatura({ src, alt, pendente, onRemover, jaConfirma }: {
  src: string; alt: string; pendente?: boolean; onRemover?: () => void;
  /** Quem chama já pergunta antes (fotos do serviço): não pergunta duas vezes */
  jaConfirma?: boolean;
}) {
  return (
    <div className="relative w-20 h-20 shrink-0" data-miniatura>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} width={80} height={80} loading="lazy" decoding="async" className="w-20 h-20 rounded-lg object-cover border border-surface-border bg-surface-alt" />
      {pendente && <span className="absolute bottom-1 left-1 rounded bg-black/80 px-1 text-[10px] font-semibold text-white">no aparelho</span>}
      {onRemover && (
        // Y10: "Excluir" (não "Tirar", que soa como fotografar) e alvo de toque ≥44px (hitbox invisível)
        <button type="button" aria-label={`Excluir ${alt}`} data-excluir-foto
          onClick={async () => { if (jaConfirma || (await confirmar(perguntaExcluirFoto(alt)))) onRemover(); }}
          className="absolute -top-2 -right-2 z-10 rounded-full bg-white border border-surface-border p-1.5 shadow before:absolute before:-inset-2.5 before:content-['']">
          <X className="w-4 h-4 text-ink-muted" />
        </button>
      )}
    </div>
  );
}

/* ───────── Observação por VOZ ─────────
 * Com sinal: dita (reconhecimento de voz do celular, pt-BR) e o texto entra no campo na hora.
 * Sem sinal: grava o áudio (fica no aparelho e sobe na sincronização; vale como observação) — ou digita.
 */

type Reconhecedor = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; onresult: ((e: any) => void) | null; onend: (() => void) | null; onerror: ((e: any) => void) | null };
const ctorReconhecedor = (): (new () => Reconhecedor) | null =>
  typeof window === "undefined" ? null : ((window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition ?? null);
export const podeGravar = () => typeof window !== "undefined" && typeof (window as any).MediaRecorder === "function" && !!navigator.mediaDevices?.getUserMedia;

export const MAX_AUDIO_S = 120;

export function blobParaDataUrl(b: Blob): Promise<string> {
  return new Promise((ok, falha) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => falha(r.error); r.readAsDataURL(b); });
}

/**
 * O DITADO (voz → texto), um jeito só para todo campo de texto do app: o reconhecimento do aparelho em pt-BR,
 * somando o que foi falado ao que já estava escrito. Sem sinal (o reconhecimento do navegador precisa de internet)
 * ou sem suporte, `pode` é falso e o botão não aparece: o campo segue no teclado.
 */
export function useDitado({ texto, aoMudar, aoFim, desabilitado, semSinal = "Sem sinal para ditar: digite.", continuo }: {
  texto: string; aoMudar: (t: string) => void; aoFim?: (t: string) => void; desabilitado?: boolean;
  /** O aviso quando o sinal cai no meio do ditado (o campo com gravação oferece o áudio) */ semSinal?: string;
  /** Ouve até tocar de novo (o relato longo do "Contar o que foi feito"); ausente = para na primeira pausa */ continuo?: boolean;
}) {
  const [ouvindo, setOuvindo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const rec = useRef<Reconhecedor | null>(null);
  useEffect(() => {
    const atualizar = () => setOnline(navigator.onLine !== false);
    atualizar();
    window.addEventListener("online", atualizar); window.addEventListener("offline", atualizar);
    return () => { window.removeEventListener("online", atualizar); window.removeEventListener("offline", atualizar); rec.current?.stop(); };
  }, []);
  const Ctor = ctorReconhecedor();
  const pode = !!Ctor && online && !desabilitado;

  function iniciar() {
    if (!Ctor) return;
    setAviso(null);
    const r = new Ctor();
    r.lang = "pt-BR"; r.interimResults = true; r.continuous = !!continuo;
    const antes = texto.trim();
    let ultimo = texto;
    r.onresult = (e: any) => {
      let falado = "";
      for (let i = 0; i < e.results.length; i++) falado += e.results[i][0].transcript;
      ultimo = [antes, falado.trim()].filter(Boolean).join(" ");
      aoMudar(ultimo);
    };
    r.onerror = (e: any) => {
      setAviso(e?.error === "network" ? semSinal : e?.error === "not-allowed" ? "Libere o microfone para ditar." : "Não entendi. Tente de novo ou digite.");
    };
    r.onend = () => { setOuvindo(false); rec.current = null; aoFim?.(ultimo); };
    rec.current = r;
    setOuvindo(true);
    r.start();
  }
  const alternar = () => (ouvindo ? rec.current?.stop() : iniciar());
  return { pode, ouvindo, alternar, aviso, setAviso, online, suportado: !!Ctor };
}

/**
 * O "Ditar" (microfone), igual em todo o app; tocar de novo para de ouvir. Varredura g2-47: só o ícone, redondo, com
 * 44 px de toque (no Concluir eram três pílulas "Ditar" na mesma folha); o nome vai no aria-label. Ouvindo: o
 * microfone fica vermelho e pulsa, com "Ouvindo" ao lado.
 */
function BotaoMicrofone({ ouvindo, alternar, rotulo }: { ouvindo: boolean; alternar: () => void; rotulo?: string }) {
  return (
    <span className="inline-flex items-center gap-2 shrink-0">
      <button type="button" onClick={alternar} data-ditar aria-label={ouvindo ? "Parar de ouvir" : rotulo ? `Ditar: ${rotulo}` : "Ditar"} aria-pressed={ouvindo}
        className={cn("inline-flex items-center justify-center w-11 h-11 rounded-full touch-target shrink-0",
          ouvindo ? "bg-atrasado text-white animate-pulse" : "bg-primary-50 text-primary-700 border border-primary-200")}>
        <Mic className="w-5 h-5" aria-hidden />
      </button>
      {ouvindo && <span className="text-sm font-semibold text-ink" data-ouvindo>Ouvindo</span>}
    </span>
  );
}

/**
 * PR6 (voz nos campos de texto): o "Ditar" para um campo que já existe (comentário, pausa, despesa, porteiro…).
 * O campo continua dono do texto; o ditado só escreve nele. Sem sinal ou sem suporte, nada aparece.
 */
export function BotaoDitar({ valor, onChange, desabilitado, rotulo }: { valor: string; onChange: (t: string) => void; desabilitado?: boolean; rotulo?: string }) {
  const d = useDitado({ texto: valor, aoMudar: onChange, desabilitado });
  if (!d.pode && !d.ouvindo) return null;
  return (
    <span className="inline-flex flex-col items-start gap-1" data-ditar-campo>
      <BotaoMicrofone ouvindo={d.ouvindo} alternar={d.alternar} rotulo={rotulo} />
      {d.aviso && <span className="text-xs text-ink-muted" role="status">{d.aviso}</span>}
    </span>
  );
}

/** Item 9 (A33): o campo que cresce com o texto — a altura acompanha o conteúdo (sem barra de rolagem dentro) */
export function ajustarAltura(campo: HTMLTextAreaElement | null) {
  if (!campo) return;
  campo.style.height = "auto";
  if (campo.scrollHeight) campo.style.height = `${campo.scrollHeight}px`;
}

export function ObservacaoVoz({ valor, onSalvar, aoDigitar, audio, onAudio, rotulo = "Observação", obrigatoria, desabilitado, placeholder, autoFocus, linhas = 2, maxLength, crescer, dica }: {
  valor: string; onSalvar: (texto: string) => void;
  /** A cada letra (para habilitar um botão sem esperar sair do campo) */
  aoDigitar?: (texto: string) => void;
  /** Áudio atual (src para ouvir) — null = sem áudio */
  audio?: string | null; onAudio?: (dataUrl: string | null) => void;
  rotulo?: string; obrigatoria?: boolean; desabilitado?: boolean; placeholder?: string; autoFocus?: boolean;
  /** Altura do campo, em linhas (o resumo automático da conclusão aparece inteiro para conferir) */ linhas?: number;
  /** Campo curto ("O que precisa"): o limite de letras ao digitar */ maxLength?: number;
  /** Item 9: o campo cresce com o texto (começa em `linhas`) */ crescer?: boolean;
  /** O (i) da folha, ao lado do rótulo */ dica?: React.ReactNode;
}) {
  const [texto, setTexto] = useState(valor);
  const [gravando, setGravando] = useState(0); // segundos (0 = parado)
  const gravador = useRef<{ parar: () => void } | null>(null);
  const campo = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { setTexto(valor); }, [valor]);
  useEffect(() => { if (crescer) ajustarAltura(campo.current); }, [crescer, texto]);
  useEffect(() => () => { gravador.current?.parar(); }, []);

  // T1 (19): o último texto entregue para gravar (até o valor novo voltar do aparelho, ele não conta como "não salvo")
  const [entregue, setEntregue] = useState<string | null>(null);
  const salvar = (t: string) => { if (t.trim() !== (valor ?? "").trim()) { setEntregue(t.trim()); onSalvar(t.trim()); } };
  const rascunho = !desabilitado && texto.trim() !== (valor ?? "").trim() && texto.trim() !== entregue;
  // Varredura do app (22/12): o app sai da tela no meio da digitação (bloqueio, troca de app, fechar) sem o "sair do
  // campo" — o texto se perdia. Ao sair da tela, o que foi digitado grava como no sair do campo.
  useAoSairDaTela(() => { if (rascunho) salvar(campo.current?.value ?? texto); });
  const gravar = onAudio && podeGravar() && !desabilitado;
  const voz = useDitado({ texto, aoMudar: (t) => { setTexto(t); aoDigitar?.(t); }, aoFim: salvar, desabilitado,
    semSinal: gravar ? "Sem sinal para ditar: grave um áudio ou digite." : undefined });
  const { pode: ditar, ouvindo, online, aviso, setAviso } = voz;

  async function iniciarGravacao() {
    setAviso(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const MR = (window as any).MediaRecorder;
      const tipo = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm"].find((t) => MR.isTypeSupported?.(t));
      const mr = new MR(stream, tipo ? { mimeType: tipo, audioBitsPerSecond: 32000 } : undefined);
      const pedacos: Blob[] = [];
      mr.ondataavailable = (ev: BlobEvent) => { if (ev.data.size) pedacos.push(ev.data); };
      let s = 0;
      const relogio = setInterval(() => { s += 1; setGravando(s); if (s >= MAX_AUDIO_S) parar(); }, 1000);
      const parar = () => { clearInterval(relogio); if (mr.state !== "inactive") mr.stop(); };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setGravando(0); gravador.current = null;
        if (!pedacos.length) return;
        onAudio?.(await blobParaDataUrl(new Blob(pedacos, { type: mr.mimeType || tipo || "audio/webm" })));
      };
      gravador.current = { parar };
      setGravando(1);
      mr.start();
    } catch {
      setAviso("Não foi possível usar o microfone. Libere o acesso ou digite.");
    }
  }

  return (
    // T1 (19): digitado e ainda não gravado (a saída da tela pergunta antes)
    <div className="space-y-2" data-observacao-voz data-rascunho={rascunho || undefined}>
      {dica ? (
        // g3-21: o (i) ao lado do rótulo, não numa linha só para ele
        <div className="flex items-center justify-between gap-2">
          <label className="block text-sm font-semibold text-ink">
            {rotulo}{obrigatoria && <span className="text-atrasado ml-0.5">*</span>}
          </label>
          {dica}
        </div>
      ) : (
        <label className="block text-sm font-semibold text-ink">
          {rotulo}{obrigatoria && <span className="text-atrasado ml-0.5">*</span>}
        </label>
      )}
      <textarea ref={campo} value={texto} rows={linhas} maxLength={maxLength} disabled={desabilitado} autoFocus={autoFocus} placeholder={placeholder ?? (gravar ? "Escreva, dite ou grave um áudio" : ditar ? "Escreva ou dite" : "Escreva")}
        onChange={(e) => { setTexto(e.target.value); aoDigitar?.(e.target.value); }} onBlur={(e) => salvar(e.target.value)} aria-label={rotulo}
        data-cresce={crescer || undefined}
        className={cn("w-full rounded-card border border-surface-border px-3 py-2.5 text-base focus:outline-none focus:ring-4 focus:ring-primary-500/20 disabled:bg-surface-alt", crescer && "resize-none overflow-hidden")} />
      <div className="flex flex-wrap items-center gap-2">
        {(ditar || ouvindo) && <BotaoMicrofone ouvindo={ouvindo} alternar={voz.alternar} rotulo={rotulo} />}
        {gravar && !audio && (
          <button type="button" onClick={() => (gravando ? gravador.current?.parar() : iniciarGravacao())} data-gravar
            className={cn("inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold touch-target", gravando ? "bg-atrasado text-white" : "bg-white text-ink border border-surface-border")}>
            {gravando ? <><Square className="w-4 h-4" /> Parar ({gravando}s)</> : <><span className="w-2.5 h-2.5 rounded-full bg-atrasado" /> Gravar áudio</>}
          </button>
        )}
        {!online && !ditar && (
          <span className="text-xs text-ink-muted" data-sem-sinal-obs>
            {gravar ? "Sem sinal: texto ou áudio." : "Sem sinal: só texto."}
          </span>
        )}
      </div>
      {audio && (
        <div className="flex items-center gap-2 rounded-card bg-surface-alt border border-surface-border p-2" data-audio>
          <audio controls src={audio} className="h-9 flex-1 min-w-0" preload="none" />
          {onAudio && !desabilitado && (
            <button type="button" onClick={() => onAudio(null)} aria-label="Excluir áudio" className="p-2 text-ink-muted hover:text-atrasado"><Trash2 className="w-4 h-4" /></button>
          )}
        </div>
      )}
      {aviso && <p className="text-xs text-ink-muted">{aviso}</p>}
    </div>
  );
}
