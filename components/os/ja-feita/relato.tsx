"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, Loader2, Mic, QrCode, Square, Tag, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/avisos";
import { ScannerQR } from "@/components/os/scanner-qr";
import { useModulos } from "@/components/providers/modulos-provider";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useDitado } from "@/components/voz/use-ditado";
import { dataOriginalDaFoto, reduzirFotoApp } from "@/lib/tecnico/foto-app";
import { LEGENDA_MAX, legendaExecucao } from "@/lib/os/galeria";
import { legendaCurta, sugestaoAntesDepois, type FotoDoCartao } from "@/lib/os/ja-feita/cartao";
import { FALA_MAX } from "@/lib/os/ja-feita/leitura";
import type { JaFeitaGuardada, LeituraDoEquipamento } from "@/lib/os/ja-feita/guardadas";
import { cn } from "@/lib/utils";

/**
 * OS do que já foi feito, o primeiro passo: o relato (falado, gravado ou digitado), o equipamento pelo QR ou pela foto da
 * etiqueta e as fotos do serviço. Tudo fica guardado no aparelho enquanto a pessoa preenche.
 */
const MAX_AUDIO_S = 180;
const DICA = "Diga o cliente, o equipamento, o que foi feito, o dia e a hora, quem fez, as medições e os materiais. O que não for dito fica em branco para preencher.";

const lerBlob = (b: Blob) => new Promise<string>((ok, falha) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => falha(r.error); r.readAsDataURL(b); });
const podeGravar = () => typeof MediaRecorder === "function" && !!navigator.mediaDevices?.getUserMedia;

/** O número de série da etiqueta (a leitura do cadastro pela foto). null = sem sinal; "" = não deu para ler */
export async function serieDaEtiqueta(imagem: string): Promise<string | null> {
  try {
    const r = await fetch("/api/equipamentos/ocr", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tipo: "etiqueta", imagem }) });
    const d = await r.json().catch(() => null);
    if (!r.ok) return r.status >= 500 && !d?.fallback ? null : "";
    return String(d?.campos?.numero_serie ?? "").trim();
  } catch { return null; }
}

