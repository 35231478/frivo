"use client";

import { useEffect, useRef, useState } from "react";
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCenter, useDraggable, useDroppable, useSensor, useSensors,
  type DragEndEvent, type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  AlignLeft, Calendar, CheckSquare, CircleDot, Copy, FileStack, GripVertical, Hash, Image as ImageIcon, PenLine, Plus, Smartphone,
  ToggleLeft, Trash2, Type, X,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { CampoFormulario } from "@/components/os/execucao-equipamento";
import { cn } from "@/lib/utils";
import { MODELOS_FORMULARIO } from "@/lib/formularios/modelos";
import {
  TIPOS_PERGUNTA, configNumero, duplicarPergunta, mover, novaPergunta, opcoesDaEscolha, opcoesDoNumero,
  tipoDaPergunta, trocarTipo, type CampoPergunta, type TipoPergunta,
} from "@/lib/formularios/perguntas";

/** A pergunta na tela: o campo + uma chave local estável (a pergunta nova ainda não tem id) */
export type PerguntaTela = CampoPergunta & { _k: string };

let seq = 0;
export const chaveNova = () => `p${++seq}`;
export const comChave = (c: CampoPergunta): PerguntaTela => ({ ...c, _k: chaveNova() });

const ICONE: Record<TipoPergunta, typeof Type> = {
  SIM_NAO_ATENCAO: CheckSquare, SIM_NAO: ToggleLeft, TEXTO_CURTO: Type, TEXTO_LONGO: AlignLeft, NUMERO: Hash,
  MULTIPLA_ESCOLHA: CircleDot, DATA: Calendar, FOTO: ImageIcon, ASSINATURA: PenLine,
};

const ZONA_LISTA = "zona-perguntas";
const PREFIXO_TIPO = "tipo:";

/**
 * O construtor das perguntas no padrão do Field: as perguntas à esquerda (arrastar para reordenar, duplicar, excluir) e,
 * ao lado, o painel "Tipos de perguntas" (clicar ou arrastar para a lista) com "Usar modelo", e a prévia do celular, que
 * usa o MESMO componente do app do técnico (o que se vê é o que ele vê).
 */
