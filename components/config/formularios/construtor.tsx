"use client";

import { useEffect, useRef, useState } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { CheckSquare, Copy, GripVertical, Hash, ListChecks, PenLine, Camera, Plus, Smartphone, Trash2, Type, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { CampoFormulario } from "@/components/os/execucao-equipamento";
import { cn } from "@/lib/utils";
import {
  TIPOS_ESSENCIAIS, TIPOS_PERGUNTA, configNumero, duplicarPergunta, mover, novaPergunta, opcoesDaEscolha, opcoesDoNumero,
  tipoDaPergunta, trocarTipo, type CampoPergunta, type TipoPergunta,
} from "@/lib/formularios/perguntas";

/** A pergunta na tela: o campo + uma chave local estável (a pergunta nova ainda não tem id) */
export type PerguntaTela = CampoPergunta & { _k: string };

let seq = 0;
export const chaveNova = () => `p${++seq}`;
export const comChave = (c: CampoPergunta): PerguntaTela => ({ ...c, _k: chaveNova() });

const ICONE: Partial<Record<TipoPergunta, typeof Type>> = {
  SIM_NAO_ATENCAO: CheckSquare, TEXTO_CURTO: Type, NUMERO: Hash, MULTIPLA_ESCOLHA: ListChecks, FOTO: Camera, ASSINATURA: PenLine,
};

/**
 * O construtor das perguntas: a lista (arrastar para reordenar, duplicar, excluir), "adicionar com um clique" pelos
 * tipos essenciais e a prévia do celular, que usa o MESMO componente do app do técnico (o que se vê é o que ele vê).
 */
export function ConstrutorPerguntas({ perguntas, onChange, somenteLeitura, nomeFormulario }: {
  perguntas: PerguntaTela[]; onChange: (p: PerguntaTela[]) => void; somenteLeitura: boolean; nomeFormulario: string;
}) {
  const [vista, setVista] = useState<"perguntas" | "previa">("perguntas");
  const [focar, setFocar] = useState<string | null>(null);
  const refs = useRef(new Map<string, HTMLInputElement>());
  const sensores = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  useEffect(() => {
    if (!focar) return;
    refs.current.get(focar)?.focus();
    setFocar(null);
  }, [focar]);

  const atualizar = (k: string, f: (c: PerguntaTela) => PerguntaTela) => onChange(perguntas.map((c) => (c._k === k ? f(c) : c)));
  function adicionar(tipo: TipoPergunta) {
    const nova = comChave(novaPergunta(tipo, perguntas.length + 1));
    onChange([...perguntas, nova]);
    setFocar(nova._k);
  }
  function duplicar(i: number) {
    const copia = { ...duplicarPergunta(perguntas[i]), _k: chaveNova() };
    const n = [...perguntas.slice(0, i + 1), copia, ...perguntas.slice(i + 1)];
    onChange(n.map((c, j) => ({ ...c, ordem: j + 1 })));
    setFocar(copia._k);
  }
  const excluir = (i: number) => onChange(perguntas.filter((_, j) => j !== i).map((c, j) => ({ ...c, ordem: j + 1 })));
  function aoSoltar(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const de = perguntas.findIndex((c) => c._k === e.active.id);
    const para = perguntas.findIndex((c) => c._k === e.over!.id);
    onChange(mover(perguntas, de, para));
  }

  return (
    <div className="space-y-3" data-construtor>
      {/* Celular e tablet: Perguntas | Prévia; no desktop a prévia fica ao lado */}
      <div className="lg:hidden inline-flex rounded-lg border border-surface-border p-0.5 bg-surface-alt text-sm" role="tablist" aria-label="Perguntas ou prévia">
        <button type="button" role="tab" aria-selected={vista === "perguntas"} onClick={() => setVista("perguntas")} data-aba-perguntas
          className={cn("px-3 py-1 rounded-md", vista === "perguntas" ? "bg-white shadow-sm text-ink font-medium" : "text-ink-muted")}>Perguntas</button>
        <button type="button" role="tab" aria-selected={vista === "previa"} onClick={() => setVista("previa")} data-aba-previa
          className={cn("px-3 py-1 rounded-md inline-flex items-center gap-1", vista === "previa" ? "bg-white shadow-sm text-ink font-medium" : "text-ink-muted")}><Smartphone className="w-3.5 h-3.5" aria-hidden /> Prévia</button>
      </div>

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-6 lg:items-start">
        <fieldset disabled={somenteLeitura} className={cn("space-y-3 min-w-0", vista === "previa" && "hidden lg:block")} data-lista-perguntas>
          {perguntas.length === 0 ? (
            <p className="text-sm text-ink-muted border border-dashed border-surface-border rounded-lg px-3 py-6 text-center" data-sem-perguntas>
              {somenteLeitura ? "Sem perguntas." : "Escolha abaixo o tipo da primeira pergunta."}
            </p>
          ) : (
            <DndContext sensors={sensores} collisionDetection={closestCenter} onDragEnd={aoSoltar}>
              <SortableContext items={perguntas.map((c) => c._k)} strategy={verticalListSortingStrategy}>
                <ol className="space-y-2">
                  {perguntas.map((c, i) => (
                    <LinhaPergunta key={c._k} c={c} n={i + 1} somenteLeitura={somenteLeitura}
                      refInput={(el) => { if (el) refs.current.set(c._k, el); else refs.current.delete(c._k); }}
                      onChange={(f) => atualizar(c._k, f)} onDuplicar={() => duplicar(i)} onExcluir={() => excluir(i)} />
                  ))}
                </ol>
              </SortableContext>
            </DndContext>
          )}

          {!somenteLeitura && (
            <div className="flex flex-wrap items-center gap-1.5" data-paleta-perguntas>
              <span className="text-xs text-ink-muted mr-1">Adicionar:</span>
              {TIPOS_ESSENCIAIS.map((t) => {
                const Icone = ICONE[t.id] ?? Plus;
                return (
                  <button key={t.id} type="button" onClick={() => adicionar(t.id)} data-adicionar-pergunta={t.id}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-white px-2.5 py-1.5 text-xs text-ink hover:border-acento hover:text-acento">
                    <Icone className="w-3.5 h-3.5" aria-hidden /> {t.rotulo}
                  </button>
                );
              })}
            </div>
          )}
        </fieldset>

        <div className={cn("lg:sticky lg:top-0", vista === "perguntas" && "hidden lg:block")}>
          <PreviaCelular perguntas={perguntas} nome={nomeFormulario} />
        </div>
      </div>
    </div>
  );
}

function LinhaPergunta({ c, n, somenteLeitura, refInput, onChange, onDuplicar, onExcluir }: {
  c: PerguntaTela; n: number; somenteLeitura: boolean; refInput: (el: HTMLInputElement | null) => void;
  onChange: (f: (c: PerguntaTela) => PerguntaTela) => void; onDuplicar: () => void; onExcluir: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: c._k, disabled: somenteLeitura });
  const tipo = tipoDaPergunta(c);
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} data-campo-formulario data-pergunta={n} data-tipo-pergunta={tipo}
      className={cn("bg-white border border-surface-border rounded-lg p-2 space-y-2", isDragging && "relative z-10 shadow-lg")}>
      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
        {!somenteLeitura && (
          <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={`Arrastar a pergunta ${n}`} title="Arrastar para reordenar" data-arrastar-pergunta
            className="p-1 -ml-1 text-ink-subtle hover:text-ink cursor-grab active:cursor-grabbing touch-none"><GripVertical className="w-4 h-4" aria-hidden /></button>
        )}
        <span className="text-xs text-ink-muted w-4 shrink-0 tabular-nums">{n}</span>
        <Input ref={refInput} value={c.label} onChange={(e) => onChange((x) => ({ ...x, label: e.target.value }))} placeholder="Escreva a pergunta"
          aria-label={`Pergunta ${n}`} className="flex-1 min-w-[10rem] text-sm h-8" data-texto-pergunta />
        <select value={tipo} onChange={(e) => onChange((x) => ({ ...trocarTipo(x, e.target.value as TipoPergunta), _k: x._k }))} aria-label={`Tipo da pergunta ${n}`} data-tipo-select
          className="border border-surface-border rounded px-2 py-1 text-xs bg-white w-40 h-8 disabled:bg-surface-alt">
          {TIPOS_PERGUNTA.map((t) => <option key={t.id} value={t.id}>{t.rotulo}</option>)}
        </select>
        <label className="flex items-center gap-1 text-xs text-ink-muted whitespace-nowrap">
          <input type="checkbox" checked={c.obrigatorio} onChange={(e) => onChange((x) => ({ ...x, obrigatorio: e.target.checked }))} className="accent-frivo-600" data-obrigatoria />
          Obrigatória
        </label>
        {!somenteLeitura && (
          <span className="inline-flex items-center ml-auto sm:ml-0">
            <button type="button" onClick={onDuplicar} aria-label={`Duplicar a pergunta ${n}`} title="Duplicar" data-duplicar-pergunta className="p-1 text-ink-muted hover:text-ink"><Copy className="w-3.5 h-3.5" aria-hidden /></button>
            <button type="button" onClick={onExcluir} aria-label={`Excluir a pergunta ${n}`} title="Excluir" data-excluir-pergunta className="p-1 text-ink-muted hover:text-atrasado"><Trash2 className="w-3.5 h-3.5" aria-hidden /></button>
          </span>
        )}
      </div>
      {c.tipo === "MULTIPLA_ESCOLHA" && <OpcoesEscolha c={c} n={n} somenteLeitura={somenteLeitura} onChange={onChange} />}
      {c.tipo === "NUMERO" && <ConfigNumero c={c} n={n} onChange={onChange} />}
    </li>
  );
}

