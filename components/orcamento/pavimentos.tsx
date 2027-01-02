"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Copy, FolderInput, GripVertical, Layers, Plus, X } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { Dica } from "@/components/ui/dica";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { cn, formatarMoeda } from "@/lib/utils";
import {
  MAX_NOME_GRUPO, agruparItens, copiarPavimento, emOrdem, grupoDaLinha, linhasComFaixas, mesmoNome, moverLinha, passoDaLinha, proximoAmbiente, proximoPavimento,
  rotuloDoGrupo, temGrupos, type Alvo, type DoGrupo, type Faixa,
} from "@/lib/orcamentos/grupos";
import { Percent } from "lucide-react";
import { EntradaDesconto } from "@/components/orcamento/entrada-desconto";
import { round2 } from "@/lib/arredondar";
import type { DescontoDoPavimento, ParteDoDesconto } from "@/lib/orcamentos/desconto-pavimento";

/**
 * Pavimento e ambiente na tabela de itens do orçamento (components/orcamento/itens-unicos). O grupo é o texto de cada
 * linha; aqui ficam os títulos com subtotal, a escolha de onde o item novo entra e a troca de grupo de uma linha. Vai por
 * contexto: a tabela não conhece grupo, e a linha que não foi redesenhada mostra o subtotal de agora. Sem pavimento, só o
 * botão "Adicionar pavimento" aparece. A ordem das linhas (arrastar ou setas) vale com e sem pavimento.
 */
type Destino = { pavimento: string | null; ambiente: string | null };
interface LinhaDaTabela extends DoGrupo { id: string; derivada?: unknown; grupo?: string | null; materiais?: { id?: string | null }[] | null; daLista?: unknown; sugeridaDaOs?: unknown; equipamentoIds?: string[] }
const novoId = () => Math.random().toString(36).slice(2);

interface Pavimentos {
  ativo: boolean;
  /** O desconto do pavimento; null = a tela não tem */
  descontoDe: ((pavimento: string) => { valor: number; tipo: DescontoDoPavimento["tipo"]; emReais: number }) | null;
  darDesconto: (pavimento: string, d: Omit<DescontoDoPavimento, "pavimento">) => void;
  /** O pavimento com o campo do desconto aberto, ainda sem valor */
  descontando: string | null;
  abrirDesconto: (pavimento: string) => void;
  /** Os títulos que vêm antes da linha; "" = depois da última */
  antes: Map<string, Faixa[]>;
  destinos: Destino[];
  destino: Destino;
  setDestino: (d: Destino) => void;
  grupoDe: (id: string) => Destino;
  temItens: (pavimento: string) => boolean;
  mover: (id: string, d: Destino) => void;
  renomear: (f: Faixa, nome: string) => void;
  remover: (f: Faixa) => void;
  adicionarPavimento: () => void;
  adicionarAmbiente: (pavimento: string) => void;
  /** Sem `para`: um pavimento novo, com o nome aberto para trocar */
  copiar: (de: string, para?: string) => void;
  /** A linha arrastada cai no alvo; pelas setas, anda uma posição */
  soltar: (id: string, alvo: Alvo) => void;
  passo: (id: string, passo: 1 | -1) => void;
  /** O título recém-criado, que abre com o nome marcado para trocar */
  novo: string | null;
  /** O nome já foi escolhido: ao receber itens, o título muda de lugar e não reabre o teclado */
  nomeado: () => void;
}
const Ctx = createContext<Pavimentos | null>(null);

const chaveDe = (d: Destino) => JSON.stringify([d.pavimento, d.ambiente]);
const deChave = (k: string): Destino => { const [pavimento, ambiente] = JSON.parse(k) as [string | null, string | null]; return { pavimento, ambiente }; };
const mesmo = (a: Destino, b: Destino) => mesmoNome(a.pavimento, b.pavimento) && mesmoNome(a.ambiente, b.ambiente);
const SEM: Destino = { pavimento: null, ambiente: null };

