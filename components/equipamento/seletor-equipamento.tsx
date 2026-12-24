"use client";

/**
 * A27 — o SELETOR DE EQUIPAMENTO, um só para o app (o chat hoje; a sessão App pode usar o mesmo): tela cheia em portal
 * no body (no iPhone, nada preso ao rodapé). Busca pela sala, TAG, QR ou marca, com o leitor de QR; sugestões no topo
 * (o aberto na execução, o último do chat, o do QR da foto); os resultados agrupados pelo bloco, com a SALA em letra
 * grande, o equipamento pequeno e a miniatura da foto do cadastro; "Sem equipamento" à parte, no fim.
 * Regras puras: lib/equipamento/seletor.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, QrCode, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { CAMADA } from "@/lib/ui/camadas";
import { registrarVoltar } from "@/components/ui/camadas";
import { IconeEquipamento } from "@/components/equipamento/icone-equipamento";
import { ScannerQR } from "@/components/os/scanner-qr";
import { bateBusca, gruposPorBloco, ROTULO_SUGESTAO, sugestoesDoSeletor, type OpcaoEquipamento } from "@/lib/equipamento/seletor";
import { SemResultado } from "@/components/ui/sem-dado";

export const ROTULO_SEM_EQUIPAMENTO_SELETOR = "Sem equipamento";
export const MSG_QR_FORA = "Este QR não é de um equipamento desta OS.";

export interface OpcaoSeletor extends OpcaoEquipamento {
  /** O ícone do tipo (lib/equipamento/icones), sem foto do cadastro */
  icone?: string | null;
}

