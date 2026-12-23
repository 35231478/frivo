"use client";

/**
 * T5 (leva de campo 05/12) — DESVINCULAR equipamento da OS no app. Dois caminhos, a mesma ação (useDesvincular): o "⋯"
 * do equipamento e o arrasto da linha para a esquerda na lista (LinhaArrastavel), que só REVELA o botão. Sem nada
 * lançado: sai na hora, com "Desfazer" por alguns segundos (FaixaDesfazer). Com algo: a pergunta com as três saídas
 * (ModalDesvincular). As regras são as de lib/tecnico/desvincular (as mesmas do servidor).
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ArrowLeftRight, ChevronLeft, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/avisos";
import { useTecnico } from "@/components/tecnico/contexto";
import { ITEM_MENU_OS, PartesDoEquipamento } from "@/components/tecnico/os-moldura";
import { linhaDoEquipamento } from "@/lib/tecnico/equipamento-na-lista";
import { semTravessao } from "@/lib/tecnico/linha-os";
import {
  MOTIVO_TEXTO, destinosParaMover, msgSoResponsavel, nadaLancado, oQueExiste, podeDesvincular, textoOQueExiste,
  type Desvincular, type PodeDesvincular,
} from "@/lib/tecnico/desvincular";
import type { EquipamentoTela, ExecucaoTela, NovaOperacao, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

/** Quanto tempo o "Desfazer" fica na tela */
export const DESFAZER_MS = 6000;

/* ───────── "Desvinculado · Desfazer": uma faixa por vez, acima do rodapé ───────── */

interface Desfeita { id: number; texto: string; desfazer: () => Promise<void> }
let atual: Desfeita | null = null;
let proximoId = 1;
let timer: ReturnType<typeof setTimeout> | null = null;
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((f) => f());

/** Mostra a faixa com "Desfazer" (a anterior sai) */
export function mostrarDesfazer(texto: string, desfazer: () => Promise<void>, ms = DESFAZER_MS) {
  if (timer) clearTimeout(timer);
  const id = proximoId++;
  atual = { id, texto, desfazer };
  timer = setTimeout(() => { if (atual?.id === id) { atual = null; avisar(); } }, ms);
  avisar();
}
export function fecharDesfazer() {
  if (timer) clearTimeout(timer);
  atual = null;
  avisar();
}

export function FaixaDesfazer() {
  const d = useSyncExternalStore((f) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; }, () => atual, () => null);
  const [desfazendo, setDesfazendo] = useState(false);
  if (!d) return null;
  return (
    <div className="fixed inset-x-0 z-30 px-4 pointer-events-none" style={{ bottom: "calc(var(--tec-rodape, 5rem) + 0.5rem)" }} role="status" data-faixa-desfazer>
      <div className="max-w-2xl mx-auto pointer-events-auto rounded-card bg-ink text-white shadow-elevated flex items-center gap-3 pl-4 pr-1 min-h-[52px]">
        <span className="flex-1 min-w-0 truncate text-base">{d.texto}</span>
        <button type="button" disabled={desfazendo} data-desfazer
          onClick={async () => { setDesfazendo(true); try { fecharDesfazer(); await d.desfazer(); } finally { setDesfazendo(false); } }}
          className="shrink-0 min-h-[44px] px-4 text-base font-bold text-primary-200 touch-target">Desfazer</button>
      </div>
    </div>
  );
}

/* ───────── A ação ───────── */

type Registrar = (ops: NovaOperacao[]) => Promise<void>;

/**
 * O desvincular de um equipamento: quem pode (o retrato diz se foi vinculado em campo, por quem e se há colega nele),
 * na hora (sem nada lançado, com o Desfazer) ou pela pergunta. `depois` = o que a tela faz quando o equipamento saiu.
 */
