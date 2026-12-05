"use client";

/**
 * T2 (20): a aba Fotos da OS no app — "Tirar foto" e "Escolher da galeria" (várias). A foto vem PRIMEIRO; depois o
 * técnico diz, uma vez para o lote, a que se referem e (se quiser) a legenda. A galeria some quando a empresa só
 * aceita foto da câmera; a foto da galeria leva a marca de origem e a data em que foi tirada.
 */
import { useRef, useState } from "react";
import { Camera, Images, Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { confirmar, toast } from "@/components/ui/avisos";
import { Miniatura, processarFoto, type MarcaFoto } from "@/components/tecnico/captura";
import { useTecnico } from "@/components/tecnico/contexto";
import { fotoTiradaAgora, MSG_SO_CAMERA } from "@/lib/tecnico/camera";
import { novoClientId } from "@/lib/tecnico/offline/motor";
import { LEGENDA_MAX, MSG_LEGENDA, REFERENCIA_GERAL } from "@/lib/os/galeria";
import { legendaAceita, operacoesDoLote, type FotoDoLote } from "@/lib/tecnico/fotos-os";
import type { ConfigApp } from "@/lib/tecnico/config-app";
import type { ExecucaoTela, NovaOperacao } from "@/lib/tecnico/offline/tipos";

const BARRA = "flex rounded-card border border-surface-border bg-white overflow-hidden divide-x divide-surface-border";
// Rótulo curto numa linha só (a 390 px, "Escolher da galeria" quebrava em duas ao lado de "Tirar foto")
const ACAO = "flex-1 min-w-0 min-h-[52px] px-2 py-3 text-base font-semibold text-ink whitespace-nowrap inline-flex items-center justify-center gap-2 active:bg-surface-alt touch-target disabled:opacity-50";
const ROTULO_GALERIA = "Da galeria";
const MSG_LER = "Não foi possível ler a foto. Tente de novo.";

/** Lê uma foto escolhida: a da câmera fica com a hora de agora; a da galeria, com a data original (EXIF ou do arquivo) */
async function lerFoto(f: File, config: ConfigApp, marca: MarcaFoto, daGaleria: boolean): Promise<FotoDoLote> {
  if (!daGaleria) return { id: novoClientId(), dataUrl: await processarFoto(f, config, marca) };
  const { dataOriginalDaFoto } = await import("@/lib/tecnico/foto-app");
  const quando = await dataOriginalDaFoto(f);
  return { id: novoClientId(), dataUrl: await processarFoto(f, config, marca, quando), galeria: { tiradaEm: quando ? quando.toISOString() : null } };
}

/** Os dois botões ("Tirar foto" e "Da galeria") e as entradas de arquivo; entrega o lote lido */
export function BotoesFotoOs({ marca, onLote, mais }: { marca: MarcaFoto; onLote: (fotos: FotoDoLote[]) => void; /** dentro do lote: rótulos de "mais" */ mais?: boolean }) {
  const { config } = useTecnico();
  const camera = useRef<HTMLInputElement>(null);
  const galeria = useRef<HTMLInputElement>(null);
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  async function ler(arquivos: File[], daGaleria: boolean) {
    if (!arquivos.length) return;
    setLendo(true); setErro(null);
    try {
      const lote: FotoDoLote[] = [];
      for (const f of arquivos) {
        // Pela câmera, mas o arquivo é antigo (o aparelho abriu a galeria): é foto da galeria — se a empresa deixa
        const antiga = !daGaleria && !fotoTiradaAgora(f);
        if (antiga && config.fotoSomenteCamera) { setErro(MSG_SO_CAMERA); continue; }
        lote.push(await lerFoto(f, config, marca, daGaleria || antiga));
      }
      if (lote.length) onLote(lote);
    } catch {
      setErro(MSG_LER);
    } finally { setLendo(false); }
  }
  const aoEscolher = (daGaleria: boolean) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const arquivos = Array.from(e.target.files ?? []);
    e.target.value = "";
    void ler(arquivos, daGaleria);
  };
  return (
    <div className="space-y-1">
      <div className={BARRA} data-botoes-foto-os>
        <button type="button" disabled={lendo} onClick={() => camera.current?.click()} className={ACAO} data-foto-os-camera>
          {lendo ? <Loader2 className="w-5 h-5 animate-spin" aria-hidden /> : <Camera className="w-5 h-5 text-primary-700" aria-hidden />} {mais ? "Tirar mais" : "Tirar foto"}
        </button>
        {!config.fotoSomenteCamera && (
          <button type="button" disabled={lendo} onClick={() => galeria.current?.click()} className={ACAO} data-foto-os-galeria
            aria-label={mais ? "Escolher mais fotos da galeria" : "Escolher fotos da galeria"}>
            <Images className="w-5 h-5 text-primary-700" aria-hidden /> {ROTULO_GALERIA}
          </button>
        )}
      </div>
      {erro && <p className="text-sm text-atrasado" role="alert" data-erro-foto>{erro}</p>}
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" data-foto-os-camera-input onChange={aoEscolher(false)} />
      {!config.fotoSomenteCamera && (
        <input ref={galeria} type="file" accept="image/*" multiple className="hidden" data-foto-os-galeria-input onChange={aoEscolher(true)} />
      )}
    </div>
  );
}