export function SeletorEquipamento({ titulo = "Equipamento", opcoes, valor, sugestoes, urlFoto, resolverQr, onEscolher, onFechar }: {
  titulo?: string;
  opcoes: readonly OpcaoSeletor[];
  /** O marcado (null = "Sem equipamento"; undefined = nenhum) */
  valor: string | null | undefined;
  sugestoes?: { execucao?: string | null; chat?: string | null; qr?: string | null };
  /** A miniatura da foto do cadastro (só para quem `temFoto`) */
  urlFoto?: (id: string) => string;
  /** O valor lido no QR → o equipamento da lista (null = não é daqui). Sem isso, não há leitor de QR */
  resolverQr?: (valor: string) => string | null;
  onEscolher: (id: string | null) => void;
  onFechar: () => void;
}) {
  const [busca, setBusca] = useState("");
  const [lendo, setLendo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  // A miniatura que não veio (sem sinal, sem permissão): o ícone do tipo no lugar
  const [semFoto, setSemFoto] = useState<ReadonlySet<string>>(new Set());
  // O voltar do aparelho fecha o seletor (e não a tela de baixo)
  const fechar = useRef(onFechar);
  fechar.current = onFechar;
  useEffect(() => registrarVoltar({ fechar: () => fechar.current() }), []);

  const achados = useMemo(() => opcoes.filter((o) => bateBusca(o, busca)), [opcoes, busca]);
  const grupos = useMemo(() => gruposPorBloco(achados), [achados]);
  const topo = busca.trim() ? [] : sugestoesDoSeletor(opcoes, sugestoes ?? {});
  const escolher = (id: string | null) => { onEscolher(id); onFechar(); };

  function lido(v: string) {
    setLendo(false);
    const id = resolverQr?.(v) ?? null;
    if (id) escolher(id);
    else setAviso(MSG_QR_FORA);
  }

  const linha = (o: OpcaoSeletor, motivo?: string) => {
    const marcado = valor === o.id;
    return (
      <li key={`${motivo ?? "g"}-${o.id}`}>
        <button type="button" role="radio" aria-checked={marcado} aria-label={o.titulo} onClick={() => escolher(o.id)} data-opcao-equipamento={o.id} data-sugestao={motivo}
          className={cn("w-full flex items-center gap-3 px-4 py-2.5 text-left active:bg-surface-alt touch-target", marcado && "bg-primary-50")}>
          <span className="w-12 h-12 shrink-0 rounded-lg border border-surface-border bg-surface-alt overflow-hidden inline-flex items-center justify-center text-ink-muted">
            {o.temFoto && urlFoto && !semFoto.has(o.id)
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={urlFoto(o.id)} alt="" loading="lazy" className="w-full h-full object-cover" data-miniatura-cadastro
                onError={() => setSemFoto((s) => new Set(s).add(o.id))} />
              : <IconeEquipamento icone={o.icone} className="w-6 h-6" />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold text-ink truncate" data-sala>{o.sala || o.titulo}</span>
            <span className="block text-xs text-ink-muted truncate" data-detalhe-equipamento>
              {[o.equipamento, o.tag && `TAG ${o.tag}`, o.marca].filter(Boolean).join(" · ")}
            </span>
          </span>
          {motivo && <span className="shrink-0 rounded-full bg-surface-alt px-2 py-0.5 text-[11px] font-semibold text-ink-muted">{motivo}</span>}
          {marcado && <Check className="w-5 h-5 shrink-0 text-primary-700" aria-hidden />}
        </button>
      </li>
    );
  };

  if (typeof document === "undefined") return null;
  return createPortal(
    <div className={cn("fixed inset-0 h-[100dvh] bg-white flex flex-col", CAMADA.modal)} role="dialog" aria-modal="true" aria-label={titulo} data-seletor-equipamento>
      <div className="flex items-center gap-1 pl-1 pr-3 pt-[env(safe-area-inset-top)] border-b border-surface-border">
        <button type="button" onClick={onFechar} aria-label="Fechar" className="inline-flex items-center justify-center touch-target" data-fechar-seletor><X className="w-6 h-6" /></button>
        <p className="flex-1 min-w-0 text-base font-bold truncate">{titulo}</p>
      </div>
      <div className="flex items-center gap-2 px-4 py-2">
        <label className="flex-1 min-w-0 flex items-center gap-2 rounded-card border border-surface-border px-3">
          <Search className="w-4 h-4 text-ink-muted shrink-0" aria-hidden />
          <input value={busca} onChange={(e) => { setBusca(e.target.value); setAviso(null); }} placeholder="Sala, TAG, QR ou marca" aria-label="Pesquisar equipamento"
            className="flex-1 min-w-0 py-2.5 text-base bg-transparent focus:outline-none" data-busca-equipamento />
        </label>
        {resolverQr && (
          <button type="button" onClick={() => { setAviso(null); setLendo(true); }} aria-label="Ler o QR do equipamento" title="Ler o QR"
            className="shrink-0 rounded-card border border-surface-border w-11 h-11 inline-flex items-center justify-center text-ink touch-target" data-ler-qr-seletor>
            <QrCode className="w-5 h-5" />
          </button>
        )}
      </div>
      {aviso && <p className="px-4 pb-2 text-sm text-atrasado" role="alert" data-aviso-seletor>{aviso}</p>}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">
        {topo.length > 0 && (
          <section data-sugestoes-equipamento>
            <h3 className="px-4 pt-2 pb-1 text-xs font-semibold text-ink-muted">Sugestões</h3>
            <ul role="radiogroup" aria-label="Sugestões">{topo.map((s) => linha(s.opcao, ROTULO_SUGESTAO[s.motivo]))}</ul>
          </section>
        )}
        {grupos.map((g) => (
          <section key={g.bloco ?? ""} data-bloco={g.bloco ?? ""}>
            <h3 className="px-4 pt-3 pb-1 text-xs font-semibold text-ink-muted">{g.bloco ?? (grupos.length > 1 ? "Sem bloco" : "Equipamentos")}</h3>
            <ul role="radiogroup" aria-label={g.bloco ?? "Equipamentos"}>{g.itens.map((o) => linha(o))}</ul>
          </section>
        ))}
        {!achados.length && <SemResultado compacto busca={busca.trim()} rotulo="Limpar pesquisa" onLimpar={() => setBusca("")} data-busca-vazia />}
        <div className="mt-3 border-t border-surface-border">
          <button type="button" role="radio" aria-checked={valor === null} onClick={() => escolher(null)} data-opcao-equipamento="sem"
            className={cn("w-full flex items-center gap-3 px-4 py-3.5 text-left text-base font-semibold text-ink active:bg-surface-alt touch-target", valor === null && "bg-primary-50")}>
            <span className="flex-1">{ROTULO_SEM_EQUIPAMENTO_SELETOR}</span>
            {valor === null && <Check className="w-5 h-5 text-primary-700" aria-hidden />}
          </button>
        </div>
      </div>
      {lendo && <ScannerQR titulo="Ler o QR do equipamento" onLer={lido} onFechar={() => setLendo(false)} />}
    </div>,
    document.body,
  );
}