export function useDesvincular({ r, x, registrar }: { r?: RetratoAtividade; x: ExecucaoTela; registrar: Registrar }) {
  const { motor } = useTecnico();
  const atividadeId = x.atividade.id;
  const [pergunta, setPergunta] = useState<{ e: EquipamentoTela; colegas: string[]; depois?: () => void } | null>(null);
  const regra = (e: EquipamentoTela): PodeDesvincular =>
    (r ? podeDesvincular(x, e, { ligado: !!r.desvincular, lider: !!r.desvincular?.lider }) : { pode: false, motivo: "desligado" });

  async function gravar(d: Desvincular) {
    await registrar([{ tipo: "desvincularEquipamento", atividadeId, dados: d }]);
  }

  async function pedir(e: EquipamentoTela, depois?: () => void) {
    const p = regra(e);
    if (!p.pode) { toast(MOTIVO_TEXTO[p.motivo], "erro"); return; }
    // Colega com fotos ou respostas no equipamento: só o responsável confirma
    if (p.precisaResponsavel) { toast(msgSoResponsavel(p.colegas), "erro"); return; }
    if (!nadaLancado(oQueExiste(e, x.materiais ?? []))) { setPergunta({ e, colegas: p.colegas, depois }); return; }
    const equipamentoId = e.equipamento.id;
    await gravar({ equipamentoId, modo: "desvincular" });
    depois?.();
    mostrarDesfazer("Desvinculado", async () => {
      // Ainda no aparelho: sai da fila; já subiu: vincula de novo (o equipamento continua cadastrado no local)
      const op = motor && (await motor.banco.filaDaAtividade(atividadeId))
        .filter((o) => o.tipo === "desvincularEquipamento" && o.dados.equipamentoId === equipamentoId).pop();
      if (motor && op?.seq !== undefined && op.estado !== "enviada" && (await motor.retirarPendentes([op.seq]))) return;
      await registrar([{ tipo: "vincular", atividadeId, equipamentoIds: [equipamentoId] }]);
    });
  }

  const modal = pergunta && (
    <ModalDesvincular x={x} e={pergunta.e} colegas={pergunta.colegas} onFechar={() => setPergunta(null)}
      onEscolher={async (d) => {
        await gravar(d);
        const destino = d.destinoId ? x.equipamentos.find((q) => q.equipamento.id === d.destinoId) : null;
        toast(destino ? `Movido para ${semTravessao(destino.equipamento.titulo)}` : "Equipamento removido. Registros excluídos.");
        const depois = pergunta.depois;
        setPergunta(null);
        depois?.();
      }} />
  );
  return { regra, pedir, modal };
}

/* ───────── A pergunta: mover, apagar ou voltar ───────── */