export function ConstrutorPerguntas({ perguntas, onChange, somenteLeitura, nomeFormulario, avaliado = false }: {
  perguntas: PerguntaTela[]; onChange: (p: PerguntaTela[]) => void; somenteLeitura: boolean; nomeFormulario: string;
  /** Formulário avaliado: cada opção da seleção mostra os pontos */
  avaliado?: boolean;
}) {
  const [painel, setPainel] = useState<"tipos" | "previa">(somenteLeitura ? "previa" : "tipos");
  const [focar, setFocar] = useState<string | null>(null);
  const [arrastandoTipo, setArrastandoTipo] = useState<TipoPergunta | null>(null);
  const [escolhendoModelo, setEscolhendoModelo] = useState(false);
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
  /** Pergunta nova do tipo escolhido, na posição `em` (padrão: no fim) */
  function adicionar(tipo: TipoPergunta, em = perguntas.length) {
    const nova = comChave(novaPergunta(tipo, em + 1));
    const n = [...perguntas.slice(0, em), nova, ...perguntas.slice(em)];
    onChange(n.map((c, j) => (c.ordem === j + 1 ? c : { ...c, ordem: j + 1 })));
    setFocar(nova._k);
  }
  function duplicar(i: number) {
    const copia = { ...duplicarPergunta(perguntas[i]), _k: chaveNova() };
    const n = [...perguntas.slice(0, i + 1), copia, ...perguntas.slice(i + 1)];
    onChange(n.map((c, j) => ({ ...c, ordem: j + 1 })));
    setFocar(copia._k);
  }
  const excluir = (i: number) => onChange(perguntas.filter((_, j) => j !== i).map((c, j) => ({ ...c, ordem: j + 1 })));
  /** Usar modelo: as perguntas do modelo entram no fim (o dono revisa e salva) */
  function usarModelo(id: string) {
    const m = MODELOS_FORMULARIO.find((x) => x.id === id);
    if (!m) return;
    const novas = m.campos.map((c, j) => comChave({ ...duplicarPergunta(c), ordem: perguntas.length + j + 1 }));
    onChange([...perguntas, ...novas]);
    setEscolhendoModelo(false);
  }

  function aoComecar(e: DragStartEvent) {
    const id = String(e.active.id);
    setArrastandoTipo(id.startsWith(PREFIXO_TIPO) ? (id.slice(PREFIXO_TIPO.length) as TipoPergunta) : null);
  }
  function aoSoltar(e: DragEndEvent) {
    setArrastandoTipo(null);
    const id = String(e.active.id);
    if (!e.over) return;
    const alvo = String(e.over.id);
    if (id.startsWith(PREFIXO_TIPO)) {
      // Tipo arrastado do painel: entra no lugar da pergunta sob ele (ou no fim, solto na lista)
      const i = perguntas.findIndex((c) => c._k === alvo);
      adicionar(id.slice(PREFIXO_TIPO.length) as TipoPergunta, i < 0 ? perguntas.length : i);
      return;
    }
    if (id === alvo) return;
    const de = perguntas.findIndex((c) => c._k === id);
    const para = perguntas.findIndex((c) => c._k === alvo);
    if (de >= 0 && para >= 0) onChange(mover(perguntas, de, para));
  }

  return (
    <DndContext sensors={sensores} collisionDetection={closestCenter} onDragStart={aoComecar} onDragEnd={aoSoltar} onDragCancel={() => setArrastandoTipo(null)}>
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_280px] lg:gap-6 lg:items-start space-y-4 lg:space-y-0" data-construtor>
        <fieldset disabled={somenteLeitura} className="space-y-3 min-w-0" data-lista-perguntas>
          <legend className="text-sm font-semibold text-ink mb-2" data-titulo-perguntas>
            Perguntas <span className="text-ink-muted font-normal tabular-nums">({perguntas.length})</span>
          </legend>
          <ZonaPerguntas vazia={perguntas.length === 0} somenteLeitura={somenteLeitura}>
            <SortableContext items={perguntas.map((c) => c._k)} strategy={verticalListSortingStrategy}>
              <ol className="space-y-3">
                {perguntas.map((c, i) => (
                  <CartaoPergunta key={c._k} c={c} n={i + 1} somenteLeitura={somenteLeitura} avaliado={avaliado}
                    refInput={(el) => { if (el) refs.current.set(c._k, el); else refs.current.delete(c._k); }}
                    onChange={(f) => atualizar(c._k, f)} onDuplicar={() => duplicar(i)} onExcluir={() => excluir(i)} />
                ))}
              </ol>
            </SortableContext>
          </ZonaPerguntas>
        </fieldset>

        <aside className="lg:sticky lg:top-0 rounded-lg border border-surface-border bg-surface-page" data-painel-construtor>
          <div className="flex border-b border-surface-border text-sm" role="tablist" aria-label="Tipos de perguntas ou prévia">
            {!somenteLeitura && (
              <button type="button" role="tab" aria-selected={painel === "tipos"} onClick={() => setPainel("tipos")} data-aba-tipos
                className={cn("flex-1 px-2 py-2 border-b-2 -mb-px whitespace-nowrap text-[13px]", painel === "tipos" ? "border-acento text-acento font-semibold" : "border-transparent text-ink-muted")}>
                Tipos de perguntas
              </button>
            )}
            <button type="button" role="tab" aria-selected={painel === "previa"} onClick={() => setPainel("previa")} data-aba-previa
              className={cn("flex-1 px-2 py-2 border-b-2 -mb-px whitespace-nowrap text-[13px] inline-flex items-center justify-center gap-1", painel === "previa" ? "border-acento text-acento font-semibold" : "border-transparent text-ink-muted")}>
              <Smartphone className="w-3.5 h-3.5" aria-hidden /> Prévia
            </button>
          </div>
          {!somenteLeitura && (
            <div className={cn("p-3 space-y-3", painel !== "tipos" && "hidden")} data-paleta-perguntas>
              <p className="text-xs text-ink-muted">Clique ou arraste para a lista.</p>
              <ul className="grid grid-cols-2 lg:grid-cols-1 gap-1.5">
                {TIPOS_PERGUNTA.map((t) => <TipoArrastavel key={t.id} id={t.id} rotulo={t.rotulo} onAdicionar={() => adicionar(t.id)} />)}
              </ul>
              <button type="button" onClick={() => setEscolhendoModelo(true)} data-usar-modelo
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-surface-border bg-white px-3 py-2 text-sm text-ink hover:border-acento hover:text-acento">
                <FileStack className="w-4 h-4" aria-hidden /> Usar modelo
              </button>
            </div>
          )}
          <div className={cn("p-3", painel !== "previa" && "hidden")}>
            <PreviaCelular perguntas={perguntas} nome={nomeFormulario} />
          </div>
        </aside>
      </div>

      <DragOverlay dropAnimation={null}>
        {arrastandoTipo && <ChipTipo id={arrastandoTipo} rotulo={TIPOS_PERGUNTA.find((t) => t.id === arrastandoTipo)!.rotulo} flutuando />}
      </DragOverlay>

      <Modal aberto={escolhendoModelo} onFechar={() => setEscolhendoModelo(false)} titulo="Usar modelo" tamanho="sm">
        <div className="space-y-2" data-modelos-painel>
          <p className="text-sm text-ink-muted">As perguntas do modelo entram no fim da lista.</p>
          {MODELOS_FORMULARIO.map((m) => (
            <button key={m.id} type="button" onClick={() => usarModelo(m.id)} data-usar-modelo-id={m.id}
              className="w-full text-left rounded-lg border border-surface-border bg-white p-3 hover:border-acento">
              <span className="block text-sm font-medium text-ink">{m.nome}</span>
              <span className="block text-xs text-ink-muted mt-0.5">{m.descricao} · {m.campos.length} perguntas</span>
            </button>
          ))}
        </div>
      </Modal>
    </DndContext>
  );
}

