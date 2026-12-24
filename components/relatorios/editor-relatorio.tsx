"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, RotateCcw, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Dica } from "@/components/ui/dica";
import { confirmar, toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { API_PERSONALIZADOS, SalvarPersonalizado, SEM_CONEXAO } from "@/components/financeiro/relatorios-personalizados";
import { MSG_PERSONALIZADO, urlParaSalvar, type PersonalizadoAberto } from "@/lib/financeiro/relatorios-personalizados";
import { MAX_COLUNAS, MAX_NIVEIS, ajustarReceita, ehGrupo, ehMedida, receitaParaUrl, type Campo, type Receita } from "@/lib/relatorios/montador";

const SELECT = "h-9 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink max-w-full";

/** Um campo escolhido: arrasta para mudar a ordem (também pelo teclado) e o X tira */
function Escolhido({ id, titulo, aoTirar }: { id: string; titulo: string; aoTirar?: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} data-campo-escolhido={id}
      className={cn("inline-flex items-center rounded-lg border border-surface-border bg-white text-sm text-ink", isDragging && "relative z-10 shadow-card-hover")}>
      <button type="button" {...attributes} {...listeners} aria-label={`Mover ${titulo}`} className="flex items-center gap-1 pl-1.5 py-1.5 pr-1 cursor-grab touch-none">
        <GripVertical className="w-4 h-4 text-ink-subtle" aria-hidden />{titulo}
      </button>
      {aoTirar && (
        <button type="button" onClick={aoTirar} aria-label={`Tirar ${titulo}`} className="p-1.5 rounded-r-lg text-ink-muted hover:text-ink hover:bg-surface-alt" data-tirar-campo={id}>
          <X className="w-3.5 h-3.5" aria-hidden />
        </button>
      )}
    </li>
  );
}

/** A lista de campos de um lado (linhas ou colunas), com o seletor que acrescenta */
function Campos({ id, titulo, ajuda, escolhidos, disponiveis, max, fixo, aoMudar }: {
  id: string; titulo: string; ajuda: string; escolhidos: Campo[]; disponiveis: Campo[]; max: number; fixo?: boolean; aoMudar: (ids: string[]) => void;
}) {
  const sensores = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const ids = escolhidos.map((c) => c.id);
  const soltar = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) aoMudar(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
  };
  const textos = disponiveis.filter(ehGrupo), valores = disponiveis.filter(ehMedida);
  return (
    <div data-campos-editor={id}>
      <p className="text-sm font-medium text-ink flex items-center gap-1">{titulo}<Dica rotulo={titulo} texto={ajuda} /></p>
      <DndContext id={`editor-${id}`} sensors={sensores} collisionDetection={closestCenter} onDragEnd={soltar}>
        <SortableContext items={ids} strategy={rectSortingStrategy}>
          <ul className="mt-1.5 flex flex-wrap items-center gap-2">
            {escolhidos.map((c) => <Escolhido key={c.id} id={c.id} titulo={c.titulo} aoTirar={fixo && ids.length === 1 ? undefined : () => aoMudar(ids.filter((x) => x !== c.id))} />)}
            {disponiveis.length > 0 && ids.length < max && (
              <li>
                <select className={SELECT} value="" aria-label={`Adicionar em ${titulo}`} data-adicionar-campo={id} onChange={(e) => { if (e.target.value) aoMudar([...ids, e.target.value]); }}>
                  <option value="">Adicionar campo</option>
                  {textos.length > 0 && valores.length > 0 ? (
                    <>
                      <optgroup label="Textos e datas">{textos.map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}</optgroup>
                      <optgroup label="Valores">{valores.map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}</optgroup>
                    </>
                  ) : disponiveis.map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}
                </select>
              </li>
            )}
          </ul>
        </SortableContext>
      </DndContext>
    </div>
  );
}

const GRAFICOS = [["", "Sem gráfico"], ["barras", "Barras"], ["linhas", "Linhas"]] as const;

/**
 * A edição do relatório (diferenças do Conta Azul, linhas 180 e 181): as linhas, as colunas, os totais e o gráfico. Cada
 * mudança vai para o endereço e a tabela embaixo já mostra o resultado; Salvar guarda na aba Personalizados.
 */
