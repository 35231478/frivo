"use client";

import { semAcento } from "@/lib/listagem";
import { ExcluirRegistro } from "@/components/exclusao/excluir-registro";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { paletaSelecao } from "@/lib/ui/tokens";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, pointerWithin, rectIntersection, useDraggable, useDroppable, useSensor, useSensors,
  type Announcements, type CollisionDetection, type DragEndEvent, type DragStartEvent, type ScreenReaderInstructions,
} from "@dnd-kit/core";
import {
  AlertTriangle, ArrowRightLeft, Check, GripVertical, Loader2, Plus, Search, Truck, UserCheck, UserMinus, UserX, Users, X, Lock, Pencil,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { AvatarTecnico } from "@/components/ui/avatar-tecnico";
import { InativarRegistro } from "@/components/ui/inativar-registro";
import { MenuAcoes, ItemMenu, SeparadorMenu } from "@/components/ui/menu-acoes";
import { toast } from "@/components/ui/avisos";
import { Dica } from "@/components/ui/dica";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

export interface ColabMontador { id: string; nome: string; funcao: string; ausente: string | null; foto: string | null }
export interface EquipeMontador {
  /** Identificador estável na tela (o id da equipe, ou "nova-N" para as criadas aqui). */
  chave: string; id?: string; nome: string; cor: string; liderId: string | null; membros: string[]; veiculos: string[];
}

const CORES = paletaSelecao;
const POOL = "pool";

/** Assinatura da composição (para saber se há alterações não salvas). */
const assinatura = (eqs: EquipeMontador[]) => JSON.stringify(eqs.map((e) => [e.chave, e.nome.trim(), e.cor, e.liderId, [...e.membros].sort()]));

/** Rótulo do que está sendo arrastado ou do alvo, para o leitor de tela ("pool|t1", "eq|chave|t1", "eq|chave") */
function rotuloDnd(id: string | number | undefined, equipes: EquipeMontador[], porId: Map<string, ColabMontador>) {
  if (id == null) return "";
  const [tipo, a, b] = String(id).split("|");
  if (tipo === "pool") return a ? porId.get(a)?.nome ?? "" : "a lista de colaboradores";
  const eq = equipes.find((e) => e.chave === a)?.nome ?? "equipe";
  return b ? porId.get(b)?.nome ?? "" : `equipe ${eq}`;
}

const INSTRUCOES: ScreenReaderInstructions = {
  draggable: "Para arrastar, aperte espaço ou enter. Use as setas para levar até a equipe e aperte espaço ou enter para soltar; Esc cancela. Sem arrastar: use o menu de ações da pessoa.",
};

/** Mouse e toque: onde o ponteiro está; teclado (sem ponteiro): a caixa mais sobreposta */
const colisao: CollisionDetection = (args) => (args.pointerCoordinates ? pointerWithin(args) : rectIntersection(args));

/**
 * Montador de equipes, na gaveta "Equipes" da tela de Colaboradores.
 * - Colaboradores à esquerda, equipes à direita, uma pessoa por linha, com o nome inteiro.
 * - Arrastar da lista para uma equipe ADICIONA (a pessoa pode estar em mais de uma); de uma equipe para outra MOVE;
 *   de volta para a lista TIRA da equipe. Enquanto arrasta, as equipes ficam marcadas e a de baixo do ponteiro diz
 *   "Soltar em <equipe>".
 * - Sem arrastar: o "+" de cada colaborador (adicionar a uma equipe) e o menu ⋮ de cada membro (definir líder,
 *   mover para outra equipe, tirar da equipe). O líder aparece primeiro, com o selo "Líder".
 * - Teclado: espaço ou enter pega, setas levam, espaço ou enter solta (KeyboardSensor).
 * Nada é gravado até "Salvar composição". Veículos não mudam aqui (ficam na ficha da equipe).
 */
export function MontadorEquipes({ equipesIniciais, colaboradores, podeGerenciar, onAlterado, buscaInicial = "", buscaEquipeInicial = "" }: {
  equipesIniciais: EquipeMontador[]; colaboradores: ColabMontador[]; podeGerenciar: boolean;
  /** A gaveta pergunta antes de fechar com alteração não salva */
  onAlterado?: (alterado: boolean) => void;
  /** Decisão D19: a busca que veio do endereço antigo `/equipes` (de pessoa e de equipe) */
  buscaInicial?: string; buscaEquipeInicial?: string;
}) {
  const router = useRouter();
  const [base, setBase] = useState(equipesIniciais);
  const [equipes, setEquipes] = useState(equipesIniciais);
  const [busca, setBusca] = useState(buscaInicial);
  const [buscaEquipe, setBuscaEquipe] = useState(buscaEquipeInicial);
  const [soSemEquipe, setSoSemEquipe] = useState(false);
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState("");
  const [seq, setSeq] = useState(1);
  const [portalPronto, setPortalPronto] = useState(false);
  useEffect(() => { setPortalPronto(true); }, []);

  useEffect(() => { setBase(equipesIniciais); setEquipes(equipesIniciais); }, [equipesIniciais]);
  const porId = useMemo(() => new Map(colaboradores.map((c) => [c.id, c])), [colaboradores]);
  const alterado = assinatura(equipes) !== assinatura(base);
  useEffect(() => { onAlterado?.(alterado); }, [alterado, onAlterado]);

  // Arrastando pelo teclado, o Esc cancela o arrastar e não fecha a gaveta (ela ignora o Esc já tratado)
  useEffect(() => {
    if (!arrastando) return;
    const marcar = (e: KeyboardEvent) => { if (e.key === "Escape") e.preventDefault(); };
    window.addEventListener("keydown", marcar, true);
    return () => window.removeEventListener("keydown", marcar, true);
  }, [arrastando]);

  // Aviso ao sair com alterações não salvas
  useEffect(() => {
    if (!alterado) return;
    const aviso = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", aviso);
    return () => window.removeEventListener("beforeunload", aviso);
  }, [alterado]);

  const equipesDe = useMemo(() => {
    const m = new Map<string, EquipeMontador[]>();
    for (const e of equipes) for (const id of e.membros) m.set(id, [...(m.get(id) ?? []), e]);
    return m;
  }, [equipes]);
  const semEquipe = colaboradores.filter((c) => !equipesDe.get(c.id)?.length);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }), // segurar para arrastar no celular
    useSensor(KeyboardSensor), // espaço ou enter pega, setas levam, espaço ou enter solta, Esc cancela
  );
  const anuncios: Announcements = {
    onDragStart: ({ active }) => `Pegou ${rotuloDnd(active.id, equipes, porId)}.`,
    onDragOver: ({ active, over }) => (over ? `${rotuloDnd(active.id, equipes, porId)} sobre ${rotuloDnd(over.id, equipes, porId)}.` : `${rotuloDnd(active.id, equipes, porId)} fora de uma equipe.`),
    onDragEnd: ({ active, over }) => (over ? `${rotuloDnd(active.id, equipes, porId)} solto em ${rotuloDnd(over.id, equipes, porId)}.` : `${rotuloDnd(active.id, equipes, porId)} solto fora: nada mudou.`),
    onDragCancel: ({ active }) => `Cancelado: ${rotuloDnd(active.id, equipes, porId)} ficou onde estava.`,
  };

  /* ───────── Operações sobre a composição ───────── */
  const mudar = (fn: (eqs: EquipeMontador[]) => EquipeMontador[]) => { setOk(""); setEquipes((eqs) => fn(eqs)); };
  function adicionar(chave: string, tecId: string) {
    mudar((eqs) => eqs.map((e) => e.chave !== chave ? e : { ...e, membros: e.membros.includes(tecId) ? e.membros : [...e.membros, tecId] }));
  }
  function definirLider(chave: string, tecId: string | null) {
    mudar((eqs) => eqs.map((e) => e.chave !== chave ? e : { ...e, liderId: tecId }));
  }
  function remover(chave: string, tecId: string) {
    mudar((eqs) => eqs.map((e) => e.chave !== chave ? e : { ...e, membros: e.membros.filter((m) => m !== tecId), liderId: e.liderId === tecId ? null : e.liderId }));
  }
  function mover(de: string, para: string, tecId: string) {
    if (de === para) return;
    mudar((eqs) => eqs.map((e) => {
      if (e.chave === de) return { ...e, membros: e.membros.filter((m) => m !== tecId), liderId: e.liderId === tecId ? null : e.liderId };
      if (e.chave === para) return { ...e, membros: e.membros.includes(tecId) ? e.membros : [...e.membros, tecId] };
      return e;
    }));
  }
  function novaEquipe() {
    const chave = `nova-${seq}`; setSeq((n) => n + 1);
    mudar((eqs) => [...eqs, { chave, nome: `Nova equipe ${seq}`, cor: CORES[(eqs.length) % CORES.length], liderId: null, membros: [], veiculos: [] }]);
    setTimeout(() => document.querySelector<HTMLTextAreaElement>(`[data-nome-equipe="${chave}"]`)?.select(), 50);
  }

  function aoIniciar(e: DragStartEvent) { setArrastando(String(e.active.id)); }
  function aoSoltar(e: DragEndEvent) {
    setArrastando(null);
    const origem = String(e.active.id); const destino = e.over ? String(e.over.id) : null;
    if (!destino) return;
    // ids: "pool|<tec>" ou "eq|<chave>|<tec>"; destinos: "pool", "eq|<chave>"
    const [tipoO, a, b] = origem.split("|");
    const tecId = tipoO === "pool" ? a : b; const de = tipoO === "eq" ? a : null;
    const [tipoD, para] = destino.split("|");
    if (tipoD === "pool") { if (de) remover(de, tecId); return; }
    if (de) mover(de, para, tecId); else adicionar(para, tecId);
  }

  async function salvar() {
    setErro(""); setOk("");
    const semNome = equipes.find((e) => !e.nome.trim());
    if (semNome) { setErro("Toda equipe precisa de um nome."); return; }
    setSalvando(true);
    try {
      const res = await fetch("/api/equipes/montador", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ equipes: equipes.map((e) => ({ id: e.id, chave: e.chave, nome: e.nome.trim(), cor: e.cor, liderId: e.liderId, membroIds: e.membros })) }),
      });
      const d = await res.json().catch(() => ({}));
      // Recusado: a composição montada fica na tela (nada se perde) e a barra diz por quê
      if (!res.ok) { setErro(d.erro ?? "Não foi possível salvar a composição. Tente de novo."); toast(d.erro ?? "Não foi possível salvar a composição. Tente de novo.", "erro"); return; }
      const salvas = equipes.map((e) => (d.criadas?.[e.chave] ? { ...e, id: d.criadas[e.chave], chave: d.criadas[e.chave] } : e));
      setEquipes(salvas); setBase(salvas);
      setOk("Composição salva.");
      toast("Composição salva.");
      router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); toast("Sem conexão. Tente de novo.", "erro"); } finally { setSalvando(false); }
  }

  const termo = semAcento(busca);
  const pool = colaboradores.filter((c) => (!soSemEquipe || !equipesDe.get(c.id)?.length) && (!termo || semAcento(`${c.nome} ${c.funcao}`).includes(termo)));
  const arrastado = arrastando ? porId.get(arrastando.split("|").at(-1)!) : null;
  const origemEquipe = arrastando?.startsWith("eq|") ? arrastando.split("|")[1] : null;

  return (
    <div className="space-y-4" data-montador>
      {/* Resumo (o título é o da gaveta) */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <p className="text-sm text-ink-muted flex items-center gap-1.5">Montar equipes
            <Dica texto="Arraste os colaboradores para a equipe; de volta para a lista, a pessoa sai da equipe. Sem arrastar: o + de cada colaborador e o menu de cada membro (líder, mover, excluir)." rotulo="Montar equipes" lado="direita" />
          </p>
          {!podeGerenciar && <p className="text-sm text-ink-muted mt-0.5" data-somente-leitura>Somente leitura: requer a permissão Equipes › gerenciar.</p>}
        </div>
        <div className="flex items-center gap-2 text-sm" data-resumo-montador>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-white px-3 py-2"><Users className="w-4 h-4 text-primary-600" /><b className="tabular-nums">{equipes.length}</b> {equipes.length === 1 ? "equipe" : "equipes"}</span>
          <span className={cn("inline-flex items-center gap-1.5 rounded-lg border px-3 py-2", semEquipe.length ? "border-atencao/20 bg-atencao-claro text-atencao-texto" : "border-surface-border bg-white")} data-sem-equipe-total>
            <UserX className="w-4 h-4" /><b className="tabular-nums">{semEquipe.length}</b> sem equipe
          </span>
        </div>
      </div>

      <DndContext sensors={sensors} collisionDetection={colisao} onDragStart={aoIniciar} onDragEnd={aoSoltar} onDragCancel={() => setArrastando(null)}
        accessibility={{ announcements: anuncios, screenReaderInstructions: INSTRUCOES }}>
        <div className="grid gap-4 md:grid-cols-[minmax(260px,320px)_1fr] items-start">
          {/* ── Colaboradores ── */}
          <Pool tirando={!!origemEquipe}>
            <div className="p-3 border-b border-surface-border space-y-2">
              <p className="text-sm font-semibold text-ink flex items-center gap-1.5"><Users className="w-4 h-4 text-ink-subtle" /> Colaboradores <span className="text-xs font-normal text-ink-muted">({colaboradores.length})</span></p>
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-subtle pointer-events-none" />
                <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar colaborador…" aria-label="Pesquisar colaborador no montador"
                  className="w-full bg-white border border-surface-border rounded-lg pl-8 pr-3 py-2 text-sm focus:outline-none focus:border-primary-500" />
              </div>
              <label className="flex items-center gap-2 text-xs text-ink-muted select-none">
                <input type="checkbox" checked={soSemEquipe} onChange={(e) => setSoSemEquipe(e.target.checked)} className="accent-primary-600" aria-label="Só sem equipe" /> Só quem está sem equipe
              </label>
            </div>
            <ul className="p-2 space-y-1.5 max-h-[50vh] md:max-h-[calc(100vh-300px)] overflow-y-auto" data-pool>
              {colaboradores.length === 0
                ? <li><PrimeiraVez compacto frase="Nenhum colaborador cadastrado." acao={podeGerenciar && <AcaoVazio rotulo="Novo colaborador" href="/colaboradores/novo" />} /></li>
                : pool.length === 0 && <li><SemResultado compacto busca={busca.trim() || undefined} onLimpar={() => { setBusca(""); setSoSemEquipe(false); }} /></li>}
              {pool.map((c) => (
                <CartaoColab key={c.id} id={`pool|${c.id}`} c={c} desabilitado={!podeGerenciar}
                  equipesDele={equipesDe.get(c.id) ?? []} todas={equipes}
                  onAdicionar={podeGerenciar ? (chave) => adicionar(chave, c.id) : undefined} />
              ))}
            </ul>
          </Pool>

          {/* ── Equipes ── */}
          <div className="space-y-3 min-w-0">
          {(equipes.length > 6 || buscaEquipe) && (
            <div className="relative max-w-xs">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-subtle pointer-events-none" />
              <input value={buscaEquipe} onChange={(ev) => setBuscaEquipe(ev.target.value)} placeholder="Pesquisar equipe…" aria-label="Pesquisar equipe"
                className="w-full bg-white border border-surface-border rounded-lg pl-8 pr-3 py-2 text-sm focus:outline-none focus:border-primary-500" />
            </div>
          )}
          <div className="grid gap-4 lg:grid-cols-2 items-start" data-equipes>
            {equipes.filter((e) => !buscaEquipe.trim() || !e.id || semAcento(e.nome).includes(semAcento(buscaEquipe))).map((e) => (
              <CaixaEquipe key={e.chave} e={e} todas={equipes} porId={porId} podeGerenciar={podeGerenciar}
                alvoPossivel={!!arrastando && origemEquipe !== e.chave}
                onNome={(nome) => mudar((eqs) => eqs.map((x) => (x.chave === e.chave ? { ...x, nome } : x)))}
                onCor={() => mudar((eqs) => eqs.map((x) => (x.chave === e.chave ? { ...x, cor: CORES[(CORES.indexOf(x.cor) + 1) % CORES.length] } : x)))}
                onLider={(id) => definirLider(e.chave, id)}
                onRemover={(id) => remover(e.chave, id)}
                onMover={(id, para) => mover(e.chave, para, id)}
                onDescartarNova={() => mudar((eqs) => eqs.filter((x) => x.chave !== e.chave))}
                onInativada={() => { setEquipes((eqs) => eqs.filter((x) => x.chave !== e.chave)); setBase((eqs) => eqs.filter((x) => x.chave !== e.chave)); router.refresh(); }}
              />
            ))}
            {podeGerenciar && (
              <button type="button" onClick={novaEquipe} data-nova-equipe
                className="min-h-[120px] rounded-card border-2 border-dashed border-surface-border hover:border-primary-400 text-ink-muted hover:text-primary-600 flex flex-col items-center justify-center gap-1.5 transition-colors">
                <Plus className="w-6 h-6" /><span className="text-sm font-semibold">Nova equipe</span>
              </button>
            )}
          </div>
          </div>
        </div>

        {/* Em portal: a gaveta usa transform, que deslocaria o cartão arrastado para longe do ponteiro */}
        {portalPronto && createPortal(<DragOverlay>
          {arrastado ? (
            <div className="flex items-center gap-2.5 rounded-lg border-2 border-primary-500 bg-white px-3 py-2 shadow-xl text-sm cursor-grabbing" data-arrastando>
              <AvatarTecnico nome={arrastado.nome} fotoUrl={arrastado.foto} size={28} />
              <span className="min-w-0">
                <span className="block font-medium text-ink">{arrastado.nome}</span>
                <span className="block text-xs text-ink-muted">{arrastado.funcao}</span>
              </span>
            </div>
          ) : null}
        </DragOverlay>, document.body)}
      </DndContext>

      {/* Barra de salvar */}
      {podeGerenciar && (
        <div className="sticky bottom-0 z-10 -mx-1 pt-2" data-barra-montador>
          <div className="flex items-center gap-3 bg-white/95 backdrop-blur border border-surface-border rounded-card shadow-lg px-4 py-3">
            <span className={cn("text-xs flex-1", erro ? "text-atrasado" : ok ? "text-ok-texto" : alterado ? "text-atencao-texto" : "text-ink-muted")} data-status-montador>
              {erro ? <><AlertTriangle className="inline w-3.5 h-3.5" /> {erro}</> : ok ? <><Check className="inline w-3.5 h-3.5" /> {ok}</> : alterado ? "Há alterações não salvas." : "Nenhuma alteração."}
            </span>
            <button type="button" disabled={!alterado || salvando} onClick={() => { setEquipes(base); setErro(""); }}
              className="px-3 py-2 text-sm rounded-lg border border-surface-border text-ink hover:bg-surface-alt disabled:opacity-40">Descartar</button>
            <button type="button" disabled={!alterado || salvando} onClick={salvar}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-primary-500 hover:bg-primary-600 text-white disabled:opacity-40">
              {salvando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Salvar composição
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ───────── Peças ───────── */
function Pool({ tirando, children }: { tirando: boolean; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: POOL });
  return (
    <section ref={setNodeRef} data-pool-alvo={tirando || undefined}
      className={cn("relative bg-white border-2 rounded-card md:sticky md:top-0 transition-colors",
        tirando && isOver ? "border-atrasado/60 bg-atrasado-claro/40" : tirando ? "border-dashed border-atrasado/40" : "border-surface-border")}>
      {tirando && (
        <p className={cn("px-3 py-2 text-xs font-medium flex items-center gap-1.5 border-b", isOver ? "text-atrasado bg-atrasado-claro border-atrasado/20" : "text-ink-muted border-surface-border")} data-soltar-tirar>
          <UserMinus className="w-3.5 h-3.5" /> Soltar aqui exclui da equipe
        </p>
      )}
      {children}
    </section>
  );
}

function CartaoColab({ id, c, equipesDele, todas, desabilitado, onAdicionar }: {
  id: string; c: ColabMontador; equipesDele: EquipeMontador[]; todas: EquipeMontador[]; desabilitado: boolean; onAdicionar?: (chave: string) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id, disabled: desabilitado });
  return (
    <li ref={setNodeRef} data-colab-pool={c.id} data-sem-equipe={!equipesDele.length || undefined}
      className={cn("flex items-start gap-2 rounded-lg border px-2 py-2 bg-white", isDragging && "opacity-40",
        !equipesDele.length ? "border-atencao/30" : "border-surface-border")}>
      <span {...listeners} {...attributes} className={cn("flex items-start gap-2 min-w-0 flex-1 touch-none rounded focus-visible:ring-2 focus-visible:ring-acento", !desabilitado && "cursor-grab active:cursor-grabbing")}>
        {!desabilitado && <GripVertical className="w-3.5 h-3.5 mt-2 text-ink-subtle shrink-0" />}
        <AvatarTecnico nome={c.nome} fotoUrl={c.foto} size={32} />
        <span className="min-w-0">
          <span className="block text-sm text-ink break-words" data-nome-colab>{c.nome}</span>
          <span className="block text-xs text-ink-muted">{c.funcao}{c.ausente ? ` · ${c.ausente}` : ""}</span>
          <span className="block text-xs mt-0.5" data-equipes-colab>
            {equipesDele.length
              ? equipesDele.map((e) => <span key={e.chave} className="inline-flex items-center gap-1 mr-2 text-ink-muted"><span className="w-2 h-2 rounded-full" style={{ backgroundColor: e.cor }} />{e.nome}</span>)
              : <span className="text-atencao-texto font-medium">Sem equipe</span>}
          </span>
        </span>
      </span>
      {onAdicionar && (
        <MenuAcoes rotulo={`Adicionar ${c.nome} a uma equipe`} gatilho={<Plus className="w-4 h-4" />}
          classeGatilho="p-1.5 rounded text-ink-subtle hover:text-primary-600 hover:bg-primary-50 shrink-0">
          {(fechar) => (
            <>
              <p className="px-3 py-1.5 text-xs text-ink-muted">Adicionar à equipe</p>
              {todas.length === 0 && <PrimeiraVez frase="Nenhuma equipe cadastrada." texto="A primeira sai em Nova equipe." />}
              {todas.map((e) => {
                const ja = equipesDele.some((x) => x.chave === e.chave);
                return (
                  <ItemMenu key={e.chave} id={`adicionar-${e.chave}`} icone={Plus} desabilitado={ja} motivo={ja ? "Já está nesta equipe." : null}
                    onClick={() => { fechar(); onAdicionar(e.chave); }}>{e.nome}</ItemMenu>
                );
              })}
            </>
          )}
        </MenuAcoes>
      )}
    </li>
  );
}

function CaixaEquipe({ e, todas, porId, podeGerenciar, alvoPossivel, onNome, onCor, onLider, onRemover, onMover, onDescartarNova, onInativada }: {
  e: EquipeMontador; todas: EquipeMontador[]; porId: Map<string, ColabMontador>; podeGerenciar: boolean; alvoPossivel: boolean;
  onNome: (n: string) => void; onCor: () => void; onLider: (id: string | null) => void; onRemover: (id: string) => void; onMover: (id: string, para: string) => void;
  onDescartarNova: () => void; onInativada: () => void;
}) {
  const caixa = useDroppable({ id: `eq|${e.chave}`, disabled: !podeGerenciar });
  const destacar = alvoPossivel && caixa.isOver;
  // o líder primeiro, depois os demais na ordem em que entraram
  const ordem = e.liderId && e.membros.includes(e.liderId) ? [e.liderId, ...e.membros.filter((m) => m !== e.liderId)] : e.membros;
  const outras = todas.filter((x) => x.chave !== e.chave);
  return (
    <section ref={caixa.setNodeRef} data-equipe={e.chave} data-equipe-nome={e.nome} data-alvo={destacar || undefined}
      className={cn("bg-white border-2 rounded-card overflow-hidden transition-colors",
        destacar ? "border-primary-500 bg-primary-50/50" : alvoPossivel ? "border-dashed border-primary-300" : "border-surface-border")}>
      <header className="flex max-sm:flex-wrap items-center gap-2 px-3 py-2.5 border-b border-surface-border" style={{ borderTop: `4px solid ${e.cor}` }}>
        <button type="button" onClick={onCor} disabled={!podeGerenciar} title="Trocar cor" aria-label={`Trocar a cor da equipe ${e.nome}`} className="w-4 h-4 rounded-full shrink-0 border border-white shadow" style={{ backgroundColor: e.cor }} />
        {podeGerenciar ? (
          // O nome inteiro à vista: o campo quebra a linha e cresce com o texto (o espelho dá a altura)
          <div className="grid flex-1 min-w-0 max-sm:basis-[calc(100%-1.5rem)] -mx-1 font-semibold text-ink">
            <span aria-hidden className="invisible [grid-area:1/1] px-1 whitespace-pre-wrap break-words">{e.nome || " "}</span>
            <textarea value={e.nome} rows={1} onChange={(ev) => onNome(ev.target.value.replace(/\s*\n\s*/g, " "))} data-nome-equipe={e.chave} aria-label={`Nome da equipe ${e.nome}`} maxLength={60}
              onKeyDown={(ev) => { if (ev.key === "Enter") { ev.preventDefault(); ev.currentTarget.blur(); } }}
              className="[grid-area:1/1] min-w-0 w-full h-full resize-none overflow-hidden break-words font-semibold bg-transparent rounded px-1 focus:outline-none focus:bg-surface-alt" />
          </div>
        ) : <h3 className="flex-1 min-w-0 max-sm:basis-[calc(100%-1.5rem)] font-semibold text-ink break-words">{e.nome}</h3>}
        <span className="max-sm:mr-auto max-sm:pl-6 text-xs text-ink-muted tabular-nums shrink-0" data-qtd-membros>{e.membros.length} {e.membros.length === 1 ? "pessoa" : "pessoas"}</span>
        {podeGerenciar && !e.id && (
          <button type="button" onClick={onDescartarNova} title="Descartar equipe nova" aria-label="Descartar equipe nova" className="p-1 rounded text-ink-subtle hover:text-atrasado"><X className="w-4 h-4" /></button>
        )}
        {podeGerenciar && e.id && (
          <Link href={`/equipes/${e.id}/editar`} title="Ficha da equipe (veículos, observações)" aria-label={`Ficha da equipe ${e.nome}`} data-ficha-equipe={e.id}
            className="p-1 rounded text-ink-subtle hover:text-primary-600 focus-visible:ring-2 focus-visible:ring-acento"><Pencil className="w-3.5 h-3.5" /></Link>
        )}
        {e.id && <InativarRegistro url={`/api/equipes/${e.id}`} modulo="equipes" acaoReativar="gerenciar" ativo nome={e.nome} entidade="equipe" feminino aoConcluir={onInativada} />}
        {e.id && <ExcluirRegistro tipo="equipe" id={e.id} nome={e.nome} aoExcluir={onInativada} />}
      </header>

      <ul role="list" className="p-2 space-y-1 min-h-[64px]" data-membros={e.chave}>
        {ordem.length === 0 && (
          <li className="text-xs text-ink-subtle text-center py-4">{podeGerenciar ? "Sem membros. Arraste da lista ou use o +." : "Sem membros."}</li>
        )}
        {ordem.map((id) => {
          const c = porId.get(id);
          return c ? (
            <LinhaMembro key={id} chave={e.chave} c={c} lider={id === e.liderId} podeGerenciar={podeGerenciar} outras={outras}
              onLider={() => onLider(id === e.liderId ? null : id)} onMover={(para) => onMover(id, para)} onRemover={() => onRemover(id)} />
          ) : null;
        })}
      </ul>

      {destacar && <p className="px-3 py-2 text-xs font-medium text-primary-700 bg-primary-50 border-t border-primary-200" data-soltar-em>Soltar em {e.nome}</p>}

      {e.veiculos.length > 0 && (
        <p className="px-3 pb-3 text-[11px] text-ink-muted flex items-center gap-1" data-veiculos-caixa title="Os veículos não mudam no montador">
          <Truck className="w-3.5 h-3.5" /> {e.veiculos.join(", ")} <Lock className="w-3 h-3 ml-0.5 text-ink-subtle" />
        </p>
      )}
    </section>
  );
}

function LinhaMembro({ chave, c, lider, podeGerenciar, outras, onLider, onMover, onRemover }: {
  chave: string; c: ColabMontador; lider: boolean; podeGerenciar: boolean; outras: EquipeMontador[];
  onLider: () => void; onMover: (para: string) => void; onRemover: () => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `eq|${chave}|${c.id}`, disabled: !podeGerenciar });
  return (
    <li ref={setNodeRef} role="listitem" data-membro={c.id} data-lider={lider || undefined}
      className={cn("flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-surface-alt", isDragging && "opacity-40")}>
      <span {...listeners} {...attributes} className={cn("flex items-center gap-2 min-w-0 flex-1 touch-none rounded focus-visible:ring-2 focus-visible:ring-acento", podeGerenciar && "cursor-grab active:cursor-grabbing")}>
        {podeGerenciar && <GripVertical className="w-3.5 h-3.5 text-ink-subtle shrink-0" />}
        <AvatarTecnico nome={c.nome} fotoUrl={c.foto} size={28} />
        <span className="min-w-0">
          <span className="block text-sm text-ink break-words">{c.nome}</span>
          <span className="block text-xs text-ink-muted">{c.funcao}{c.ausente ? ` · ${c.ausente}` : ""}</span>
        </span>
      </span>
      {lider && <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-primary-50 text-primary-700 shrink-0" data-selo-lider>Líder</span>}
      {podeGerenciar && (
        <MenuAcoes rotulo={`Ações de ${c.nome}`} dadosGatilho={{ "data-acoes-membro": c.id }}>
          {(fechar) => (
            <>
              <ItemMenu id="lider" icone={UserCheck} onClick={() => { fechar(); onLider(); }}>{lider ? "Deixar de ser líder" : "Definir como líder"}</ItemMenu>
              {outras.length > 0 && <SeparadorMenu />}
              {outras.map((e) => (
                <ItemMenu key={e.chave} id={`mover-${e.chave}`} icone={ArrowRightLeft} onClick={() => { fechar(); onMover(e.chave); }}>Mover para {e.nome}</ItemMenu>
              ))}
              <SeparadorMenu />
              <ItemMenu id="tirar" icone={UserMinus} perigo onClick={() => { fechar(); onRemover(); }}>Excluir da equipe</ItemMenu>
            </>
          )}
        </MenuAcoes>
      )}
    </li>
  );
}