/** A lista recebe o tipo arrastado do painel (solto fora de uma pergunta: entra no fim) */
function ZonaPerguntas({ vazia, somenteLeitura, children }: { vazia: boolean; somenteLeitura: boolean; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: ZONA_LISTA, disabled: somenteLeitura });
  return (
    <div ref={setNodeRef} className={cn("rounded-lg transition-colors", isOver && "bg-acento/5 ring-1 ring-acento/30")}>
      {vazia ? (
        <p className="text-sm text-ink-muted border border-dashed border-surface-border rounded-lg px-3 py-8 text-center" data-sem-perguntas>
          {somenteLeitura ? "Sem perguntas." : "Escolha em Tipos de perguntas o tipo da primeira pergunta."}
        </p>
      ) : children}
    </div>
  );
}

function ChipTipo({ id, rotulo, flutuando }: { id: TipoPergunta; rotulo: string; flutuando?: boolean }) {
  const Icone = ICONE[id];
  return (
    <span className={cn("flex items-center gap-2 rounded-lg border border-surface-border bg-white px-2.5 py-2 text-sm text-ink", flutuando && "shadow-lg border-acento")}>
      <Icone className="w-4 h-4 text-ink-muted shrink-0" aria-hidden /> <span className="truncate">{rotulo}</span>
    </span>
  );
}