/** O desconto de cada pavimento (o formulário guarda; lib/orcamentos/desconto-pavimento) */
export interface DescontosDosPavimentos {
  lista: DescontoDoPavimento[]; partes: ParteDoDesconto[]; onChange: (l: DescontoDoPavimento[]) => void;
  /** Onde entra o item que o formulário põe por fora da tabela (Medir ambiente e as sugestões): o "Adicionar em" de agora */
  destinoAtual?: { current: Destino | null };
  /** Os pavimentos da tela, na ordem dela, com os que ainda não têm item: o Medir ambiente oferece a escolha */
  pavimentosAtuais?: { current: string[] };
}
const DescontosCtx = createContext<DescontosDosPavimentos | null>(null);
export const DescontosDosPavimentosProvider = DescontosCtx.Provider;

/**
 * As linhas na ordem dos grupos e o que a tabela precisa para mostrá-los. `gravar` recebe a lista inteira; com pavimento,
 * cada linha leva a posição dela na tela (`ordem`).
 */
export function usePavimentos<T extends LinhaDaTabela>(servicos: T[], produtos: T[], valor: (l: T) => number, gravar: (lista: T[]) => void) {
  const descontos = useContext(DescontosCtx);
  // O grupo criado e ainda sem item existe só na tela
  const [criados, setCriados] = useState<Destino[]>([]);
  const [escolhido, setDestino] = useState<Destino | null>(null);
  const [novo, setNovo] = useState<string | null>(null);
  const [descontando, setDescontando] = useState<string | null>(null);
  const todas = useMemo(() => [...servicos, ...produtos], [servicos, produtos]);
  const agrupado = temGrupos(todas);
  const ativo = agrupado || criados.length > 0;
  const linhas = useMemo(() => (agrupado ? linhasComFaixas(emOrdem(servicos, produtos), () => 0).map((x) => x.item) : todas), [agrupado, servicos, produtos, todas]);

  /** Grava na ordem da tela; a linha que já está no lugar passa como veio (só a que mudou é redesenhada) */
  const salvar = (lista: T[]) => {
    if (!temGrupos(lista)) return gravar(lista.some((l) => l.ordem != null) ? lista.map((l) => (l.ordem == null ? l : { ...l, ordem: undefined })) : lista);
    gravar(linhasComFaixas(lista, () => 0).map(({ item }, i) => (item.ordem === i ? item : { ...item, ordem: i })));
  };

  // Desfazer a cópia tira as linhas copiadas da lista de agora, não da de quando copiou
  const agora = useRef({ linhas, salvar });
  agora.current = { linhas, salvar };

  const ctx = useMemo<Pavimentos>(() => {
    const grupos = agrupado ? agruparItens(linhas, valor) : [];
    // Os criados sem item entram no pavimento deles, no fim
    const lista = grupos.map((g) => ({ pavimento: g.pavimento, subtotal: g.subtotal, ambientes: g.ambientes.map((a) => ({ nome: a.ambiente, subtotal: a.subtotal, ids: a.itens.map((i) => i.id) })) }));
    if (!grupos.length && todas.length && ativo) lista.push({ pavimento: null, subtotal: 0, ambientes: [{ nome: null, subtotal: 0, ids: todas.map((i) => i.id) }] });
    for (const c of criados) {
      let p = lista.find((x) => mesmoNome(x.pavimento, c.pavimento));
      if (!p) { p = { pavimento: c.pavimento, subtotal: 0, ambientes: [] }; const fim = lista.findIndex((x) => !x.pavimento); lista.splice(fim < 0 ? lista.length : fim, 0, p); }
      if (c.ambiente && !p.ambientes.some((a) => mesmoNome(a.nome, c.ambiente))) p.ambientes.push({ nome: c.ambiente, subtotal: 0, ids: [] });
    }
    const antes = new Map<string, Faixa[]>();
    let esperando: Faixa[] = [];
    for (const p of ativo ? lista : []) {
      esperando.push({ nivel: "pavimento", pavimento: p.pavimento, ambiente: null, nome: p.pavimento ?? "", subtotal: p.subtotal });
      for (const a of p.ambientes) {
        if (a.nome) esperando.push({ nivel: "ambiente", pavimento: p.pavimento, ambiente: a.nome, nome: a.nome, subtotal: a.subtotal });
        if (a.ids.length) { antes.set(a.ids[0], esperando); esperando = []; }
      }
    }
    if (esperando.length) antes.set("", esperando);
    const destinos: Destino[] = lista.filter((p) => p.pavimento).flatMap((p) => [
      { pavimento: p.pavimento, ambiente: null }, ...p.ambientes.filter((a) => a.nome).map((a) => ({ pavimento: p.pavimento, ambiente: a.nome })),
    ]);
    // O item novo entra no grupo escolhido; sem escolha, no da última linha agrupada
    const ultima = [...linhas].reverse().find((l) => grupoDaLinha(l).pavimento);
    const destino = (escolhido && (destinos.find((d) => mesmo(d, escolhido)) ?? (escolhido.pavimento ? null : SEM))) ?? (ultima ? grupoDaLinha(ultima) : destinos.at(-1) ?? SEM);
    const doGrupo = (f: Destino, l: DoGrupo) => mesmoNome(l.pavimento, f.pavimento) && (!f.ambiente || mesmoNome(l.ambiente, f.ambiente));
    const trocar = (mudar: (l: T) => T) => salvar(linhas.map(mudar));
    const semDescontoDe = (nome: unknown) => (descontos?.lista ?? []).filter((d) => !mesmoNome(d.pavimento, nome));
    return {
      descontoDe: descontos ? (nome) => {
        const d = descontos.lista.find((x) => mesmoNome(x.pavimento, nome));
        return { valor: d?.valor ?? 0, tipo: d?.tipo ?? "VALOR", emReais: descontos.partes.find((x) => mesmoNome(x.pavimento, nome))?.valor ?? 0 };
      } : null,
      descontando, abrirDesconto: setDescontando,
      darDesconto: (pavimento, d) => descontos?.onChange([...semDescontoDe(pavimento), { pavimento, valor: d.valor, tipo: d.tipo }]),
      ativo, antes, destinos, destino, novo, nomeado: () => setNovo(null),
      setDestino: (d) => { setNovo(null); setDestino(d); },
      grupoDe: (id) => { const l = linhas.find((x) => x.id === id); return l ? grupoDaLinha(l) : SEM; },
      temItens: (nome) => linhas.some((l) => !l.derivada && mesmoNome(l.pavimento, nome)),
      mover: (id, d) => trocar((l) => (l.id === id ? { ...l, ...d } : l)),
      renomear: (f, nome) => {
        const de: Destino = { pavimento: f.pavimento, ambiente: f.ambiente };
        const para = (l: Destino): Destino => (f.nivel === "pavimento" ? { pavimento: nome, ambiente: l.ambiente } : { pavimento: l.pavimento, ambiente: nome });
        setNovo(null);
        // O desconto acompanha o nome novo; ao juntar com um pavimento que já tem desconto, vale o dele
        const doDesconto = f.nivel === "pavimento" ? descontos?.lista.find((d) => mesmoNome(d.pavimento, f.pavimento)) : undefined;
        if (doDesconto) {
          const outros = semDescontoDe(f.pavimento);
          descontos!.onChange(outros.some((d) => mesmoNome(d.pavimento, nome)) ? outros : [...outros, { ...doDesconto, pavimento: nome }]);
        }
        setCriados((c) => c.map((x) => (doGrupo(de, x) ? para(x) : x)));
        if (escolhido && doGrupo(de, escolhido)) setDestino(para(escolhido));
        if (agrupado) trocar((l) => (doGrupo(de, l) ? { ...l, ...para(grupoDaLinha(l)) } : l));
      },
      remover: (f) => {
        const de: Destino = { pavimento: f.pavimento, ambiente: f.ambiente };
        setNovo(null); setDestino(null);
        if (f.nivel === "pavimento" && descontos?.lista.length) descontos.onChange(semDescontoDe(f.pavimento));
        setCriados((c) => c.filter((x) => !doGrupo(de, x)));
        if (agrupado) trocar((l) => (doGrupo(de, l) ? { ...l, pavimento: f.ambiente ? l.pavimento : null, ambiente: null } : l));
      },
      adicionarPavimento: () => {
        const nome = proximoPavimento(destinos.map((d) => d.pavimento!));
        const d: Destino = { pavimento: nome, ambiente: null };
        setCriados((c) => [...c, d]); setDestino(d); setNovo(chaveDe(d));
        // O primeiro pavimento recebe o que já foi digitado
        if (!ativo && todas.length) salvar(todas.map((l) => ({ ...l, ...d })));
      },
      adicionarAmbiente: (pavimento) => {
        const nome = proximoAmbiente(destinos.filter((d) => mesmoNome(d.pavimento, pavimento) && d.ambiente).map((d) => d.ambiente!));
        const d: Destino = { pavimento, ambiente: nome };
        setCriados((c) => [...c, d]); setDestino(d); setNovo(chaveDe(d));
      },
      copiar: (de, para) => {
        const nome = para ?? proximoPavimento(destinos.map((d) => d.pavimento!));
        const copias = copiarPavimento(linhas, de, nome, novoId).map((l) => ({ ...l, daLista: undefined, sugeridaDaOs: undefined, equipamentoIds: undefined }));
        if (!copias.length) return;
        const d: Destino = { pavimento: nome, ambiente: null }, ids = new Set(copias.map((l) => l.id));
        setDestino(d); if (!para) setNovo(chaveDe(d));
        salvar([...linhas, ...copias]);
        toast(copias.length === 1 ? `1 item copiado para ${nome}.` : `${copias.length} itens copiados para ${nome}.`, "sucesso",
          { rotulo: "Desfazer", onClick: () => agora.current.salvar(agora.current.linhas.filter((l) => !ids.has(l.id))) });
      },
      soltar: (id, alvo) => { const l = moverLinha(linhas, id, alvo); if (l) salvar(l); },
      passo: (id, n) => { const l = passoDaLinha(linhas, id, n); if (l) salvar(l); },
    };
  }, [agrupado, ativo, linhas, todas, criados, escolhido, novo, valor, descontos, descontando]); // eslint-disable-line react-hooks/exhaustive-deps

  if (descontos?.destinoAtual) descontos.destinoAtual.current = ativo ? ctx.destino : null;
  if (descontos?.pavimentosAtuais) descontos.pavimentosAtuais.current = ativo ? ctx.destinos.filter((d) => !d.ambiente).map((d) => d.pavimento!) : [];

  /** A lista que a tabela devolve: a linha que ela acabou de criar entra no grupo escolhido, se não veio com o dela */
  const aoMudar = (lista: T[]) => {
    const conhecidas = new Set(todas.map((l) => l.id));
    salvar(ativo ? lista.map((l) => (conhecidas.has(l.id) || l.pavimento ? l : { ...l, ...ctx.destino })) : lista);
  };
  return { linhas, aoMudar, ctx };
}