/** As opções da escolha: uma por linha; Enter cria a próxima */
function OpcoesEscolha({ c, n, somenteLeitura, onChange }: { c: PerguntaTela; n: number; somenteLeitura: boolean; onChange: (f: (c: PerguntaTela) => PerguntaTela) => void }) {
  const ops = opcoesDaEscolha(c.opcoes);
  const ultima = useRef<HTMLInputElement | null>(null);
  const [focarUltima, setFocarUltima] = useState(false);
  useEffect(() => { if (focarUltima) { ultima.current?.focus(); setFocarUltima(false); } }, [focarUltima]);
  const gravar = (l: string[]) => onChange((x) => ({ ...x, opcoes: l }));
  const adicionar = () => { gravar([...ops, ""]); setFocarUltima(true); };
  // OS igual ao Field (parte 3): os pontos de cada opção, pelo texto dela
  const pontos = (c.pontos && typeof c.pontos === "object" && !Array.isArray(c.pontos) ? c.pontos : {}) as Record<string, number | string>;
  const gravarPontos = (opcao: string, v: string) => onChange((x) => {
    const atual = { ...((x.pontos && typeof x.pontos === "object" && !Array.isArray(x.pontos) ? x.pontos : {}) as Record<string, number | string>) };
    if (v.trim() === "") delete atual[opcao]; else atual[opcao] = Number(v);
    return { ...x, pontos: atual };
  });
  return (
    <div className="pl-7 space-y-1.5" data-opcoes-escolha>
      {ops.map((o, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full border border-surface-border shrink-0" aria-hidden />
          <Input ref={i === ops.length - 1 ? ultima : undefined} value={o} placeholder={`Opção ${i + 1}`} aria-label={`Pergunta ${n}, opção ${i + 1}`} data-opcao-escolha
            onChange={(e) => gravar(ops.map((x, j) => (j === i ? e.target.value : x)))}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); adicionar(); } }}
            className="h-7 text-sm max-w-xs" />
          <Input type="number" inputMode="numeric" step={1} value={pontos[o] ?? ""} placeholder="0" disabled={somenteLeitura || !o.trim()}
            aria-label={`Pergunta ${n}, pontos da opção ${i + 1}`} title="Pontos desta opção (aparecem na aba Formulários da OS)" data-pontos-opcao
            onChange={(e) => gravarPontos(o, e.target.value)} className="h-7 text-sm w-16" />
          <span className="text-xs text-ink-subtle" aria-hidden>pts.</span>
          {!somenteLeitura && ops.length > 2 && (
            <button type="button" onClick={() => gravar(ops.filter((_, j) => j !== i))} aria-label={`Tirar a opção ${i + 1}`} className="p-1 text-ink-subtle hover:text-atrasado"><X className="w-3.5 h-3.5" aria-hidden /></button>
          )}
        </div>
      ))}
      {!somenteLeitura && (
        <button type="button" onClick={adicionar} className="text-xs text-acento hover:underline inline-flex items-center gap-1" data-adicionar-opcao><Plus className="w-3 h-3" aria-hidden /> Opção</button>
      )}
    </div>
  );
}