export function EditorRelatorio({ campos, receita, padrao, personalizado, nome }: {
  campos: Campo[]; receita: Receita; padrao: Receita; personalizado: PersonalizadoAberto | null; nome: string;
}) {
  const router = useRouter(), caminho = usePathname(), sp = useSearchParams();
  const { somenteLeitura } = usePermissoes();
  const [mudando, comecar] = useTransition();
  const [salvando, setSalvando] = useState(false);
  const porId = new Map(campos.map((c) => [c.id, c]));
  const dos = (ids: string[]) => ids.map((id) => porId.get(id)).filter((c): c is Campo => !!c);
  const grupos = campos.filter(ehGrupo), medidas = campos.filter(ehMedida);
  const agrupado = receita.linhas.length > 0;
  const naColuna = agrupado && !receita.detalhe ? medidas : campos;

  const ir = (m: Record<string, string | null>) => {
    const q = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(m)) { if (v === null) q.delete(k); else q.set(k, v); }
    q.delete("pagina");
    comecar(() => router.replace(`${caminho}?${q.toString()}`, { scroll: false }));
  };
  const mudar = (r: Partial<Receita>) => ir(receitaParaUrl(ajustarReceita(campos, { ...receita, ...r }, padrao), padrao));
  const podeGravar = !somenteLeitura && !!personalizado?.podeAlterar;

  async function salvar() {
    if (!personalizado) return;
    setSalvando(true);
    try {
      const url = urlParaSalvar(window.location.pathname, window.location.search, personalizado.periodoAtual);
      const r = await fetch(`${API_PERSONALIZADOS}/${personalizado.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, periodoAtual: personalizado.periodoAtual }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
      toast("Relatório salvo.");
      ir({ editar: null });
    } catch { toast(SEM_CONEXAO, "erro"); } finally { setSalvando(false); }
  }
  async function excluir() {
    if (!personalizado || !(await confirmar({ titulo: "Excluir relatório personalizado", mensagem: MSG_PERSONALIZADO.excluirPergunta, confirmarTexto: "Excluir", perigo: true }))) return;
    try {
      const r = await fetch(`${API_PERSONALIZADOS}/${personalizado.id}`, { method: "DELETE" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível excluir. Tente de novo.", "erro"); return; }
      toast(MSG_PERSONALIZADO.excluido);
      router.push("/financeiro/relatorios?aba=personalizados"); router.refresh();
    } catch { toast(SEM_CONEXAO, "erro"); }
  }

  return (
    <section className={cn("card px-4 py-3 space-y-4 print:hidden", mudando && "opacity-70")} aria-label="Editar relatório" aria-busy={mudando || undefined} data-editor-relatorio>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2 className="text-base font-semibold text-ink">Editar relatório</h2>
        <div className="flex items-center gap-2 flex-wrap">
          <button type="button" className="btn-secondary text-sm inline-flex items-center gap-1.5" onClick={() => ir(Object.fromEntries(Object.keys(receitaParaUrl(padrao, padrao)).map((k) => [k, null])))} data-restaurar-campos>
            <RotateCcw className="w-4 h-4" aria-hidden /> Restaurar campos
          </button>
          {podeGravar && (
            <button type="button" className="btn-secondary text-sm inline-flex items-center gap-1.5 text-atrasado" onClick={() => void excluir()} data-excluir-aberto><Trash2 className="w-4 h-4" aria-hidden /> Excluir</button>
          )}
          <button type="button" className="btn-secondary text-sm" onClick={() => ir({ editar: null })} data-fechar-edicao>Fechar edição</button>
          {podeGravar
            ? <button type="button" className="btn-primary text-sm" disabled={salvando} onClick={() => void salvar()} data-salvar-aberto>{salvando ? "Salvando…" : "Salvar"}</button>
            : <SalvarPersonalizado nome={personalizado?.nome ?? nome} rotulo="Salvar" principal aoSalvar={(id) => ir({ personalizado: id, editar: null })} />}
        </div>
      </div>
      <Campos id="linhas" titulo="Linhas" ajuda="Os campos que agrupam, do nível de fora para o de dentro. Sem nenhum, a tabela mostra um registro por linha." max={MAX_NIVEIS}
        escolhidos={dos(receita.linhas)} disponiveis={grupos.filter((c) => !receita.linhas.includes(c.id) && c.id !== receita.colunaPor)} aoMudar={(linhas) => mudar({ linhas })} />
      <Campos id="colunas" titulo="Colunas" ajuda="Os valores que o relatório soma. Sem agrupamento, também os textos e as datas de cada registro." max={MAX_COLUNAS} fixo
        escolhidos={dos(receita.colunas)} disponiveis={naColuna.filter((c) => !receita.colunas.includes(c.id) && !receita.linhas.includes(c.id))} aoMudar={(colunas) => mudar({ colunas })} />
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          <span className="flex items-center gap-1">Uma coluna por<Dica rotulo="Uma coluna por" texto="Abre a primeira coluna de valor em várias, uma por mês, cliente ou outro campo. Precisa de um campo em Linhas." /></span>
          <select className={cn(SELECT, "w-52 disabled:opacity-50")} disabled={!agrupado} value={receita.colunaPor ?? ""} onChange={(e) => mudar({ colunaPor: e.target.value || null })} data-coluna-por>
            <option value="">Nenhum campo</option>
            {grupos.filter((c) => !receita.linhas.includes(c.id)).map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Gráfico
          <select className={cn(SELECT, "w-40 disabled:opacity-50")} disabled={!agrupado} value={receita.grafico ?? ""} onChange={(e) => mudar({ grafico: (e.target.value || null) as Receita["grafico"] })} data-grafico-editor>
            {GRAFICOS.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
          </select>
        </label>
        <label className="inline-flex items-center gap-2 text-sm text-ink min-h-9">
          <input type="checkbox" checked={receita.totais} onChange={(e) => mudar({ totais: e.target.checked })} data-totais-editor /> Linha de total
        </label>
        <label className={cn("inline-flex items-center gap-2 text-sm text-ink min-h-9", (!agrupado || receita.colunaPor) && "opacity-50")}>
          <input type="checkbox" checked={receita.detalhe} disabled={!agrupado || !!receita.colunaPor} onChange={(e) => mudar({ detalhe: e.target.checked })} data-detalhe-editor /> Abrir cada registro
        </label>
      </div>
    </section>
  );
}