export const PavimentosProvider = Ctx.Provider;

const alvo = "inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded text-xs font-medium max-sm:gap-1 sm:h-7 sm:min-w-7";

/** Os títulos que vêm antes da linha */
export function FaixasAntes({ id }: { id: string }) {
  const p = useContext(Ctx);
  const faixas = p?.ativo ? p.antes.get(id) : null;
  if (!p || !faixas?.length) return null;
  return <>{faixas.map((f) => <TituloComDesconto key={chaveDe(f)} faixa={f} p={p} />)}</>;
}

function TituloDoGrupo({ faixa: f, p }: { faixa: Faixa; p: Pavimentos }) {
  const pavimento = f.nivel === "pavimento";
  const [nome, setNome] = useState(f.nome);
  const campo = useRef<HTMLInputElement>(null);
  const novo = p.novo === chaveDe(f);
  const desconto = pavimento && f.pavimento ? p.descontoDe?.(f.pavimento) ?? null : null, aberto = mesmoNome(p.descontando, f.pavimento);
  useEffect(() => setNome(f.nome), [f.nome]);
  useEffect(() => { if (novo) { campo.current?.focus({ preventScroll: true }); campo.current?.select(); campo.current?.scrollIntoView?.({ block: "nearest" }); } }, [novo]);
  const guardar = () => { const n = nome.replace(/\s+/g, " ").trim(); if (!n) setNome(f.nome); else if (n !== f.nome) p.renomear(f, n); };
  const subtotal = <span className="ml-auto shrink-0 text-right text-sm font-semibold sm:min-w-28 tabular-nums text-ink" data-subtotal-do-grupo>{formatarMoeda(f.subtotal)}</span>;
  if (!f.pavimento) {
    return (
      <div role="row" className="flex min-h-11 items-center gap-2 border-b border-surface-border bg-surface-alt px-3 sm:min-h-9" data-titulo-grupo="sem-pavimento" data-solta-em={chaveDe(SEM)}>
        <span className="text-sm font-semibold text-ink-muted">Sem pavimento</span>{subtotal}
      </div>
    );
  }
  return (
    <div role="row" data-titulo-grupo={f.nivel} data-nome-grupo={f.nome} data-solta-em={chaveDe(f)}
      className={cn("flex flex-wrap items-center gap-x-2 border-b border-surface-border px-3 py-1 data-[cai]:ring-2 data-[cai]:ring-inset data-[cai]:ring-acento sm:flex-nowrap", pavimento ? "bg-surface-alt" : "bg-surface-alt/40 sm:pl-8")}>
      {pavimento && <Layers className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden />}
      <input ref={campo} value={nome} maxLength={MAX_NOME_GRUPO} aria-label={pavimento ? "Nome do pavimento" : "Nome do ambiente"} data-nome-do-grupo
        onChange={(e) => setNome(e.target.value)} onBlur={() => { p.nomeado(); guardar(); }}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } if (e.key === "Escape") setNome(f.nome); }}
        className={cn("h-11 min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 text-sm text-ink hover:border-surface-border focus:border-acento focus:bg-white focus:outline-none focus:ring-2 focus:ring-acento/15 sm:h-7",
          pavimento ? "font-semibold" : "font-medium")} />
      {/* No celular os botões do pavimento ficam embaixo do nome; o ambiente só tem o de remover, na mesma linha */}
      <span className={cn("flex items-center justify-end", pavimento && "max-sm:order-last max-sm:-mx-2 max-sm:w-[calc(100%+1rem)] max-sm:justify-between")}>
        {desconto && !desconto.valor && !aberto && (
          <button type="button" onClick={() => p.abrirDesconto(f.pavimento!)} className={cn(alvo, "px-2 max-sm:px-1.5 text-primary-600 hover:bg-primary-50")} data-dar-desconto>
            <Percent className="h-3.5 w-3.5" aria-hidden /> Desconto
          </button>
        )}
        {pavimento && (
          <button type="button" onClick={() => p.adicionarAmbiente(f.pavimento!)} aria-label="Adicionar ambiente" className={cn(alvo, "px-2 max-sm:px-1.5 text-primary-600 hover:bg-primary-50")} data-adicionar-ambiente>
            <Plus className="h-3.5 w-3.5" aria-hidden /> <span className="max-sm:hidden">Adicionar ambiente</span><span className="sm:hidden">Ambiente</span>
          </button>
        )}
        {pavimento && p.temItens(f.pavimento) && <CopiarPavimento p={p} de={f.pavimento} />}
        <button type="button" onClick={() => p.remover(f)} className={cn(alvo, "text-ink-muted hover:bg-atrasado-claro hover:text-atrasado")} data-remover-grupo
          title={pavimento ? "Remover o pavimento. Os itens ficam, sem pavimento." : "Remover o ambiente. Os itens ficam no pavimento."} aria-label={`Remover ${f.nome}`}>
          <X className="h-4 w-4" aria-hidden />
        </button>
      </span>
      {subtotal}
    </div>
  );
}