/** Unidade e faixa esperada do número (fora da faixa o app só alerta) */
function ConfigNumero({ c, n, onChange }: { c: PerguntaTela; n: number; onChange: (f: (c: PerguntaTela) => PerguntaTela) => void }) {
  const cfg = configNumero(c.opcoes);
  const num = (v: string) => { const x = Number(v.replace(",", ".")); return v.trim() === "" || !Number.isFinite(x) ? null : x; };
  const gravar = (parcial: Partial<typeof cfg>) => onChange((x) => ({ ...x, opcoes: opcoesDoNumero({ ...configNumero(x.opcoes), ...parcial }) }));
  return (
    <div className="pl-7 flex flex-wrap items-center gap-2 text-xs text-ink-muted" data-config-numero>
      <label className="inline-flex items-center gap-1.5">Unidade
        <Input value={cfg.unidade} onChange={(e) => gravar({ unidade: e.target.value })} placeholder="psi, °C, A…" aria-label={`Pergunta ${n}, unidade`} className="h-7 w-24 text-sm" data-unidade />
      </label>
      <span className="inline-flex items-center gap-1.5">Esperado de
        <Input type="number" value={cfg.min ?? ""} onChange={(e) => gravar({ min: num(e.target.value) })} aria-label={`Pergunta ${n}, mínimo esperado`} className="h-7 w-20 text-sm" data-minimo />
        a
        <Input type="number" value={cfg.max ?? ""} onChange={(e) => gravar({ max: num(e.target.value) })} aria-label={`Pergunta ${n}, máximo esperado`} className="h-7 w-20 text-sm" data-maximo />
      </span>
    </div>
  );
}