function TipoArrastavel({ id, rotulo, onAdicionar }: { id: TipoPergunta; rotulo: string; onAdicionar: () => void }) {
  // Só o arrastar com o mouse ou o dedo: no teclado, Enter e espaço adicionam (o clique), sem entrar no modo de arrastar
  const { listeners, setNodeRef, isDragging } = useDraggable({ id: `${PREFIXO_TIPO}${id}` });
  return (
    <li>
      <button type="button" ref={setNodeRef} onPointerDown={listeners?.onPointerDown as React.PointerEventHandler<HTMLButtonElement> | undefined} onClick={onAdicionar} data-adicionar-pergunta={id}
        aria-label={`Adicionar pergunta: ${rotulo}`}
        className={cn("w-full text-left rounded-lg hover:[&>span]:border-acento hover:[&>span]:text-acento cursor-grab active:cursor-grabbing touch-none", isDragging && "opacity-40")}>
        <ChipTipo id={id} rotulo={rotulo} />
      </button>
    </li>
  );
}

function CartaoPergunta({ c, n, somenteLeitura, avaliado, refInput, onChange, onDuplicar, onExcluir }: {
  c: PerguntaTela; n: number; somenteLeitura: boolean; avaliado: boolean; refInput: (el: HTMLInputElement | null) => void;
  onChange: (f: (c: PerguntaTela) => PerguntaTela) => void; onDuplicar: () => void; onExcluir: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: c._k, disabled: somenteLeitura });
  const tipo = tipoDaPergunta(c);
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} data-campo-formulario data-pergunta={n} data-tipo-pergunta={tipo}
      className={cn("bg-white border border-surface-border rounded-lg p-3 space-y-2.5", isDragging && "relative z-10 shadow-lg")}>
      <div className="flex items-center gap-1.5 sm:gap-2">
        {!somenteLeitura && (
          <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={`Arrastar a pergunta ${n}`} title="Arrastar para reordenar" data-arrastar-pergunta
            className="p-1 -ml-1 text-ink-subtle hover:text-ink cursor-grab active:cursor-grabbing touch-none"><GripVertical className="w-4 h-4" aria-hidden /></button>
        )}
        <span className="text-xs font-semibold text-ink-muted shrink-0">Pergunta {n}</span>
        <select value={tipo} onChange={(e) => onChange((x) => ({ ...trocarTipo(x, e.target.value as TipoPergunta), _k: x._k }))} aria-label={`Tipo da pergunta ${n}`} data-tipo-select
          className="ml-auto min-w-0 border border-surface-border rounded px-2 py-1 text-xs bg-white w-36 sm:w-44 h-8 disabled:bg-surface-alt">
          {TIPOS_PERGUNTA.map((t) => <option key={t.id} value={t.id}>{t.rotulo}</option>)}
        </select>
        {!somenteLeitura && (
          <span className="inline-flex items-center shrink-0">
            <button type="button" onClick={onDuplicar} aria-label={`Duplicar a pergunta ${n}`} title="Duplicar" data-duplicar-pergunta className="p-1.5 text-ink-muted hover:text-ink"><Copy className="w-4 h-4" aria-hidden /></button>
            <button type="button" onClick={onExcluir} aria-label={`Excluir a pergunta ${n}`} title="Excluir" data-excluir-pergunta className="p-1.5 text-ink-muted hover:text-atrasado"><Trash2 className="w-4 h-4" aria-hidden /></button>
          </span>
        )}
      </div>
      <Input ref={refInput} value={c.label} onChange={(e) => onChange((x) => ({ ...x, label: e.target.value }))} placeholder="Título da pergunta"
        aria-label={`Pergunta ${n}`} className="text-sm" data-texto-pergunta />
      <Input value={c.descricao ?? ""} onChange={(e) => onChange((x) => ({ ...x, descricao: e.target.value }))} placeholder="Descrição (opcional)"
        aria-label={`Pergunta ${n}, descrição`} className="text-sm h-8" data-descricao-pergunta />
      {c.tipo === "MULTIPLA_ESCOLHA" && <OpcoesEscolha c={c} n={n} somenteLeitura={somenteLeitura} avaliado={avaliado} onChange={onChange} />}
      {c.tipo === "NUMERO" && <ConfigNumero c={c} n={n} onChange={onChange} />}
      <div className="flex items-center justify-end pt-1 border-t border-surface-border">
        <label className="inline-flex items-center gap-2 text-xs text-ink-muted cursor-pointer select-none pt-1.5">
          Obrigatória
          <input type="checkbox" role="switch" checked={c.obrigatorio} onChange={(e) => onChange((x) => ({ ...x, obrigatorio: e.target.checked }))} data-obrigatoria
            className="peer sr-only" />
          <span aria-hidden className="relative w-8 h-[18px] rounded-full bg-surface-border transition-colors peer-checked:bg-acento peer-focus-visible:ring-2 peer-focus-visible:ring-acento/40 after:absolute after:top-[2px] after:left-[2px] after:w-[14px] after:h-[14px] after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-[14px]" />
        </label>
      </div>
    </li>
  );
}