export function ModalDesvincular({ x, e, colegas, onFechar, onEscolher }: {
  x: ExecucaoTela; e: EquipamentoTela; colegas: string[]; onFechar: () => void; onEscolher: (d: Desvincular) => Promise<void>;
}) {
  const [mover, setMover] = useState(false);
  const [gravando, setGravando] = useState(false);
  const existe = oQueExiste(e, x.materiais ?? []);
  const destinos = destinosParaMover(x, e.equipamento.id);
  const escolher = async (d: Desvincular) => { setGravando(true); try { await onEscolher(d); } finally { setGravando(false); } };
  return (
    <Modal aberto folha titulo={mover ? "Mover para" : "Remover desta OS?"} onFechar={onFechar}>
      {!mover ? (
        <div className="space-y-2" data-pergunta-desvincular={e.equipamento.id}>
          <p className="text-base font-semibold text-ink" data-o-que-existe>{textoOQueExiste(existe)}</p>
          {colegas.length > 0 && <p className="text-sm font-semibold text-ink" data-colegas-desvincular>Inclui registros de {colegas.join(", ")}</p>}
          <button type="button" disabled={gravando || !destinos.length} onClick={() => setMover(true)} data-mover-equipamento className={cn(ITEM_MENU_OS, "disabled:opacity-40")}>
            <ArrowLeftRight className="w-5 h-5 text-ink-muted" aria-hidden /> Mover para outro equipamento
          </button>
          <button type="button" disabled={gravando} onClick={() => void escolher({ equipamentoId: e.equipamento.id, modo: "apagar" })} data-desvincular-apagar
            className={cn(ITEM_MENU_OS, "text-atrasado")}>
            <Trash2 className="w-5 h-5" aria-hidden /> Remover e excluir os registros
          </button>
          <button type="button" onClick={onFechar} data-voltar-desvincular className={ITEM_MENU_OS}>
            <ChevronLeft className="w-5 h-5 text-ink-muted" aria-hidden /> Voltar
          </button>
        </div>
      ) : (
        <div className="space-y-2" data-destinos-mover>
          <ul className="rounded-card border border-surface-border divide-y divide-surface-border overflow-hidden">
            {destinos.map(({ e: d, conflito }) => (
              <li key={d.equipamento.id}>
                <button type="button" disabled={gravando || conflito} data-destino-mover={d.equipamento.id}
                  onClick={() => void escolher({ equipamentoId: e.equipamento.id, modo: "mover", destinoId: d.equipamento.id })}
                  className="w-full text-left px-4 py-3 min-h-[56px] flex items-center gap-3 active:bg-surface-alt disabled:opacity-50 touch-target">
                  {/* g3-53: a linha padrão do equipamento (a sala em destaque; o bloco, o tipo, a marca e a TAG embaixo) */}
                  {(() => {
                    const l = linhaDoEquipamento(d.equipamento);
                    return (
                      <span className="min-w-0 flex-1 leading-snug">
                        <span className="block text-base font-semibold text-ink truncate">{l.sala}</span>
                        <span className="block text-sm text-ink-muted break-words"><PartesDoEquipamento l={l} classeTag="text-ink" /></span>
                      </span>
                    );
                  })()}
                  {conflito && <span className="shrink-0 text-sm text-ink-muted" data-conflito-mover>Mesmos itens</span>}
                </button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setMover(false)} data-voltar-mover className={ITEM_MENU_OS}>
            <ChevronLeft className="w-5 h-5 text-ink-muted" aria-hidden /> Voltar
          </button>
        </div>
      )}
    </Modal>
  );
}

/* ───────── A linha que arrasta para a esquerda ───────── */

/** Largura do botão revelado; arrastar além da metade dele deixa a linha aberta */
export const LARGURA_ACAO_PX = 120;

/**
 * Uma linha da lista que, arrastada para a esquerda, revela UM botão (o arrasto não faz a ação). Tocar fora fecha;
 * tocar na linha aberta só fecha (não abre o equipamento). Uma aberta por vez (`aberta` vem da lista).
 */
export function LinhaArrastavel({ aberta, onAbrir, onFechar, acao, children, id, cartao }: {
  aberta: boolean; onAbrir: () => void; onFechar: () => void; id: string;
  acao: { rotulo: string; perigo?: boolean; onClick: () => void } | null;
  children: React.ReactNode;
  /** Item 17: a linha é um cartão (cantos arredondados): o botão revelado acompanha os cantos */
  cartao?: boolean;
}) {
  const raiz = useRef<HTMLDivElement>(null);
  const toque = useRef<{ x: number; y: number; dx: number; moveu: boolean } | null>(null);
  const engolirClique = useRef(false);
  const [arraste, setArraste] = useState<number | null>(null);

  useEffect(() => {
    if (!aberta) return;
    const fora = (ev: Event) => { if (!raiz.current?.contains(ev.target as Node)) onFechar(); };
    document.addEventListener("pointerdown", fora);
    return () => document.removeEventListener("pointerdown", fora);
  }, [aberta, onFechar]);

  const base = aberta ? -LARGURA_ACAO_PX : 0;
  function aoApertar(ev: React.PointerEvent) {
    engolirClique.current = false;
    if (!acao) return;
    toque.current = { x: ev.clientX, y: ev.clientY, dx: 0, moveu: false };
  }
  function aoMover(ev: React.PointerEvent) {
    const t = toque.current;
    if (!t) return;
    const dx = ev.clientX - t.x, dy = ev.clientY - t.y;
    if (!t.moveu && Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 12) { toque.current = null; setArraste(null); return; } // a lista rolando
    if (!t.moveu && Math.abs(dx) < 8) return;
    t.moveu = true;
    t.dx = dx;
    setArraste(Math.max(-LARGURA_ACAO_PX - 16, Math.min(0, base + dx)));
  }
  function soltar(vale = true) {
    const t = toque.current;
    toque.current = null;
    setArraste(null);
    if (!t || !t.moveu) return;
    engolirClique.current = true;
    if (!vale) return;
    if (base + t.dx <= -LARGURA_ACAO_PX / 2) onAbrir(); else onFechar();
  }

  const deslocamento = arraste ?? base;
  return (
    <div ref={raiz} className={cn("relative overflow-hidden", cartao && "rounded-card")} data-linha-arrastavel={id} data-aberta={aberta || undefined}>
      {acao && deslocamento < 0 && (
        <button type="button" onClick={() => { onFechar(); acao.onClick(); }} data-acao-arraste={id}
          className={cn("absolute inset-y-0 right-0 flex items-center justify-center px-3 text-base font-semibold text-white touch-target", acao.perigo ? "bg-atrasado" : "bg-ink-muted")}
          style={{ width: LARGURA_ACAO_PX }}>
          {acao.rotulo}
        </button>
      )}
      <div onPointerDown={aoApertar} onPointerMove={aoMover} onPointerUp={() => soltar()} onPointerCancel={() => soltar(false)}
        onClickCapture={(ev) => {
          if (engolirClique.current || aberta) { engolirClique.current = false; ev.preventDefault(); ev.stopPropagation(); if (aberta) onFechar(); }
        }}
        style={deslocamento ? { transform: `translateX(${deslocamento}px)` } : undefined}
        className={cn("relative bg-white touch-pan-y", cartao && "rounded-card", arraste === null && "transition-transform duration-150")}>
        {children}
      </div>
    </div>
  );
}