/** Repete os itens do pavimento em um novo (o caso comum: andares iguais) ou em um que já existe */
function CopiarPavimento({ p, de }: { p: Pavimentos; de: string }) {
  const outros = p.destinos.filter((d) => !d.ambiente && !mesmoNome(d.pavimento, de));
  return (
    <MenuAcoes rotulo={`Copiar ${de}`} semIcones dadosGatilho={{ "data-copiar-pavimento": de }} classeGatilho={cn(alvo, "px-2 max-sm:px-1.5 text-primary-600 hover:bg-primary-50")}
      gatilho={<><Copy className="h-3.5 w-3.5" aria-hidden /> Copiar</>}>
      {(fechar) => (
        <>
          <ItemMenu id="copiar-novo" icone={Plus} onClick={() => { fechar(); p.copiar(de); }}>Para um pavimento novo</ItemMenu>
          {outros.map((d) => (
            <ItemMenu key={d.pavimento} id="copiar-para" icone={Layers} onClick={() => { fechar(); p.copiar(de, d.pavimento!); }}>Para {d.pavimento}</ItemMenu>
          ))}
        </>
      )}
    </MenuAcoes>
  );
}

/** Distância da borda da tela em que a página rola sozinha durante o arraste */
const BORDA = 80;

/**
 * A alça que muda a linha de lugar: arrastar (mouse ou dedo) ou as setas do teclado. O alvo sai do que está debaixo do
 * ponteiro, sem um ouvinte por linha (a lista pode ter mais de cem); a marca fica no atributo `data-cai`, com o estilo aqui.
 */