/** As opções da seleção: arrastar para reordenar; Enter cria a próxima; os pontos só no formulário avaliado */
function OpcoesEscolha({ c, n, somenteLeitura, avaliado, onChange }: {
  c: PerguntaTela; n: number; somenteLeitura: boolean; avaliado: boolean; onChange: (f: (c: PerguntaTela) => PerguntaTela) => void;
}) {
  const ops = opcoesDaEscolha(c.opcoes);
  const ultima = useRef<HTMLInputElement | null>(null);
  const [focarUltima, setFocarUltima] = useState(false);
  useEffect(() => { if (focarUltima) { ultima.current?.focus(); setFocarUltima(false); } }, [focarUltima]);
  const sensores = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const gravar = (l: string[]) => onChange((x) => ({ ...x, opcoes: l }));
  const adicionar = () => { gravar([...ops, ""]); setFocarUltima(true); };
  // OS igual ao Field (parte 3): os pontos de cada opção, pelo texto dela
  const pontos = (c.pontos && typeof c.pontos === "object" && !Array.isArray(c.pontos) ? c.pontos : {}) as Record<string, number | string>;
  const comPontos = avaliado || Object.keys(pontos).length > 0;
  const gravarPontos = (opcao: string, v: string) => onChange((x) => {
    const atual = { ...((x.pontos && typeof x.pontos === "object" && !Array.isArray(x.pontos) ? x.pontos : {}) as Record<string, number | string>) };
    if (v.trim() === "") delete atual[opcao]; else atual[opcao] = Number(v);
    return { ...x, pontos: atual };
  });
  const ids = ops.map((_, i) => `${c._k}-o${i}`);
  function aoSoltar(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const de = ids.indexOf(String(e.active.id));
    const para = ids.indexOf(String(e.over.id));
    if (de < 0 || para < 0) return;
    const n2 = [...ops];
    const [x] = n2.splice(de, 1);
    n2.splice(para, 0, x);
    gravar(n2);
  }
  return (
    <div className="space-y-1.5" data-opcoes-escolha>
      <p className="text-xs font-medium text-ink-muted">Opções</p>
      <DndContext sensors={sensores} collisionDetection={closestCenter} onDragEnd={aoSoltar}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <ul className="space-y-1.5">
            {ops.map((o, i) => (
              <LinhaOpcao key={ids[i]} id={ids[i]} somenteLeitura={somenteLeitura} n={n} i={i}>
                <Input ref={i === ops.length - 1 ? ultima : undefined} value={o} placeholder={`Opção ${i + 1}`} aria-label={`Pergunta ${n}, opção ${i + 1}`} data-opcao-escolha
                  onChange={(e) => gravar(ops.map((x, j) => (j === i ? e.target.value : x)))}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); adicionar(); } }}
                  className="h-8 text-sm flex-1 min-w-0 max-w-sm" />
                {comPontos && (
                  <>
                    <Input type="number" inputMode="numeric" step={1} value={pontos[o] ?? ""} placeholder="0" disabled={somenteLeitura || !o.trim()}
                      aria-label={`Pergunta ${n}, pontos da opção ${i + 1}`} title="Pontos desta opção" data-pontos-opcao
                      onChange={(e) => gravarPontos(o, e.target.value)} className="h-8 text-sm w-16" />
                    <span className="text-xs text-ink-subtle" aria-hidden>pts.</span>
                  </>
                )}
                {!somenteLeitura && ops.length > 2 && (
                  <button type="button" onClick={() => gravar(ops.filter((_, j) => j !== i))} aria-label={`Excluir a opção ${i + 1}`} data-excluir-opcao className="p-1 text-ink-subtle hover:text-atrasado"><X className="w-3.5 h-3.5" aria-hidden /></button>
                )}
              </LinhaOpcao>
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      {!somenteLeitura && (
        <button type="button" onClick={adicionar} className="text-xs text-acento hover:underline inline-flex items-center gap-1" data-adicionar-opcao><Plus className="w-3 h-3" aria-hidden /> Adicionar opção</button>
      )}
    </div>
  );
}