export function Relato({ g, mudar, online }: { g: JaFeitaGuardada; mudar: (v: Partial<JaFeitaGuardada> | ((g: JaFeitaGuardada) => Partial<JaFeitaGuardada>)) => void; online: boolean }) {
  const modulos = useModulos(), { pode } = usePermissoes();
  const [gravando, setGravando] = useState(0);
  const [grava, setGrava] = useState(false);
  const [lendoQr, setLendoQr] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const parar = useRef<(() => void) | null>(null);
  const etiquetaRef = useRef<HTMLInputElement>(null);
  const voz = useDitado({ texto: g.fala, aoMudar: (t) => mudar({ fala: t.slice(0, FALA_MAX) }), continuo: true, semSinal: "Sem sinal para ditar: grave um áudio ou digite." });
  useEffect(() => { setGrava(podeGravar()); return () => parar.current?.(); }, []);

  async function gravar() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const tipo = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm"].find((t) => MediaRecorder.isTypeSupported?.(t));
      const mr = new MediaRecorder(stream, tipo ? { mimeType: tipo, audioBitsPerSecond: 32000 } : undefined);
      const pedacos: Blob[] = [];
      let s = 1;
      const relogio = setInterval(() => { setGravando(++s); if (s >= MAX_AUDIO_S) parar.current?.(); }, 1000);
      parar.current = () => { clearInterval(relogio); if (mr.state !== "inactive") mr.stop(); };
      mr.ondataavailable = (e) => { if (e.data.size) pedacos.push(e.data); };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        parar.current = null; setGravando(0);
        if (!pedacos.length) return;
        const audio = await lerBlob(new Blob(pedacos, { type: mr.mimeType || tipo || "audio/webm" }));
        mudar((x) => ({ audios: [...x.audios, audio] }));
      };
      setGravando(1);
      mr.start();
    } catch { toast("Não foi possível usar o microfone. Libere o acesso ou digite.", "erro"); }
  }

  const juntar = (l: Omit<LeituraDoEquipamento, "id">) => mudar((x) => (x.leituras.some((y) => y.tipo === l.tipo && y.valor === l.valor) ? {} : { leituras: [...x.leituras, { ...l, id: crypto.randomUUID() }] }));

  async function lerEtiqueta(arquivo: File) {
    setOcupado(true);
    try {
      const { dataUrl } = await reduzirFotoApp(arquivo);
      const serie = online ? await serieDaEtiqueta(dataUrl) : null;
      if (serie === null) juntar({ tipo: "etiqueta", valor: dataUrl });
      else if (serie) juntar({ tipo: "serie", valor: serie });
      else toast("Número de série não lido. Tire outra foto ou vincule o equipamento no cartão.", "erro");
    } catch { toast("Não foi possível abrir a foto. Escolha outra.", "erro"); } finally { setOcupado(false); }
  }

  const ativo = voz.ouvindo || !!gravando;
  const tocar = voz.pode || voz.ouvindo ? voz.alternar : grava ? () => (gravando ? parar.current?.() : void gravar()) : null;
  const estado = voz.ouvindo ? "Ouvindo. Toque para parar." : gravando ? `Gravando ${gravando} s. Toque para parar.`
    : voz.pode ? "Toque e fale" : grava ? (online ? "Toque para gravar um áudio" : g.app ? "Sem sinal: o áudio fica guardado" : "Sem conexão: o áudio fica guardado") : null;
  const NOMES = { qr: "QR Code lido", etiqueta: "Foto da etiqueta: lida quando o sinal voltar" } as const;

  return (
    <div className="space-y-6" data-relato-ja-feito>
      <section className="space-y-3">
        <div className="flex items-center gap-1">
          <label htmlFor="fala-ja-feita" className="text-sm font-semibold text-ink">O que foi feito</label>
          <Dica texto={DICA} rotulo="O que foi feito" />
        </div>
        {tocar && (
          <div className="flex items-center gap-3">
            <button type="button" onClick={tocar} aria-pressed={ativo} aria-label={ativo ? "Parar" : "Falar o que foi feito"} data-falar-ja-feito
              className={cn("inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-white touch-target", ativo ? "bg-atrasado motion-safe:animate-pulse" : "bg-acento")}>
              {ativo ? <Square className="h-5 w-5" aria-hidden /> : <Mic className="h-6 w-6" aria-hidden />}
            </button>
            <p className="text-sm text-ink-muted" role="status">{estado}</p>
          </div>
        )}
        {voz.aviso && <p className="text-sm text-atencao-texto">{voz.aviso}</p>}
        <Textarea id="fala-ja-feita" value={g.fala} rows={5} maxLength={FALA_MAX} onChange={(e) => mudar({ fala: e.target.value })} data-fala-ja-feita
          placeholder="Ex.: ontem, das 14h às 15h30, limpeza do split da recepção na Padaria Central" />
        {g.audios.map((a, i) => (
          <div key={i} className="flex items-center gap-2" data-audio-ja-feito>
            <audio controls src={a} className="h-10 min-w-0 flex-1" aria-label={`Áudio ${i + 1}`} />
            <button type="button" onClick={() => mudar((x) => ({ audios: x.audios.filter((_, k) => k !== i) }))} aria-label={`Excluir áudio ${i + 1}`}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded text-ink-subtle hover:text-atrasado"><X className="h-4 w-4" aria-hidden /></button>
          </div>
        ))}
        {g.audios.length > 0 && !g.fala.trim() && <p className="text-sm text-atencao-texto" data-audio-sem-texto>Áudio sem texto. {online ? "Ouça e fale pelo microfone, ou digite." : "Quando o sinal voltar, ouça e dite."}</p>}
      </section>

      {modulos.tem("equipamentos") && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-ink">Equipamento</h2>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            {modulos.tem("qrcodes") && <Button type="button" variant="secondary" onClick={() => setLendoQr(true)} data-ler-qr-ja-feito><QrCode className="h-4 w-4" aria-hidden />Ler QR</Button>}
            {pode("equipamentos", "criar") && (
              <Button type="button" variant="secondary" disabled={ocupado} onClick={() => etiquetaRef.current?.click()} data-foto-etiqueta>
                {ocupado ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Camera className="h-4 w-4" aria-hidden />}{ocupado ? "Lendo…" : "Foto da etiqueta"}
              </Button>
            )}
          </div>
          <input ref={etiquetaRef} type="file" accept="image/*" capture="environment" className="hidden" data-arquivo-etiqueta
            onChange={(e) => { const a = e.target.files?.[0]; e.target.value = ""; if (a) void lerEtiqueta(a); }} />
          {g.leituras.length > 0 && (
            <ul className="divide-y divide-surface-linha rounded-lg border border-surface-border bg-white" data-leituras-ja-feitas>
              {g.leituras.map((l) => (
                <li key={l.id} className="flex items-center gap-2 pl-3 text-sm text-ink">
                  <Tag className="h-4 w-4 shrink-0 text-ink-subtle" aria-hidden />
                  <span className="min-w-0 flex-1 break-words">{l.tipo === "serie" ? `Número de série ${l.valor}` : NOMES[l.tipo]}</span>
                  <button type="button" onClick={() => mudar((x) => ({ leituras: x.leituras.filter((y) => y.id !== l.id) }))} aria-label="Excluir a leitura"
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded text-ink-subtle hover:text-atrasado"><X className="h-4 w-4" aria-hidden /></button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-ink">Fotos do serviço</h2>
        <Fotos fotos={g.fotos} mudar={mudar} />
        <AdicionarFotos mudar={mudar} />
      </section>
      {lendoQr && <ScannerQR titulo="Ler o QR do equipamento" onLer={(valor) => { setLendoQr(false); juntar({ tipo: "qr", valor }); }} onFechar={() => setLendoQr(false)} />}
    </div>
  );
}

/** `equipamentos`: no cartão, cada foto pode ser marcada como antes ou depois (a regra das fotos mínimas do tipo de OS) */
type MudarFotos = (v: (g: JaFeitaGuardada) => Partial<JaFeitaGuardada>) => void;

export function AdicionarFotos({ mudar, desligado }: { mudar: MudarFotos; desligado?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [ocupado, setOcupado] = useState(false);
  async function juntar(arquivos: File[]) {
    setOcupado(true);
    let falhas = 0;
    for (const a of arquivos) {
      try {
        const quando = await dataOriginalDaFoto(a), { dataUrl } = await reduzirFotoApp(a);
        const foto = { clientId: crypto.randomUUID(), dataUrl, tiradaEm: quando?.toISOString() ?? null };
        mudar((x) => ({ fotos: [...x.fotos, foto] }));
      } catch { falhas++; }
    }
    if (falhas) toast(falhas === 1 ? "Uma foto não foi aberta. Escolha outra." : `${falhas} fotos não foram abertas. Escolha outras.`, "erro");
    setOcupado(false);
  }
  return (
    <>
      <Button type="button" variant="secondary" disabled={ocupado || desligado} onClick={() => ref.current?.click()} data-adicionar-fotos>
        {ocupado ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ImagePlus className="h-4 w-4" aria-hidden />}{ocupado ? "Preparando…" : "Adicionar fotos"}
      </Button>
      <input ref={ref} type="file" accept="image/*" multiple className="hidden" data-arquivos-fotos
        onChange={(e) => { const l = [...(e.target.files ?? [])]; e.target.value = ""; if (l.length) void juntar(l); }} />
    </>
  );
}

function Foto({ f, i, className, onExcluir }: { f: FotoDoCartao; i: number; className: string; onExcluir: () => void }) {
  return (
    <span className={cn("relative block shrink-0", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- foto do aparelho, ainda não enviada */}
      <img src={f.dataUrl} alt={`Foto ${i + 1}`} className="aspect-square w-full rounded-lg border border-surface-border object-cover" />
      <button type="button" onClick={onExcluir} aria-label={`Excluir foto ${i + 1}`}
        className="absolute right-0 top-0 inline-flex h-11 w-11 items-start justify-end p-1"><span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-ink/70 text-white"><X className="h-3.5 w-3.5" aria-hidden /></span></button>
    </span>
  );
}
const semA = (id: string) => (x: JaFeitaGuardada) => ({ fotos: x.fotos.filter((f) => f.clientId !== id) });

/** No relato, só as miniaturas */
export function Fotos({ fotos, mudar }: { fotos: FotoDoCartao[]; mudar: MudarFotos }) {
  if (!fotos.length) return null;
  return (
    <ul className="grid grid-cols-4 gap-2 sm:grid-cols-8" data-fotos-ja-feitas>
      {fotos.map((f, i) => <li key={f.clientId}><Foto f={f} i={i} className="w-full" onExcluir={() => mudar(semA(f.clientId))} /></li>)}
    </ul>
  );
}

/** No cartão, como no formulário da OS: a miniatura e, ao lado, a legenda. Com equipamento, a foto também diz se é de antes ou de depois */
export function FotosComLegenda({ fotos, equipamentos, erro, mudar, aoCorrigir }: {
  fotos: FotoDoCartao[]; equipamentos: { id: string; nome: string }[]; erro?: string; mudar: MudarFotos; aoCorrigir: () => void;
}) {
  if (!fotos.length) return <p className="text-sm text-ink-muted">Nenhuma foto.</p>;
  const sugestao = sugestaoAntesDepois(fotos, equipamentos);
  const trocar = (id: string, v: Partial<FotoDoCartao>) => mudar((x) => ({ fotos: x.fotos.map((f) => (f.clientId === id ? { ...f, ...v } : f)) }));
  return (
    <div className="space-y-4">
    {sugestao && (
      <div className="flex items-center gap-3 rounded-lg border border-surface-border bg-surface-page px-3 py-2" data-sugestao-antes-depois>
        <p className="min-w-0 flex-1 text-sm text-ink">Sugestão: Antes e Depois nas fotos abaixo.</p>
        <Button type="button" variant="secondary" size="sm" className="min-h-11 shrink-0" data-confirmar-antes-depois
          onClick={() => mudar((x) => ({ fotos: x.fotos.map((f) => (sugestao[f.clientId] ? { ...f, de: sugestao[f.clientId] } : f)) }))}>Confirmar</Button>
      </div>
    )}
    <ul className="space-y-4" data-fotos-ja-feitas>
      {fotos.map((f, i) => (
        <li key={f.clientId} className="flex items-start gap-3">
          <Foto f={f} i={i} className="w-28 sm:w-32" onExcluir={() => mudar(semA(f.clientId))} />
          <div className="min-w-0 flex-1 space-y-2">
            <label className="block">
              <span className="mb-1 block text-xs text-ink-muted">Legenda</span>
              <Textarea rows={2} value={f.legenda ?? ""} maxLength={LEGENDA_MAX} placeholder={f.de ? legendaExecucao({ momento: f.de.momento, item: null }) : "Opcional"} aria-label={`Legenda da foto ${i + 1}`} data-legenda-foto
                onChange={(e) => { trocar(f.clientId, { legenda: e.target.value }); if (erro) aoCorrigir(); }} />
              {erro && legendaCurta(f) && <span role="alert" className="mt-1 block text-xs text-atrasado-texto">{erro}</span>}
            </label>
            {equipamentos.length > 0 && (
              <Select aria-label={`De onde é a foto ${i + 1}`} value={f.de ? `${f.de.momento}|${f.de.equipamentoId}` : ""} data-marcar-foto
                onChange={(e) => { const [momento, equipamentoId] = e.target.value.split("|"); trocar(f.clientId, { de: equipamentoId ? { equipamentoId, momento: momento as "ANTES" | "DEPOIS" } : undefined }); }}>
                <option value="">Foto geral</option>
                {equipamentos.flatMap((q) => (["ANTES", "DEPOIS"] as const).map((momento) => (
                  <option key={momento + q.id} value={`${momento}|${q.id}`}>{momento === "ANTES" ? "Antes" : "Depois"}{equipamentos.length > 1 ? `: ${q.nome}` : ""}</option>
                )))}
              </Select>
            )}
            {sugestao?.[f.clientId] && <p className="text-xs text-atencao-texto" data-sugestao-da-foto>Sugestão: {sugestao[f.clientId].momento === "ANTES" ? "Antes" : "Depois"}</p>}
          </div>
        </li>
      ))}
    </ul>
    </div>
  );
}