export function AlcaDaLinha({ id, nome }: { id: string; nome: string }) {
  const p = useContext(Ctx);
  const alca = useRef<HTMLButtonElement>(null);
  const [arrastando, setArrastando] = useState(false);
  const parar = useRef<(() => void) | null>(null);
  const atual = useRef(p);
  atual.current = p;
  useEffect(() => () => parar.current?.(), []);
  if (!p) return null;

  const comecar = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    // O pavimento ainda sem item tem o título embaixo da tabela: também recebe a linha
    const tabela = e.currentTarget.closest<HTMLElement>("[data-itens-tabela]")?.parentElement ?? document.body;
    const inicio = { x: e.clientX, y: e.clientY }, ponto = { ...inicio };
    // A parte da lista à vista: no celular o rodapé da janela cobre o fim da tela
    const quemRola = rolador(alca.current);
    const vista = () => { const r = quemRola === document.scrollingElement ? null : quemRola.getBoundingClientRect(); return { cima: Math.max(0, r?.top ?? 0), baixo: Math.min(innerHeight, r?.bottom ?? innerHeight) }; };
    let moveu = false, quadro = 0;
    let alvo: { marca: HTMLElement; onde: Alvo } | null = null;
    const marcar = (novo: typeof alvo, lado = "") => { alvo?.marca.removeAttribute("data-cai"); alvo = novo; novo?.marca.setAttribute("data-cai", lado); };
    const achar = () => {
      const { cima, baixo } = vista();
      const el = document.elementFromPoint(ponto.x, Math.min(Math.max(ponto.y, cima + 1), baixo - 1))?.closest<HTMLElement>("[data-linha],[data-solta-em]");
      if (!el || !tabela.contains(el) || el.dataset.linha === id) return marcar(null);
      if (el.dataset.soltaEm) return marcar({ marca: el, onde: { grupo: deChave(el.dataset.soltaEm) } }, "dentro");
      const r = el.getBoundingClientRect(), depois = ponto.y > r.top + r.height / 2;
      marcar({ marca: el, onde: { id: el.dataset.linha!, depois } }, depois ? "depois" : "antes");
    };
    const rolar = () => {
      const { cima, baixo } = vista(), falta = Math.min(0, ponto.y - cima - BORDA) + Math.max(0, ponto.y - baixo + BORDA);
      if (falta) { quemRola.scrollBy(0, falta / 4); achar(); }
      quadro = requestAnimationFrame(rolar);
    };
    const mover = (m: PointerEvent) => {
      ponto.x = m.clientX; ponto.y = m.clientY;
      if (!moveu && Math.hypot(ponto.x - inicio.x, ponto.y - inicio.y) < 5) return;
      if (!moveu) { moveu = true; setArrastando(true); quadro = requestAnimationFrame(rolar); }
      achar();
    };
    const fim = (soltou: boolean) => {
      const onde = soltou && moveu ? alvo?.onde : null;
      marcar(null); cancelAnimationFrame(quadro); setArrastando(false); parar.current = null;
      removeEventListener("pointermove", mover); removeEventListener("pointerup", solto); removeEventListener("pointercancel", cancelado); removeEventListener("keydown", esc, true);
      if (onde) atual.current?.soltar(id, onde);
    };
    const solto = () => fim(true), cancelado = () => fim(false);
    const esc = (k: KeyboardEvent) => { if (k.key === "Escape") { k.preventDefault(); k.stopPropagation(); fim(false); } };
    parar.current = cancelado;
    addEventListener("pointermove", mover); addEventListener("pointerup", solto); addEventListener("pointercancel", cancelado); addEventListener("keydown", esc, true);
  };

  return (
    <button ref={alca} type="button" onPointerDown={comecar} data-alca aria-label={`Mover ${nome || "item"}`} title="Arrastar para mudar a ordem, ou usar as setas do teclado"
      onKeyDown={(e) => {
        if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
        e.preventDefault();
        p.passo(id, e.key === "ArrowUp" ? -1 : 1);
        // A linha muda de lugar no DOM e perde o foco: volta para a alça dela
        requestAnimationFrame(() => alca.current?.focus());
      }}
      className={cn("inline-flex h-11 w-11 shrink-0 cursor-grab touch-none items-center justify-center rounded text-ink-subtle hover:text-ink focus-visible:-outline-offset-2 active:cursor-grabbing",
        "sm:absolute sm:left-0 sm:top-1/2 sm:h-7 sm:w-3 sm:-translate-y-1/2 sm:opacity-0 sm:focus-visible:opacity-100 sm:group-hover/linha:opacity-100", arrastando && "text-primary-600 sm:opacity-100")}>
      <GripVertical className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden />
    </button>
  );
}

