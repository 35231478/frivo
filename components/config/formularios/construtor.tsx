"use client";

import { useEffect, useRef, useState } from "react";
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCenter, useDraggable, useDroppable, useSensor, useSensors,
  type DragEndEvent, type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  AlignLeft, AtSign, Calendar, CheckSquare, ChevronDown, CircleDot, Clock, Copy, DollarSign, FileStack, FileText, GripVertical, Hash,
  Image as ImageIcon, Images, Info, List, ListChecks, PenLine, Phone, Plus, Smartphone, ToggleLeft, Trash2, Type, X,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Modal } from "@/components/ui/modal";
import { CampoFormulario } from "@/components/os/execucao-equipamento";
import { cn } from "@/lib/utils";
import { MODELOS_FORMULARIO } from "@/lib/formularios/modelos";
import {
  ROTULO_OPERADOR, TIPOS_PERGUNTA, condicaoDoCampo, configNumero, duplicarPergunta, ehEscolha, mover, novaPergunta, opcoesDaEscolha,
  opcoesDoNumero, perguntaVisivel, podeSerOrigem, problemaDaCondicao, problemaDaPergunta, respostasPossiveis, tipoDaPergunta, trocarTipo,
  type CampoPergunta, type OperadorCondicao, type TipoPergunta,
} from "@/lib/formularios/perguntas";

/**
 * A pergunta na tela: o campo + uma chave local estável. A pergunta gravada usa o próprio id como chave (é para onde a
 * condição gravada aponta); a nova ganha uma provisória. A mesma chave vai no envio, e a condição aponta para ela.
 */
export type PerguntaTela = CampoPergunta & { _k: string };

let seq = 0;
export const chaveNova = () => `p${++seq}`;
type CampoLido = CampoPergunta & { condicoes?: { campoOrigemId: string; operador: string; valor: string }[] | null };
export const comChave = ({ condicoes, ...c }: CampoLido): PerguntaTela =>
  ({ ...c, condicao: c.condicao ?? condicaoDoCampo({ condicoes }), _k: c.id ?? chaveNova() });

/** Cópia das perguntas (duplicar o formulário): chaves novas, sem id, e as condições apontando para as cópias */
export function copiarPerguntas(campos: readonly CampoLido[]): PerguntaTela[] {
  const lidas = campos.map(comChave);
  const novaDe = new Map(lidas.map((c) => [c._k, chaveNova()]));
  return lidas.map((c) => {
    const d = duplicarPergunta(c);
    const origem = d.condicao ? novaDe.get(d.condicao.origem) : undefined;
    return { ...d, condicao: d.condicao && origem ? { ...d.condicao, origem } : null, _k: novaDe.get(c._k)! };
  });
}

const ICONE: Record<TipoPergunta, typeof Type> = {
  SIM_NAO_ATENCAO: CheckSquare, SIM_NAO: ToggleLeft, TEXTO_CURTO: Type, TEXTO_LONGO: AlignLeft, NUMERO: Hash,
  MULTIPLA_ESCOLHA: ListChecks, SELECAO_UNICA: CircleDot, LISTA: List, DATA: Calendar, HORA: Clock, FOTO: ImageIcon,
  MULTIPLAS_IMAGENS: Images, ASSINATURA: PenLine, TELEFONE: Phone, MOEDA: DollarSign, EMAIL: AtSign, DOCUMENTO: FileText,
};