function LinhaOpcao({ id, somenteLeitura, n, i, children }: { id: string; somenteLeitura: boolean; n: number; i: number; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id, disabled: somenteLeitura });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} data-linha-opcao
      className={cn("flex items-center gap-1.5", isDragging && "relative z-10")}>
      {!somenteLeitura ? (
        <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={`Arrastar a opção ${i + 1} da pergunta ${n}`} data-arrastar-opcao
          className="p-0.5 text-ink-subtle hover:text-ink cursor-grab active:cursor-grabbing touch-none"><GripVertical className="w-3.5 h-3.5" aria-hidden /></button>
      ) : <span className="w-3 h-3 rounded-full border border-surface-border shrink-0" aria-hidden />}
      {children}
    </li>
  );
}

/** Unidade e faixa esperada do número (fora da faixa o app só alerta) */
function ConfigNumero({ c, n, onChange }: { c: PerguntaTela; n: number; onChange: (f: (c: PerguntaTela) => PerguntaTela) => void }) {
  const cfg = configNumero(c.opcoes);
  const num = (v: string) => { const x = Number(v.replace(",", ".")); return v.trim() === "" || !Number.isFinite(x) ? null : x; };
  const gravar = (parcial: Partial<typeof cfg>) => onChange((x) => ({ ...x, opcoes: opcoesDoNumero({ ...configNumero(x.opcoes), ...parcial }) }));
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted" data-config-numero>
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
    <div className="mx-auto w-full max-w-[260px]" data-previa-celular>
      <p className="text-xs text-ink-muted mb-1.5">Como o técnico vê</p>
      <div className="rounded-[1.75rem] border-[6px] border-ink/80 bg-surface-page overflow-hidden shadow-sm">
        <div className="h-5 bg-ink/80 flex justify-center items-start"><span className="mt-1 w-14 h-1.5 rounded-full bg-white/30" aria-hidden /></div>
        <div className="max-h-[520px] overflow-y-auto p-3 space-y-3">
          <p className="text-xs font-semibold text-ink">Formulário: {nome.trim() || "Sem nome"}</p>
          {perguntas.length === 0 ? <p className="text-xs text-ink-muted">As perguntas aparecem aqui.</p> : perguntas.map((c) => (
            <div key={`${c._k}-${tipoDaPergunta(c)}-${JSON.stringify(c.opcoes ?? null)}`} className="bg-white rounded-lg border border-surface-border p-2.5">
              <CampoFormulario campo={{ id: c._k, label: c.label.trim() || "Pergunta sem texto", descricao: c.descricao ?? null, tipo: c.tipo, obrigatorio: c.obrigatorio, ordem: c.ordem, opcoes: c.opcoes ?? null, ativo: true }}
                valor={respostas[c._k]} somenteLeitura={false}
                onSalvar={(v) => setRespostas((r) => ({ ...r, [c._k]: { resposta: v.resposta ?? r[c._k]?.resposta ?? null, arquivoUrl: v.arquivoUrl ?? r[c._k]?.arquivoUrl ?? null } }))} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