/** Quem rola em volta da tabela: a página ou a janela em que o formulário está */
function rolador(el: HTMLElement | null): Element {
  for (let e = el?.parentElement; e; e = e.parentElement) if (e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)) return e;
  return document.scrollingElement ?? document.documentElement;
}

/** Troca o grupo de uma linha (só com pavimento) */
export function GrupoDaLinha({ id }: { id: string }) {
  const p = useContext(Ctx);
  if (!p?.ativo) return null;
  const atual = p.grupoDe(id);
  return (
    <label className="inline-flex max-w-full items-center gap-1 rounded px-1 text-[11px] text-ink-subtle transition-opacity sm:opacity-0 sm:group-focus-within/linha:opacity-100 sm:group-hover/linha:opacity-100" data-grupo-da-linha>
      <FolderInput className="h-3 w-3 shrink-0" aria-hidden />
      <EscolhaDoGrupo p={p} valor={atual} onMudar={(d) => p.mover(id, d)} rotulo="Pavimento e ambiente do item" className="h-11 border-transparent bg-transparent text-[11px] sm:h-6" />
    </label>
  );
}

/** Embaixo do título do pavimento: o desconto dele e quanto fica. Só com desconto, ou depois de tocar em "Desconto" */
function DescontoDoTitulo({ faixa: f, p }: { faixa: Faixa; p: Pavimentos }) {
  const desconto = f.nivel === "pavimento" && f.pavimento ? p.descontoDe?.(f.pavimento) : null;
  if (!desconto || !(desconto.valor > 0 || mesmoNome(p.descontando, f.pavimento))) return null;
  return (
    <div role="row" className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 border-b border-surface-border bg-surface-alt px-3 py-1.5 text-sm" data-desconto-do-pavimento>
      <span className="text-ink-muted">Desconto do pavimento</span>
      <span className="w-44 sm:w-48"><EntradaDesconto valor={desconto} onChange={(d) => p.darDesconto(f.pavimento!, d)} rotulo={`Desconto de ${f.nome}`} /></span>
      <span className="whitespace-nowrap tabular-nums text-atrasado-texto" data-valor-do-desconto>− {formatarMoeda(desconto.emReais)}</span>
      <span className="whitespace-nowrap text-right font-semibold tabular-nums text-ink sm:min-w-28" data-total-do-pavimento>{formatarMoeda(round2(f.subtotal - desconto.emReais))}</span>
    </div>
  );
}
const TituloComDesconto = (props: { faixa: Faixa; p: Pavimentos }) => <><TituloDoGrupo {...props} /><DescontoDoTitulo {...props} /></>;