/** Limite do título e da descrição da pergunta (os mesmos do Field) */
export const MAX_TITULO_PERGUNTA = 255;
export const MAX_DESCRICAO = 5000;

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
  // Cartões abertos (como no Field, a pergunta gravada aparece recolhida; a nova, aberta)
  const [abertas, setAbertas] = useState<Set<string>>(() => new Set(perguntas.filter((c) => !c.id || !c.label.trim()).map((c) => c._k)));
  const abrir = (k: string, sim: boolean) => setAbertas((a) => { const n = new Set(a); if (sim) n.add(k); else n.delete(k); return n; });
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
    abrir(nova._k, true);
    setFocar(nova._k);
  }
  function duplicar(i: number) {
    const copia = { ...duplicarPergunta(perguntas[i]), _k: chaveNova() };
    const n = [...perguntas.slice(0, i + 1), copia, ...perguntas.slice(i + 1)];
    onChange(n.map((c, j) => ({ ...c, ordem: j + 1 })));
    abrir(copia._k, true);
    setFocar(copia._k);
  }
  /** Excluir também tira a condição das perguntas que dependiam desta */
  const excluir = (i: number) => {
    const k = perguntas[i]._k;
    onChange(perguntas.filter((_, j) => j !== i).map((c, j) => ({ ...c, ordem: j + 1, ...(c.condicao?.origem === k && { condicao: null }) })));
  };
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
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-6 lg:items-start space-y-4 lg:space-y-0" data-construtor>
        <fieldset disabled={somenteLeitura} className="space-y-3 min-w-0" data-lista-perguntas>
          <legend className="text-sm font-semibold text-ink mb-2" data-titulo-perguntas>
            Perguntas <span className="text-ink-muted font-normal tabular-nums">({perguntas.length})</span>
          </legend>
          <ZonaPerguntas vazia={perguntas.length === 0} somenteLeitura={somenteLeitura}>
            <SortableContext items={perguntas.map((c) => c._k)} strategy={verticalListSortingStrategy}>
              <ol className="space-y-3">
                {perguntas.map((c, i) => (
                  <CartaoPergunta key={c._k} c={c} n={i + 1} anteriores={perguntas.slice(0, i)} problema={problemaDaPergunta(c) ?? problemaDaCondicao(c, i, perguntas)}
                    somenteLeitura={somenteLeitura} avaliado={avaliado} aberta={abertas.has(c._k)} onAbrir={(sim) => abrir(c._k, sim)}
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
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-ink">Tipos de perguntas</span>
                <button type="button" onClick={() => setEscolhendoModelo(true)} data-usar-modelo
                  className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-white px-2.5 py-1.5 text-xs font-medium text-acento hover:border-acento">
                  <FileStack className="w-3.5 h-3.5" aria-hidden /> Usar modelo
                </button>
              </div>
              <p className="flex items-start gap-2 rounded-lg bg-acento/10 px-3 py-2 text-xs text-ink" data-dica-paleta>
                <Info className="w-4 h-4 text-acento shrink-0" aria-hidden /> Clique ou arraste um tipo de pergunta para incluí-la no formulário.
              </p>
              <ul className="grid grid-cols-2 gap-1.5">
                {TIPOS_PERGUNTA.map((t) => <TipoArrastavel key={t.id} id={t.id} rotulo={t.rotulo} onAdicionar={() => adicionar(t.id)} />)}
              </ul>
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
    <span className={cn("flex items-center gap-2 rounded-lg border border-surface-border bg-white px-2.5 py-2 text-[13px] leading-tight text-ink min-h-[42px]", flutuando && "shadow-lg border-acento")}>
      <Icone className="w-4 h-4 text-acento shrink-0" aria-hidden /> <span className="flex-1 min-w-0">{rotulo}</span>
      <GripVertical className="w-3.5 h-3.5 text-ink-subtle shrink-0" aria-hidden />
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

function CartaoPergunta({ c, n, anteriores, problema, somenteLeitura, avaliado, aberta, onAbrir, refInput, onChange, onDuplicar, onExcluir }: {
  c: PerguntaTela; n: number; anteriores: PerguntaTela[]; problema: string | null; somenteLeitura: boolean; avaliado: boolean;
  aberta: boolean; onAbrir: (sim: boolean) => void; refInput: (el: HTMLInputElement | null) => void;
  onChange: (f: (c: PerguntaTela) => PerguntaTela) => void; onDuplicar: () => void; onExcluir: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: c._k, disabled: somenteLeitura });
  const tipo = tipoDaPergunta(c);
  const Icone = ICONE[tipo];
  const origens = anteriores.filter((x) => podeSerOrigem(x) && x.label.trim());
  const titulo = c.label.trim();
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} data-campo-formulario data-pergunta={n} data-tipo-pergunta={tipo}
      data-aberta={aberta || undefined}
      className={cn("bg-white border rounded-lg", problema ? "border-atrasado/50" : "border-surface-border", isDragging && "relative z-10 shadow-lg")}>
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 px-3 py-2.5">
        {!somenteLeitura && (
          <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={`Arrastar a pergunta ${n}`} title="Arrastar para reordenar" data-arrastar-pergunta
            className="p-1 -ml-1 text-ink-subtle hover:text-ink cursor-grab active:cursor-grabbing touch-none"><GripVertical className="w-4 h-4" aria-hidden /></button>
        )}
        <button type="button" onClick={() => onAbrir(!aberta)} aria-expanded={aberta} data-titulo-cartao
          className="flex-1 min-w-0 flex items-center gap-2 text-left">
          <Icone className="w-4 h-4 text-acento shrink-0" aria-hidden />
          <span className={cn("text-sm font-medium truncate", titulo ? "text-ink" : "text-ink-muted")}>{n}. {titulo || "Pergunta sem título"}</span>
          {c.obrigatorio && <span className="text-atrasado text-sm" aria-label="obrigatória">*</span>}
          {c.condicao && <span className="shrink-0 rounded bg-surface-alt px-1.5 py-0.5 text-[10px] text-ink-muted" data-selo-condicao>Condicional</span>}
        </button>
        {aberta && (
          // no celular, o tipo e as ações descem para a linha de baixo: o título fica inteiro
          <div className="order-last basis-full flex items-center gap-1 pt-2 sm:order-none sm:basis-auto sm:pt-0">
            <select value={tipo} onChange={(e) => onChange((x) => ({ ...trocarTipo(x, e.target.value as TipoPergunta), _k: x._k }))} aria-label={`Tipo da pergunta ${n}`} data-tipo-select
              className="min-w-0 flex-1 sm:flex-none border border-surface-border rounded px-2 py-1 text-xs bg-white sm:w-40 h-8 disabled:bg-surface-alt">
              {TIPOS_PERGUNTA.map((t) => <option key={t.id} value={t.id}>{t.rotulo}</option>)}
            </select>
            {!somenteLeitura && (
              <span className="inline-flex items-center shrink-0">
                <button type="button" onClick={onDuplicar} aria-label={`Duplicar a pergunta ${n}`} title="Duplicar" data-duplicar-pergunta className="p-1.5 text-ink-muted hover:text-ink"><Copy className="w-4 h-4" aria-hidden /></button>
                <button type="button" onClick={onExcluir} aria-label={`Excluir a pergunta ${n}`} title="Excluir" data-excluir-pergunta className="p-1.5 text-atrasado/80 hover:text-atrasado"><Trash2 className="w-4 h-4" aria-hidden /></button>
              </span>
            )}
          </div>
        )}
        <button type="button" onClick={() => onAbrir(!aberta)} aria-label={aberta ? `Recolher a pergunta ${n}` : `Abrir a pergunta ${n}`} data-abrir-pergunta
          className="p-1.5 rounded-lg border border-surface-border text-ink-muted hover:text-ink shrink-0">
          <ChevronDown className={cn("w-4 h-4 transition-transform", aberta && "rotate-180")} aria-hidden />
        </button>
      </div>
      {!aberta && problema && <p className="px-3 pb-2 -mt-1 text-xs text-atrasado" data-problema-pergunta>{problema}</p>}
      {aberta && (
        <div className="px-3 pb-3 space-y-3 border-t border-surface-border pt-3" data-corpo-pergunta>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">Título <span className="text-atrasado">*</span></span>
            <Input ref={refInput} value={c.label} maxLength={MAX_TITULO_PERGUNTA} onChange={(e) => onChange((x) => ({ ...x, label: e.target.value }))} placeholder="Título da pergunta"
              aria-label={`Pergunta ${n}`} className="text-sm" data-texto-pergunta />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">Descrição</span>
            <Textarea value={c.descricao ?? ""} rows={2} maxLength={MAX_DESCRICAO} onChange={(e) => onChange((x) => ({ ...x, descricao: e.target.value }))} placeholder="Opcional"
              aria-label={`Pergunta ${n}, descrição`} className="text-sm" data-descricao-pergunta />
            <span className="block text-right text-[11px] text-ink-subtle tabular-nums" data-contador-descricao-pergunta>{(c.descricao ?? "").length} / {MAX_DESCRICAO}</span>
          </label>
          {ehEscolha(c.tipo) && <OpcoesEscolha c={c} n={n} somenteLeitura={somenteLeitura} avaliado={avaliado} onChange={onChange} />}
          {c.tipo === "NUMERO" && <ConfigNumero c={c} n={n} onChange={onChange} />}
          {c.condicao && <EditorCondicao c={c} n={n} origens={origens} somenteLeitura={somenteLeitura} onChange={onChange} />}
          {problema && <p className="text-xs text-atrasado" data-problema-pergunta>{problema}</p>}
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-surface-border">
            {!c.condicao && !somenteLeitura && origens.length > 0 ? (
              <button type="button" data-adicionar-condicao
                onClick={() => onChange((x) => ({ ...x, condicao: { origem: origens[origens.length - 1]._k, operador: "IGUAL", valor: respostasPossiveis(origens[origens.length - 1])[0] ?? "" } }))}
                className="inline-flex items-center gap-1 rounded-lg border border-surface-border px-2.5 py-1.5 text-xs font-medium text-acento hover:border-acento">
                <Plus className="w-3.5 h-3.5" aria-hidden /> Adicionar condição
              </button>
            ) : <span />}
            <label className="inline-flex items-center gap-2 text-xs text-ink-muted cursor-pointer select-none">
              Obrigatória
              <input type="checkbox" role="switch" checked={c.obrigatorio} onChange={(e) => onChange((x) => ({ ...x, obrigatorio: e.target.checked }))} data-obrigatoria
                className="peer sr-only" />
              <span aria-hidden className="relative w-8 h-[18px] rounded-full bg-surface-border transition-colors peer-checked:bg-acento peer-focus-visible:ring-2 peer-focus-visible:ring-acento/40 after:absolute after:top-[2px] after:left-[2px] after:w-[14px] after:h-[14px] after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-[14px]" />
            </label>
          </div>
        </div>
      )}
    </li>
  );
}

