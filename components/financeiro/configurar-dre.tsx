"use client";

import { aVista } from "@/components/ui/a-vista";
import { useGravarConfig } from "@/lib/ao-mesmo-tempo/gravar";
import { useMemo, useRef, useState, type FormEvent } from "react";
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCenter, pointerWithin, useDraggable, useDroppable, useSensor, useSensors,
  type CollisionDetection, type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowUp, CornerUpLeft, FolderPlus, GripVertical, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { EVENTO_FORMULARIO_SALVO } from "@/lib/ui/sair-sem-salvar";
import { LINHA_FORA, LINHA_SOLTA, type BaseDre } from "@/lib/financeiro/dre";
import {
  API_CONFIGURAR_DRE, NOME_LINHA_MAX, configPadrao, criarGrupo, criarItem, estruturaParaTela, excluirGrupo, excluirItem,
  lugarDaCategoria, moverCategorias, moverGrupo, moverItem, renomearGrupo, renomearItem, schemaConfigDre,
  type ConfigDre, type Destino, type GrupoTela, type ItemTela,
} from "@/lib/financeiro/dre-config";
import type { CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { Input } from "@/components/ui/input";
import { ItemMenu, MenuAcoes, SeparadorMenu } from "@/components/ui/menu-acoes";
import { Modal, RodapeJanela } from "@/components/ui/modal";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { RodapeTelaCheia, SairDaTela, useTelaCheia } from "@/components/ui/tela-cheia";
import { confirmar, toast } from "@/components/ui/avisos";

export interface ConfigurarDreProps { base: BaseDre; config: ConfigDre; plano: CategoriaFinanceiraOpcao[] }

/** O nome que a janela pede: criar ou renomear a linha, o total ou o grupo */
type PedidoNome = { titulo: string; inicial: string; gravar: (nome: string) => void };

const simples = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const novoId = () => `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const [ITEM, GRUPO, CATEGORIA] = ["item:", "grupo:", "categoria:"];
const contar = (gs: readonly GrupoTela[]) => gs.reduce((n, g) => n + g.categorias.length, 0);
const categoriasEm = (n: number) => `${n} ${n === 1 ? "categoria" : "categorias"}`;

/**
 * Linha arrasta só entre as linhas; grupo próprio, para uma linha; categoria, para um grupo próprio ou uma linha (o grupo
 * fica dentro da linha: ele vence). No teclado não há ponteiro: vale a linha mais próxima.
 */
const colisao: CollisionDetection = (a) => {
  const id = String(a.active.id);
  const so = (prefixo: string) => a.droppableContainers.filter((c) => String(c.id).startsWith(prefixo));
  const noPonteiro = (prefixo: string) => pointerWithin({ ...a, droppableContainers: so(prefixo) });
  if (id.startsWith(ITEM)) return closestCenter({ ...a, droppableContainers: so(ITEM) });
  if (id.startsWith(GRUPO)) return noPonteiro(ITEM);
  const grupo = noPonteiro(GRUPO);
  return grupo.length ? grupo : noPonteiro(ITEM);
};

export function ConfigurarDre(p: ConfigurarDreProps) {
  return <ProtegerSaida><Editor {...p} /></ProtegerSaida>;
}

function Editor({ base, config, plano }: ConfigurarDreProps) {
  const tela = useTelaCheia();
  const raiz = useRef<HTMLDivElement>(null);
  const [c, setC] = useState(config);
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(new Set());
  const [linhaFiltro, setLinhaFiltro] = useState("");
  const [busca, setBusca] = useState("");
  const [pedido, setPedido] = useState<PedidoNome | null>(null);
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const sensores = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  const porId = useMemo(() => new Map(plano.map((x) => [x.id, x])), [plano]);
  const itens = useMemo(() => estruturaParaTela(c, plano), [c, plano]);
  const linhas = itens.filter((i) => i.item.tipo === "linha" && c.itens.some((x) => x.id === i.item.id));
  /** O aviso de sair sem salvar escuta o `change`: arrastar e os menus não o disparam sozinhos */
  const mudar = (novo: ConfigDre) => { setC(novo); setErro(null); raiz.current?.dispatchEvent(new Event("change", { bubbles: true })); };

  const mover = (ids: readonly string[], para: Destino) => {
    // O grupo do plano só vai para uma linha: num grupo próprio entram as categorias dele
    mudar(moverCategorias(c, para && "grupo" in para ? ids.filter((x) => !porId.get(x)?.grupo) : ids, para));
    setMarcadas(new Set());
  };
  const moverPara = (valor: string) => {
    if (!valor) return;
    mover([...marcadas], valor === "auto" ? null : valor.startsWith(GRUPO) ? { grupo: valor.slice(GRUPO.length) } : { linha: valor.slice(ITEM.length) });
  };
  const soltar = (e: DragEndEvent) => {
    setArrastando(null);
    const de = String(e.active.id), para = e.over ? String(e.over.id) : null;
    if (!para || de === para) return;
    const linha = para.startsWith(ITEM) ? para.slice(ITEM.length) : null;
    const destinoLinha = linha && itens.find((i) => i.item.id === linha)?.item.tipo === "linha" ? linha : null;
    if (de.startsWith(ITEM) && linha) return mudar(moverItem(c, de.slice(ITEM.length), { lugarDe: linha }));
    if (de.startsWith(GRUPO) && destinoLinha) return mudar(moverGrupo(c, de.slice(GRUPO.length), { linha: destinoLinha }));
    if (!de.startsWith(CATEGORIA)) return;
    const id = de.slice(CATEGORIA.length);
    // Arrastar uma das marcadas leva todas
    const ids = marcadas.has(id) ? [...marcadas] : [id];
    if (para.startsWith(GRUPO)) mover(ids, { grupo: para.slice(GRUPO.length) });
    else if (destinoLinha) mover(ids, { linha: destinoLinha });
  };

  const criar = (tipo: "linha" | "total") => setPedido({ titulo: tipo === "linha" ? "Nova linha" : "Novo total", inicial: "", gravar: (nome) => mudar(criarItem(c, tipo, nome, novoId())) });
  const excluir = async (i: ItemTela) => {
    const n = contar(i.grupos);
    if (i.item.tipo === "linha" && n && !(await confirmar({
      titulo: `Excluir a linha ${i.item.nome}?`, mensagem: `${categoriasEm(n)} da linha voltam ao lugar automático. Sem lugar automático, aparecem em Não classificados.`, confirmarTexto: "Excluir", perigo: true,
    }))) return;
    mudar(excluirItem(c, i.item.id));
  };

  const gravar = useGravarConfig(API_CONFIGURAR_DRE, { base, config });
  async function salvar(e: FormEvent) {
    e.preventDefault();
    const conferida = schemaConfigDre.safeParse(c);
    if (!conferida.success) { setErro(conferida.error.issues[0].message); return; }
    setSalvando(true); setErro(null);
    try {
      const r = await gravar({ base, config: c });
      if (!r.ok) { setErro((await r.json().catch(() => ({}))).erro ?? "Configuração não salva. Tente de novo."); return; }
      toast("Configuração salva.");
      window.dispatchEvent(new Event(EVENTO_FORMULARIO_SALVO));
      tela?.voltar({ salvo: true });
    } catch { setErro("Configuração não salva. Verifique a conexão."); } finally { setSalvando(false); }
  }

  /* O lado das categorias: o plano, com o lugar de cada uma */
  const nomeLugar = new Map(itens.map((i) => [i.item.id, `${i.numero ? `${i.numero} ` : ""}${i.item.nome}`]));
  const nomeGrupo = new Map(c.grupos.map((g) => [g.id, g.nome]));
  const lugares = new Map(plano.filter((x) => !x.grupo).map((x) => [x.id, lugarDaCategoria(c, x, porId)]));
  const escolhida = (id: string) => !!(c.linhaDe[id] || c.grupoDe[id]);
  const alvo = simples(busca.trim());
  const blocos = [...plano.filter((x) => x.grupo).sort((a, b) => (a.codigo ?? "").localeCompare(b.codigo ?? "", "pt-BR", { numeric: true }) || a.nome.localeCompare(b.nome, "pt-BR")), null]
    .map((g) => ({
      grupo: g,
      categorias: plano.filter((x) => !x.grupo && (g ? x.grupoId === g.id : !x.grupoId || !porId.has(x.grupoId)))
        .filter((x) => (!linhaFiltro || lugares.get(x.id)!.linha === linhaFiltro) && (!alvo || simples(`${g?.nome ?? ""} ${x.nome}`).includes(alvo)))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    })).filter((b) => b.categorias.length);
  const marcar = (ids: readonly string[], sim: boolean, grupoId?: string | null) => setMarcadas((m) => {
    const n = new Set(m);
    for (const id of ids) { if (sim) n.add(id); else n.delete(id); }
    if (grupoId) { if (sim) n.add(grupoId); else n.delete(grupoId); }
    return n;
  });
  const quantas = [...marcadas].filter((id) => !porId.get(id)?.grupo).length;

  return (
    <div ref={raiz} data-configurar-dre={base}>
      <form id="configurar-dre" onSubmit={salvar} className="contents" />
      <DndContext id="configurar-dre-dnd" sensors={sensores} collisionDetection={colisao} onDragStart={(e) => setArrastando(String(e.active.id))} onDragEnd={soltar} onDragCancel={() => setArrastando(null)}>
        <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          <section className="card min-w-0" data-lado-linhas>
            <header className="flex items-center justify-between gap-2 flex-wrap px-4 py-3 border-b border-surface-border">
              <h2 className="text-sm font-semibold text-ink inline-flex items-center gap-1.5">
                Linhas e totais <Dica rotulo="Linhas e totais" texto="O total soma as linhas de cima dele. Mover uma linha para baixo de um total tira a linha desse total." />
              </h2>
              <div className="flex items-center gap-2">
                <Button type="button" variant="secondary" size="sm" onClick={() => criar("linha")} data-nova-linha><Plus className="w-4 h-4" /> Nova linha</Button>
                <Button type="button" variant="secondary" size="sm" onClick={() => criar("total")} data-novo-total><Plus className="w-4 h-4" /> Novo total</Button>
              </div>
            </header>
            <SortableContext items={c.itens.map((i) => `${ITEM}${i.id}`)} strategy={verticalListSortingStrategy}>
              <ol className="divide-y divide-surface-border">
                {itens.map((i) => {
                  const k = c.itens.findIndex((x) => x.id === i.item.id);
                  return (
                    <Linha key={i.item.id} i={i} fixa={k < 0} acoes={k < 0 ? null : (
                      <MenuAcoes rotulo={`Ações de ${i.item.nome}`}>
                        {(fechar) => (
                          <>
                            <ItemMenu id="renomear" icone={Pencil} onClick={() => { fechar(); setPedido({ titulo: i.item.tipo === "linha" ? "Renomear linha" : "Renomear total", inicial: i.item.nome, gravar: (n) => mudar(renomearItem(c, i.item.id, n)) }); }}>Renomear</ItemMenu>
                            {i.item.tipo === "linha" && <ItemMenu id="novo-grupo" icone={FolderPlus} onClick={() => { fechar(); setPedido({ titulo: "Novo grupo", inicial: "", gravar: (n) => mudar(criarGrupo(c, i.item.id, n, novoId())) }); }}>Novo grupo</ItemMenu>}
                            <ItemMenu id="subir" icone={ArrowUp} desabilitado={k === 0} onClick={() => { fechar(); mudar(moverItem(c, i.item.id, "cima")); }}>Mover para cima</ItemMenu>
                            <ItemMenu id="descer" icone={ArrowDown} desabilitado={k === c.itens.length - 1} onClick={() => { fechar(); mudar(moverItem(c, i.item.id, "baixo")); }}>Mover para baixo</ItemMenu>
                            <SeparadorMenu />
                            <ItemMenu id="excluir" icone={Trash2} perigo onClick={() => { fechar(); void excluir(i); }}>Excluir</ItemMenu>
                          </>
                        )}
                      </MenuAcoes>
                    )} aoVer={() => setLinhaFiltro(i.item.id)}>
                      {i.grupos.map((g) => (g.proprio ? (
                        <GrupoProprio key={g.chave} g={g} acoes={(
                          <MenuAcoes rotulo={`Ações de ${g.nome}`}>
                            {(fechar) => {
                              const daLinha = c.grupos.filter((x) => x.linha === i.item.id);
                              const n = daLinha.findIndex((x) => x.id === g.proprio);
                              return (
                                <>
                                  <ItemMenu id="renomear" icone={Pencil} onClick={() => { fechar(); setPedido({ titulo: "Renomear grupo", inicial: g.nome, gravar: (v) => mudar(renomearGrupo(c, g.proprio!, v)) }); }}>Renomear</ItemMenu>
                                  <ItemMenu id="subir" icone={ArrowUp} desabilitado={n <= 0} onClick={() => { fechar(); mudar(moverGrupo(c, g.proprio!, "cima")); }}>Mover para cima</ItemMenu>
                                  <ItemMenu id="descer" icone={ArrowDown} desabilitado={n >= daLinha.length - 1} onClick={() => { fechar(); mudar(moverGrupo(c, g.proprio!, "baixo")); }}>Mover para baixo</ItemMenu>
                                  <SeparadorMenu />
                                  {linhas.filter((l) => l.item.id !== i.item.id).map((l) => (
                                    <ItemMenu key={l.item.id} id={`linha-${l.item.id}`} icone={CornerUpLeft} onClick={() => { fechar(); mudar(moverGrupo(c, g.proprio!, { linha: l.item.id })); }}>Mover para {l.numero} {l.item.nome}</ItemMenu>
                                  ))}
                                  <SeparadorMenu />
                                  <ItemMenu id="excluir" icone={Trash2} perigo onClick={() => { fechar(); mudar(excluirGrupo(c, g.proprio!)); }}>Excluir</ItemMenu>
                                </>
                              );
                            }}
                          </MenuAcoes>
                        )} />
                      ) : (
                        <li key={g.chave} className="flex items-baseline justify-between gap-2 py-1 pl-6 text-sm text-ink-muted" data-grupo-plano={g.nome}>
                          <span className="min-w-0">{g.nome}</span><span className="text-xs whitespace-nowrap">{categoriasEm(g.categorias.length)}</span>
                        </li>
                      )))}
                    </Linha>
                  );
                })}
              </ol>
            </SortableContext>
          </section>

          <section className="card min-w-0 lg:sticky lg:top-0" data-lado-categorias>
            <header className="space-y-2 px-4 py-3 border-b border-surface-border">
              <h2 className="text-sm font-semibold text-ink inline-flex items-center gap-1.5">
                Categorias <Dica rotulo="Categorias" texto="Arraste a categoria para uma linha ou um grupo, ou marque e use Mover para. O lugar automático vem do código do grupo no plano de categorias." />
              </h2>
              <div className="flex gap-2 flex-wrap" data-sem-aviso>
                <Input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar" aria-label="Pesquisar categoria" className="flex-1 min-w-40" data-pesquisar-categoria />
                <select value={linhaFiltro} onChange={(e) => setLinhaFiltro(e.target.value)} aria-label="Linha" data-filtro-linha
                  className="h-9 min-w-0 max-w-full sm:max-w-64 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink">
                  <option value="">Todas as linhas</option>
                  {itens.filter((i) => i.item.tipo === "linha").map((i) => <option key={i.item.id} value={i.item.id}>{nomeLugar.get(i.item.id)}</option>)}
                </select>
              </div>
              {quantas > 0 && (
                <div className="flex items-center gap-2 flex-wrap text-sm" data-selecao-categorias data-sem-aviso>
                  <span className="text-ink">{quantas} {quantas === 1 ? "marcada" : "marcadas"}</span>
                  <select value="" onChange={(e) => moverPara(e.target.value)} aria-label="Mover para" data-mover-para
                    className="h-9 min-w-0 flex-1 rounded-lg border border-surface-border bg-white px-2 text-sm text-ink">
                    <option value="">Mover para…</option>
                    {linhas.map((l) => [
                      <option key={l.item.id} value={`${ITEM}${l.item.id}`}>{nomeLugar.get(l.item.id)}</option>,
                      ...c.grupos.filter((g) => g.linha === l.item.id).map((g) => <option key={g.id} value={`${GRUPO}${g.id}`}>{"\u00a0\u00a0\u00a0"}{g.nome}</option>),
                    ])}
                    <option value={`${ITEM}${LINHA_FORA.id}`}>{LINHA_FORA.nome}</option>
                    <option value="auto">Lugar automático</option>
                  </select>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setMarcadas(new Set())}>Limpar</Button>
                </div>
              )}
            </header>
            <div className="lg:max-h-[62dvh] overflow-y-auto divide-y divide-surface-border">
              {!blocos.length && <p className="px-4 py-6 text-sm text-ink-muted text-center" data-sem-categorias>Nenhuma categoria encontrada.</p>}
              {blocos.map((b) => {
                const ids = b.categorias.map((x) => x.id);
                const todas = ids.every((x) => marcadas.has(x));
                return (
                  <div key={b.grupo?.id ?? "sem"} className="py-1" data-bloco-categorias={b.grupo?.nome ?? "Sem grupo"}>
                    <label className="flex items-center gap-2 px-4 py-1.5 text-xs font-semibold text-ink-muted" data-sem-aviso>
                      <input type="checkbox" checked={todas} onChange={() => marcar(ids, !todas, b.grupo?.id)} /> {b.grupo ? `${b.grupo.codigo ? `${b.grupo.codigo} ` : ""}${b.grupo.nome}` : "Sem grupo"}
                    </label>
                    <ul>
                      {b.categorias.map((x) => {
                        const l = lugares.get(x.id)!;
                        return (
                          <Categoria key={x.id} id={x.id} nome={x.nome} inativa={!x.ativo} marcada={marcadas.has(x.id)} aoMarcar={(sim) => { marcar([x.id], sim); if (!sim && b.grupo) marcar([b.grupo.id], false); }}
                            lugar={`${nomeLugar.get(l.linha) ?? "Não classificados"}${l.grupo ? ` › ${nomeGrupo.get(l.grupo)}` : ""}`} automatica={!escolhida(x.id)} />
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
        <DragOverlay dropAnimation={null}>
          {arrastando && !arrastando.startsWith(ITEM) && (
            <span className="inline-flex items-center gap-2 rounded-lg border border-acento bg-white px-3 py-2 text-sm text-ink shadow-lg">
              {arrastando.startsWith(GRUPO) ? nomeGrupo.get(arrastando.slice(GRUPO.length))
                : quantas > 1 && marcadas.has(arrastando.slice(CATEGORIA.length)) ? categoriasEm(quantas) : porId.get(arrastando.slice(CATEGORIA.length))?.nome}
            </span>
          )}
        </DragOverlay>
      </DndContext>

      <JanelaNome pedido={pedido} fechar={() => setPedido(null)} />
      <RodapeTelaCheia>
        <div className="flex items-center justify-between gap-x-3 gap-y-2 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <SairDaTela aoSairFora={() => {}} />
            <Button type="button" variant="ghost" onClick={() => mudar(configPadrao())} data-restaurar-padrao><RotateCcw className="w-4 h-4" /> Restaurar padrão</Button>
          </div>
          <div className="flex items-center gap-3 max-sm:ml-auto">
            {erro && <p ref={aVista} className="text-sm text-atrasado" role="alert" data-erro-configurar>{erro}</p>}
            <Button type="submit" form="configurar-dre" disabled={salvando} data-salvar-configuracao>{salvando ? "Salvando…" : "Salvar"}</Button>
          </div>
        </div>
      </RodapeTelaCheia>
    </div>
  );
}

/** Uma linha ou um total da estrutura. `fixa`: fora do resultado e Não classificados, que o sistema põe sozinho */
function Linha({ i, fixa, acoes, aoVer, children }: { i: ItemTela; fixa: boolean; acoes: React.ReactNode; aoVer: () => void; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging, isOver, active } = useSortable({ id: `${ITEM}${i.item.id}`, disabled: { draggable: fixa, droppable: i.item.id === LINHA_SOLTA.id } });
  const total = i.item.tipo === "total";
  const recebe = isOver && !total && !String(active?.id).startsWith(ITEM);
  const n = contar(i.grupos);
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} data-item-dre={i.item.id} data-tipo-item={i.item.tipo}
      className={cn("px-3 py-2 bg-white", total && "bg-surface-alt", recebe && "ring-2 ring-inset ring-acento", isDragging && "relative z-10 shadow-lg")}>
      <div className="flex items-center gap-2">
        {fixa ? <span className="w-6 shrink-0" /> : (
          <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={`Arrastar ${i.item.nome}`} title="Arrastar para mover" data-arrastar-linha
            className="p-1 text-ink-subtle hover:text-ink cursor-grab active:cursor-grabbing touch-none"><GripVertical className="w-4 h-4" aria-hidden /></button>
        )}
        <span className={cn("min-w-0 flex-1 text-sm text-ink", total ? "font-semibold" : "font-medium", fixa && "text-ink-muted")}>{i.numero && <span className="tabular-nums">{i.numero} </span>}{i.item.nome}</span>
        {!total && <button type="button" onClick={aoVer} className="text-xs text-primary-700 hover:underline whitespace-nowrap" data-ver-categorias>{categoriasEm(n)}</button>}
        {acoes}
      </div>
      {!total && i.grupos.length > 0 && <ul className="pl-6 pr-1">{children}</ul>}
    </li>
  );
}

/** Um grupo criado pela empresa: arrasta para outra linha e recebe categorias */
function GrupoProprio({ g, acoes }: { g: GrupoTela; acoes: React.ReactNode }) {
  const id = `${GRUPO}${g.proprio}`;
  const alvo = useDroppable({ id });
  const { listeners, setNodeRef, isDragging } = useDraggable({ id });
  return (
    <li ref={alvo.setNodeRef} className={cn("flex items-center gap-1 rounded text-sm text-ink", alvo.isOver && "ring-2 ring-acento", isDragging && "opacity-40")} data-grupo-proprio={g.nome}>
      {/* Só com o ponteiro: no teclado, o menu ao lado move o grupo */}
      <span ref={setNodeRef} onPointerDown={listeners?.onPointerDown as React.PointerEventHandler<HTMLSpanElement> | undefined} title="Arrastar para mover"
        className="p-1 text-ink-subtle hover:text-ink cursor-grab active:cursor-grabbing touch-none" data-arrastar-grupo><GripVertical className="w-3.5 h-3.5" aria-hidden /></span>
      <span className="min-w-0 flex-1">{g.nome}</span>
      <span className="text-xs text-ink-muted whitespace-nowrap">{categoriasEm(g.categorias.length)}</span>
      {acoes}
    </li>
  );
}

function Categoria({ id, nome, inativa, marcada, aoMarcar, lugar, automatica }: { id: string; nome: string; inativa: boolean; marcada: boolean; aoMarcar: (sim: boolean) => void; lugar: string; automatica: boolean }) {
  const { listeners, setNodeRef, isDragging } = useDraggable({ id: `${CATEGORIA}${id}` });
  return (
    <li className={cn("flex items-start gap-2 px-4 py-1.5 hover:bg-surface-alt/60", isDragging && "opacity-40")} data-categoria-config={nome}>
      <input type="checkbox" checked={marcada} onChange={(e) => aoMarcar(e.target.checked)} aria-label={`Marcar ${nome}`} className="mt-1" data-sem-aviso />
      <span ref={setNodeRef} onPointerDown={listeners?.onPointerDown as React.PointerEventHandler<HTMLSpanElement> | undefined} title="Arrastar para mover"
        className="mt-0.5 text-ink-subtle hover:text-ink cursor-grab active:cursor-grabbing touch-none" data-arrastar-categoria><GripVertical className="w-4 h-4" aria-hidden /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-ink">{nome}{inativa && <span className="text-xs text-ink-muted"> (inativa)</span>}</span>
        <span className="block text-xs text-ink-muted" data-lugar-categoria>{lugar}{automatica && " · automático"}</span>
      </span>
    </li>
  );
}

function JanelaNome({ pedido, fechar }: { pedido: PedidoNome | null; fechar: () => void }) {
  return (
    <Modal aberto={!!pedido} onFechar={fechar} titulo={pedido?.titulo ?? ""}>
      {pedido && <FormNome key={`${pedido.titulo}${pedido.inicial}`} pedido={pedido} fechar={fechar} />}
    </Modal>
  );
}
function FormNome({ pedido, fechar }: { pedido: PedidoNome; fechar: () => void }) {
  const [nome, setNome] = useState(pedido.inicial);
  return (
    <form onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); if (!nome.trim()) return; pedido.gravar(nome); fechar(); }} data-form-nome>
      <label className="block text-sm font-medium text-ink">Nome
        <Input autoFocus value={nome} maxLength={NOME_LINHA_MAX} onChange={(e) => setNome(e.target.value)} className="mt-1" data-nome-linha />
      </label>
      <RodapeJanela>
        <Button type="button" variant="secondary" onClick={fechar}>Cancelar</Button>
        <Button type="submit" disabled={!nome.trim()}>Aplicar</Button>
      </RodapeJanela>
    </form>
  );
}