function EscolhaDoGrupo({ p, valor, onMudar, rotulo, className }: { p: Pavimentos; valor: Destino; onMudar: (d: Destino) => void; rotulo: string; className?: string }) {
  const atual = p.destinos.find((d) => mesmo(d, valor)) ?? SEM;
  return (
    <select value={chaveDe(atual)} onChange={(e) => onMudar(deChave(e.target.value))} aria-label={rotulo}
      className={cn("min-w-0 max-w-full rounded border px-1 text-ink focus:border-acento focus:outline-none", className)}>
      {p.destinos.map((d) => <option key={chaveDe(d)} value={chaveDe(d)}>{rotuloDoGrupo(d)}</option>)}
      <option value={chaveDe(SEM)}>Sem pavimento</option>
    </select>
  );
}

/** Em cima da busca, só com pavimento: os títulos ainda sem item e onde o próximo entra */
export function DestinoDoItem() {
  const p = useContext(Ctx);
  if (!p?.ativo) return null;
  const titulos = p.antes.get("") ?? [];
  return (
    <>
      {titulos.length > 0 && <div className="overflow-hidden rounded-lg border border-surface-border">{titulos.map((f) => <TituloComDesconto key={chaveDe(f)} faixa={f} p={p} />)}</div>}
      <label className="flex flex-wrap items-center gap-x-2 text-sm text-ink-muted" data-destino-do-item>
        Adicionar em
        <EscolhaDoGrupo p={p} valor={p.destino} onMudar={p.setDestino} rotulo="Pavimento e ambiente do próximo item" className="h-11 border-surface-border bg-white px-2 text-sm sm:h-9" />
      </label>
    </>
  );
}

/** Ao lado de "Linha em branco" */
export function AdicionarPavimento() {
  const p = useContext(Ctx);
  if (!p) return null;
  return (
    <span className="inline-flex items-center">
      <button type="button" onClick={p.adicionarPavimento} data-adicionar-pavimento
        className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-primary-600 transition-colors hover:bg-primary-50 hover:text-primary-700 max-sm:min-h-11">
        <Layers className="h-4 w-4" aria-hidden /> Adicionar pavimento
      </button>
      {!p.ativo && <Dica rotulo="Pavimento" texto="Opcional. Separa os itens por pavimento e ambiente, com subtotal, na proposta, no PDF e na OS. O primeiro recebe os itens já digitados." />}
    </span>
  );
}