/** A prévia: o celular do técnico com o componente real do app (responde de mentira, nada grava) */
function PreviaCelular({ perguntas, nome }: { perguntas: PerguntaTela[]; nome: string }) {
  const [respostas, setRespostas] = useState<Record<string, { resposta: string | null; arquivoUrl: string | null }>>({});
  return (
    <div className="mx-auto w-full max-w-[300px]" data-previa-celular>
      <p className="text-xs text-ink-muted mb-1.5 inline-flex items-center gap-1"><Smartphone className="w-3.5 h-3.5" aria-hidden /> Como o técnico vê</p>
      <div className="rounded-[1.75rem] border-[6px] border-ink/80 bg-surface-page overflow-hidden shadow-sm">
        <div className="h-5 bg-ink/80 flex justify-center items-start"><span className="mt-1 w-14 h-1.5 rounded-full bg-white/30" aria-hidden /></div>
        <div className="max-h-[560px] overflow-y-auto p-3 space-y-3">
          <p className="text-xs font-semibold text-ink">Formulário: {nome.trim() || "Sem nome"}</p>
          {perguntas.length === 0 ? <p className="text-xs text-ink-muted">As perguntas aparecem aqui.</p> : perguntas.map((c) => (
            <div key={`${c._k}-${tipoDaPergunta(c)}-${JSON.stringify(c.opcoes ?? null)}`} className="bg-white rounded-lg border border-surface-border p-2.5">
              <CampoFormulario campo={{ id: c._k, label: c.label.trim() || "Pergunta sem texto", tipo: c.tipo, obrigatorio: c.obrigatorio, ordem: c.ordem, opcoes: c.opcoes ?? null, ativo: true }}
                valor={respostas[c._k]} somenteLeitura={false}
                onSalvar={(v) => setRespostas((r) => ({ ...r, [c._k]: { resposta: v.resposta ?? r[c._k]?.resposta ?? null, arquivoUrl: v.arquivoUrl ?? r[c._k]?.arquivoUrl ?? null } }))} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