/** A condição da pergunta: só aparece quando a pergunta escolhida (anterior, de seleção) é ou não é a resposta escolhida */
function EditorCondicao({ c, n, origens, somenteLeitura, onChange }: {
  c: PerguntaTela; n: number; origens: PerguntaTela[]; somenteLeitura: boolean; onChange: (f: (c: PerguntaTela) => PerguntaTela) => void;
}) {
  const cond = c.condicao!;
  const origem = origens.find((x) => x._k === cond.origem);
  const respostas = origem ? respostasPossiveis(origem) : [];
  const classe = "w-full min-w-0 border border-surface-border rounded px-2 py-1 text-xs bg-white h-8 disabled:bg-surface-alt";
  const mudar = (p: Partial<typeof cond>) => onChange((x) => ({ ...x, condicao: { ...x.condicao!, ...p } }));
  return (
    <fieldset className="space-y-1.5" data-condicao-pergunta>
      <legend className="text-xs font-medium text-ink-muted">Condição</legend>
      <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,2fr)_auto] gap-2 items-end">
        <label className="space-y-0.5"><span className="text-[11px] text-ink-subtle">Pergunta</span>
          <select value={origem ? cond.origem : ""} className={classe} aria-label={`Pergunta ${n}, pergunta da condição`} data-condicao-origem
            onChange={(e) => { const o = origens.find((x) => x._k === e.target.value); mudar({ origem: e.target.value, valor: o ? respostasPossiveis(o)[0] ?? "" : "" }); }}>
            {!origem && <option value="">Selecione</option>}
            {origens.map((o) => <option key={o._k} value={o._k}>{o.label.trim()}</option>)}
          </select>
        </label>
        <label className="space-y-0.5"><span className="text-[11px] text-ink-subtle">Condição</span>
          <select value={cond.operador} className={classe} aria-label={`Pergunta ${n}, condição`} data-condicao-operador
            onChange={(e) => mudar({ operador: e.target.value as OperadorCondicao })}>
            {(Object.keys(ROTULO_OPERADOR) as OperadorCondicao[]).map((op) => <option key={op} value={op}>{ROTULO_OPERADOR[op]}</option>)}
          </select>
        </label>
        <label className="space-y-0.5"><span className="text-[11px] text-ink-subtle">Resposta</span>
          <select value={respostas.includes(cond.valor) ? cond.valor : ""} className={classe} aria-label={`Pergunta ${n}, resposta da condição`} data-condicao-valor
            onChange={(e) => mudar({ valor: e.target.value })}>
            {!respostas.includes(cond.valor) && <option value="">Selecione</option>}
            {respostas.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </label>
        {!somenteLeitura && (
          <button type="button" onClick={() => onChange((x) => ({ ...x, condicao: null }))} aria-label={`Excluir a condição da pergunta ${n}`} title="Excluir condição" data-excluir-condicao
            className="h-8 w-8 inline-flex items-center justify-center rounded border border-surface-border text-atrasado/80 hover:text-atrasado"><Trash2 className="w-4 h-4" aria-hidden /></button>
        )}
      </div>
    </fieldset>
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
      <p className="text-xs font-medium text-ink-muted">Opções <span className="tabular-nums">({ops.length})</span></p>
      <DndContext sensors={sensores} collisionDetection={closestCenter} onDragEnd={aoSoltar}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <ul className="space-y-1.5">
            {ops.map((o, i) => (
              <LinhaOpcao key={ids[i]} id={ids[i]} somenteLeitura={somenteLeitura} n={n} i={i} marcador={c.tipo === "MULTIPLA_ESCOLHA" ? "caixa" : c.tipo === "LISTA" ? null : "radio"}>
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
        <button type="button" onClick={adicionar} data-adicionar-opcao
          className="w-full max-w-sm rounded-lg bg-acento/10 px-3 py-1.5 text-xs font-medium text-acento hover:bg-acento/15 inline-flex items-center justify-center gap-1"><Plus className="w-3 h-3" aria-hidden /> Adicionar opção</button>
      )}
    </div>
  );
}