/** O lote lido: as miniaturas, a que se referem (obrigatório) e a legenda (opcional) — uma vez para todas */
export function ModalLoteFotos({ x, marca, lote, onMais, onTirar, onFechar, registrar }: {
  x: ExecucaoTela; marca: MarcaFoto; lote: FotoDoLote[];
  onMais: (fotos: FotoDoLote[]) => void; onTirar: (id: string) => void; onFechar: () => void;
  registrar: (ops: NovaOperacao[]) => Promise<void>;
}) {
  const [referencia, setReferencia] = useState("");
  const [legenda, setLegenda] = useState("");
  const [gravando, setGravando] = useState(false);
  const pronta = !!referencia && legendaAceita(legenda) && lote.length > 0;
  async function salvar() {
    if (!pronta) return;
    setGravando(true);
    try {
      await registrar(operacoesDoLote(x.atividade.id, lote, referencia, legenda));
      const n = lote.length;
      const off = typeof navigator !== "undefined" && !navigator.onLine;
      toast(off ? "Guardado no aparelho: sobe sozinho quando houver sinal." : n === 1 ? "Foto adicionada à OS." : `${n} fotos adicionadas à OS.`);
      onFechar();
    } finally { setGravando(false); }
  }
  async function descartar() {
    if (lote.length && !(await confirmar({ titulo: "Descartar as fotos?", mensagem: "As fotos tiradas agora não entram na OS.", perigo: true, confirmarTexto: "Descartar" }))) return;
    onFechar();
  }
  return (
    <Modal aberto titulo={lote.length === 1 ? "1 foto" : `${lote.length} fotos`} onFechar={descartar}>
      <div className="space-y-4" data-modal-foto-servico>
        <div className="flex flex-wrap gap-3" data-lote-fotos>
          {lote.map((f, i) => (
            <span key={f.id} data-lote-foto data-da-galeria={f.galeria ? "" : undefined}>
              <Miniatura src={f.dataUrl} alt={`foto ${i + 1}`} pendente onRemover={() => onTirar(f.id)} jaConfirma />
            </span>
          ))}
        </div>
        <BotoesFotoOs marca={marca} onLote={onMais} mais />
        <label className="block space-y-1">
          <span className="text-sm font-semibold text-ink">A que se referem? <span className="text-atrasado">*</span></span>
          <select value={referencia} onChange={(e) => setReferencia(e.target.value)} aria-label="A que as fotos se referem" data-referencia
            className="w-full rounded-card border border-surface-border bg-white px-3 py-3 text-base">
            <option value="">Escolha…</option>
            {x.equipamentos.map((e) => (
              <option key={e.equipamento.id} value={e.equipamento.id}>{[e.equipamento.titulo, e.equipamento.fabricante, e.equipamento.tag && `TAG ${e.equipamento.tag}`, e.equipamento.local].filter(Boolean).join(" — ")}</option>
            ))}
            <option value={REFERENCIA_GERAL}>Geral da OS (não é de um equipamento)</option>
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-semibold text-ink">Legenda (opcional)</span>
          <input value={legenda} onChange={(e) => setLegenda(e.target.value)} maxLength={LEGENDA_MAX} aria-label="Legenda das fotos" data-legenda
            placeholder="Ex.: placa da condensadora" className="w-full rounded-card border border-surface-border px-3 py-3 text-base" />
          {!legendaAceita(legenda) && <span className="block text-sm text-atrasado" data-legenda-curta>{MSG_LEGENDA}</span>}
        </label>
        <button type="button" disabled={!pronta || gravando} onClick={salvar} data-salvar-foto-servico
          className="w-full rounded-card bg-primary-600 text-white py-4 text-base font-bold disabled:opacity-40 touch-target">
          {lote.length > 1 ? `Adicionar à OS (${lote.length})` : "Adicionar à OS"}
        </button>
      </div>
    </Modal>
  );
}