function LinhaOpcao({ id, somenteLeitura, n, i, marcador, children }: {
  id: string; somenteLeitura: boolean; n: number; i: number; marcador: "radio" | "caixa" | null; children: React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id, disabled: somenteLeitura });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} data-linha-opcao
      className={cn("flex items-center gap-1.5", isDragging && "relative z-10")}>
      {!somenteLeitura ? (
        <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={`Arrastar a opção ${i + 1} da pergunta ${n}`} data-arrastar-opcao
          className="p-0.5 text-ink-subtle hover:text-ink cursor-grab active:cursor-grabbing touch-none"><GripVertical className="w-3.5 h-3.5" aria-hidden /></button>
      ) : null}
      {marcador && <span className={cn("w-3.5 h-3.5 border border-surface-border shrink-0", marcador === "radio" ? "rounded-full" : "rounded-[3px]")} aria-hidden data-marcador-opcao={marcador} />}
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
export function PreviaCelular({ perguntas, nome }: { perguntas: PerguntaTela[]; nome: string }) {
  const [respostas, setRespostas] = useState<Record<string, { resposta: string | null; arquivoUrl: string | null }>>({});
  // a prévia segue as condições: a pergunta condicional aparece quando a resposta de mentira atende a condição
  const porChave = new Map(perguntas.map((c) => [c._k, c]));
  return (
    <div className="mx-auto w-full max-w-[260px]" data-previa-celular>
      <p className="text-xs text-ink-muted mb-1.5">Como o técnico vê</p>
      <div className="rounded-[1.75rem] border-[6px] border-ink/80 bg-surface-page overflow-hidden shadow-sm">
        <div className="h-5 bg-ink/80 flex justify-center items-start"><span className="mt-1 w-14 h-1.5 rounded-full bg-white/30" aria-hidden /></div>
        <div className="max-h-[520px] overflow-y-auto p-3 space-y-3">
          <p className="text-xs font-semibold text-ink">Formulário: {nome.trim() || "Sem nome"}</p>
          {perguntas.length === 0 ? <p className="text-xs text-ink-muted">As perguntas aparecem aqui.</p> : perguntas.filter((c) => perguntaVisivel(c, porChave, (k) => respostas[k]?.resposta)).map((c) => (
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
