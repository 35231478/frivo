"use client";

import { acaoDoRodape, acharRodape } from "@/lib/ui/janela";
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { Button } from "@/components/ui/button";
import { teclaDeSalvarENovo, useFocoQueSumiu } from "@/components/ui/padrao-janela";
import { confirmarFecharSemSalvar } from "@/components/ui/proteger-saida";
import { prenderFoco } from "@/components/ui/camadas";
import { CAMADA } from "@/lib/ui/camadas";
import { LARGURA_MAXIMA } from "@/lib/layout/largura-conteudo";
import { cn } from "@/lib/utils";
import { devolverAoChegar, enderecoAtual, origemDaTela, type Origem } from "@/components/ui/memoria-da-origem";

/**
 * FORMULÁRIO EM TELA CHEIA (22/12, como no Conta Azul): criar, editar e ver o detalhe de um lançamento abre na tela
 * toda. Em cima, uma barra branca fina (64px) só com o título, na mesma borda do conteúdo, o (i) ao lado dele e o X à
 * direita; o corpo com a largura de lib/layout/largura-conteudo.ts (1606px); embaixo, o rodapé fixo com Voltar à
 * esquerda e Salvar à direita, também nas bordas do conteúdo. Sem menu lateral, caminho, busca nem faixa de aviso: a
 * tela cobre tudo isso.
 *
 * O X, o Voltar (`useTelaCheia().voltar`) e o Esc voltam para a tela de onde a pessoa veio (a lista com os filtros, a
 * página e a rolagem, guardados no clique por `MemoriaDaOrigem`,
 * components/ui/memoria-da-origem.tsx) e perguntam antes de descartar o que foi digitado
 * (o aviso de sair sem salvar, components/ui/proteger-saida). Aberta por um link ou recarregada, volta para `lista`.
 * O foco entra no primeiro campo e o leitor de tela anuncia o título (o diálogo é rotulado por ele).
 */

/** A largura do conteúdo (a mesma das páginas) mais o respiro dos lados: título, campos e botões na mesma borda */
export const FAIXA_TELA_CHEIA = "mx-auto w-full px-4 sm:px-6";
const LARGURA_FAIXA = LARGURA_MAXIMA.financeiro + 48;

/** Para onde o X leva: a tela de onde a pessoa veio ou, sem ela (link, recarregar), a lista sem filtros */
export function destinoDaTelaCheia(lista: string, veioDe: string | null, atual: string): string {
  if (!veioDe) return lista;
  const caminho = (u: string) => u.split(/[?#]/)[0];
  // Veio da própria tela (salvar e nova): a lista
  return caminho(veioDe) === caminho(atual) ? lista : veioDe;
}

/**
 * O Esc pode fechar a tela cheia? Não quando outra janela, menu ou lista aberta está na tela (o Esc é dela). A própria
 * tela cheia é um diálogo e não conta (o `escPodeSair` das páginas veria ela), nem a seção aberta de um formulário
 * (`data-secao-recolhe`) ou o grupo aberto do menu lateral, que fica atrás dela: não são janela.
 */
export function escFechaTelaCheia(raiz: HTMLElement | null, doc: Pick<Document, "querySelectorAll"> = document): boolean {
  const outras = [...doc.querySelectorAll<HTMLElement>('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [aria-expanded="true"]:not([data-secao-recolhe])')]
    .filter((el) => el !== raiz && el.getClientRects().length > 0);
  return outras.length === 0;
}

/**
 * O Ctrl+Enter salva quando nada está por cima ou quando o que está aberto é só a lista do campo em foco, que se abriu
 * sozinha ao chegar nele (o cliente, a pesquisa de itens). Com algo digitado nela, a escolha vem antes de salvar.
 */
export function teclaSalvaTelaCheia(raiz: HTMLElement | null, campo: Element | null): boolean {
  // A dica do ⓘ (o mouse parado nele ou o F1) só explica: não é uma janela por cima. O Esc continua sendo dela
  const semA = (fora: (el: Element) => boolean) => escFechaTelaCheia(raiz, { querySelectorAll: (s: string) => [...document.querySelectorAll(s)].filter((el) => !el.matches("[data-dica]") && !fora(el)) as unknown as NodeListOf<Element> });
  if (semA(() => false)) return true;
  if (!(campo instanceof HTMLInputElement) || !raiz?.contains(campo) || campo.getAttribute("role") !== "combobox" || campo.getAttribute("aria-expanded") !== "true" || campo.value.trim()) return false;
  return semA((el) => el === campo || el.getAttribute("role") === "listbox");
}

const CONTROLE = "input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]):not([hidden]):not([readonly]), select, textarea, button[aria-haspopup=listbox], [role=combobox]";
const HABILITADO = ":not([disabled])";

/**
 * O 1º campo da tela, na ordem em que aparece: caixa de texto, lista ou seletor (o Fornecedor é um botão que abre a
 * lista; o Produto do pedido, também). Chaves, botões e menus não contam, nem os filtros de uma lista dentro da tela
 * (`data-filtros-da-lista`): a seta para rolar trocaria o filtro. `comDesabilitado`: o 1º mesmo que ainda esteja
 * desabilitado (o seletor carregando). `data-foco-primeiro`: o que a pessoa precisa preencher, quando antes dele só há
 * campos com padrão (o Cliente do orçamento).
 */
export function primeiroCampo(corpo: HTMLElement, { comDesabilitado = false }: { comDesabilitado?: boolean } = {}): HTMLElement | null {
  const sel = CONTROLE.split(", ").map((c) => (comDesabilitado ? c : c + HABILITADO)).join(", ");
  const campos = [...corpo.querySelectorAll<HTMLElement>(sel)].filter((el) => !el.closest("[data-filtros-da-lista]"));
  return campos.find((el) => el.closest("[data-foco-primeiro]")) ?? campos[0] ?? null;
}

/* ───────── O contexto: o voltar e o rodapé ───────── */

interface Ctx {
  /** O X, o Voltar e o Esc. `salvo`: depois de gravar, sem perguntar e com a lista atualizada. `recarregar`: quando o
   *  destino é este endereço (a ficha que a camada da lista intercepta), carrega a página: pelo router a ida é cancelada
   *  pelo refresh e o formulário salvo ficava na tela (como em abrirFichaCriada) */
  voltar: (opcoes?: { salvo?: boolean; recarregar?: string }) => void;
  rodape: HTMLElement | null;
  registrarRodape: () => () => void;
  /** À direita na barra do título, antes do X (Ler documento da Nova despesa) */
  acoes: HTMLElement | null;
}
const TelaCheiaCtx = createContext<Ctx | null>(null);
/** null fora da tela cheia: o formulário continua com o seu rodapé e o seu voltar de sempre */
export const useTelaCheia = () => useContext(TelaCheiaCtx);

/**
 * O rodapé fixo da tela cheia: o formulário põe aqui o Voltar e o Salvar (um portal; os botões continuam no
 * formulário, com o estado dele). Fora da tela cheia, `fora` (o rodapé de antes).
 */
export function RodapeTelaCheia({ children, fora }: { children: ReactNode; fora?: ReactNode }) {
  const ctx = useTelaCheia();
  useEffect(() => ctx?.registrarRodape(), [ctx]);
  if (!ctx) return <>{fora ?? children}</>;
  return ctx.rodape ? createPortal(children, ctx.rodape) : null;
}

/**
 * O Cancelar de um formulário que abre dentro e fora da tela cheia (as telas do operacional também abrem como painel
 * sobre a lista): dentro, volta para onde a pessoa estava, com o aviso de sair sem salvar; fora, `aoSairFora`.
 */
export function SairDaTela({ aoSairFora = () => {}, rotulo = "Cancelar", className }: {
  /** Só para a tela que também abre fora da tela cheia */
  aoSairFora?: () => void; rotulo?: string; className?: string;
}) {
  const ctx = useTelaCheia();
  return (
    <Button type="button" variant="secondary" className={className} onClick={() => (ctx ? ctx.voltar() : aoSairFora())} data-sair-da-tela>
      {rotulo}
    </Button>
  );
}

/** Um botão na barra do título (à direita, antes do X), posto de dentro do formulário; fora da tela cheia, nada */
export function AcoesTelaCheia({ children }: { children: ReactNode }) {
  const ctx = useTelaCheia();
  return ctx?.acoes ? createPortal(children, ctx.acoes) : null;
}

export function TelaCheia({ titulo, dica, nomeDaDica, lista, aoLadoDoTitulo, acoes, children, dados }: {
  titulo: string;
  /** O (i) ao lado do título, como nas páginas */
  dica?: ReactNode;
  /** O nome à vista ao lado do (i): "Ajuda rápida" */
  nomeDaDica?: string;
  /** A lista de quem a tela é (para onde o X leva quando a tela foi aberta por link ou recarregada) */
  lista: string;
  /** Ao lado do título: o número, a origem ("Venda: N"), um botão como Ler documento */
  aoLadoDoTitulo?: ReactNode;
  /** À direita, antes do X */
  acoes?: ReactNode;
  children: ReactNode;
  dados?: Record<`data-${string}`, string>;
}) {
  const router = useRouter();
  const idTitulo = useId();
  const raizRef = useRef<HTMLDivElement>(null);
  const corpoRef = useRef<HTMLDivElement>(null);
  const [rodape, setRodape] = useState<HTMLElement | null>(null);
  const [slotAcoes, setSlotAcoes] = useState<HTMLElement | null>(null);
  const [comRodape, setComRodape] = useState(0);
  // A origem do clique que abriu esta tela (fica fixa: os cliques dentro da tela cheia não contam)
  const veioDe = useRef<Origem | null>(null);
  const saindo = useRef(false);

  useEffect(() => {
    veioDe.current = origemDaTela(enderecoAtual());
  }, []);

  const voltar = useCallback((opcoes?: { salvo?: boolean; recarregar?: string }) => {
    if (saindo.current) return;
    const ir = () => {
      saindo.current = true;
      const v = veioDe.current;
      const destino = destinoDaTelaCheia(lista, v?.url ?? null, enderecoAtual());
      if (v && destino === v.url) devolverAoChegar(v);
      // Veio da lista nesta aba e nada foi gravado: o voltar do navegador (a lista como estava, sem recarregar).
      // Com a entrada-guarda do aviso de sair sem salvar (mesmo endereço), são dois passos
      if (v && destino === v.url && !opcoes?.salvo) {
        const passos = (window.history.state as { avisoSairSemSalvar?: boolean } | null)?.avisoSairSemSalvar ? 2 : 1;
        window.history.go(-passos);
        return;
      }
      if (opcoes?.recarregar && destino.split(/[?#]/)[0] === opcoes.recarregar) { window.location.assign(destino); return; }
      router.push(destino, { scroll: false });
      if (opcoes?.salvo) router.refresh();
    };
    if (opcoes?.salvo) return ir();
    // A tela cobre tudo: qualquer formulário com alteração na tela é dela (o aviso pode estar por fora, na página)
    const pergunta = confirmarFecharSemSalvar(null);
    if (!pergunta) return ir();
    void pergunta.then((ok) => { if (ok) ir(); });
  }, [lista, router]);

  // O foco entra no primeiro campo (sem campo, na própria tela); o leitor de tela anuncia o título do diálogo. O 1º
  // campo pode chegar desabilitado (o seletor carregando a lista): espera um pouco por ele, se a pessoa não foi antes
  useEffect(() => {
    const corpo = corpoRef.current;
    if (!corpo || corpo.contains(document.activeElement)) return;
    raizRef.current?.focus({ preventScroll: true });
    let tentativas = 0;
    let relogio: ReturnType<typeof setTimeout> | undefined;
    const tentar = () => {
      if (document.activeElement !== raizRef.current) return; // a pessoa já está em outro lugar
      const alvo = primeiroCampo(corpo, { comDesabilitado: true });
      if (!alvo) return;
      if (alvo.matches(":disabled") && ++tentativas < 30) { relogio = setTimeout(tentar, 100); return; }
      const campo = alvo.matches(":disabled") ? primeiroCampo(corpo) : alvo;
      if (!campo) return;
      // A marca diz aos campos que abrem a lista no foco (cliente, código) que este foco não é da pessoa
      campo.setAttribute("data-foco-inicial", "");
      campo.focus({ preventScroll: true });
      campo.removeAttribute("data-foco-inicial");
    };
    tentar();
    return () => clearTimeout(relogio);
  }, []);

  // Esc volta (quando nenhuma janela, menu ou lista aberta quer o Esc). Na captura: antes que o menu ou a lista
  // fechem e saiam da tela (a conferência os veria fechados). Tab não sai da tela (sem outra camada por cima)
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Tab") { if (escFechaTelaCheia(raizRef.current)) prenderFoco(e, raizRef.current); return; }
      if (e.key === "Enter" && teclaSalvaTelaCheia(raizRef.current, document.activeElement) && teclaDeSalvarENovo(e, raizRef.current)) return;
      // Ctrl+Enter (⌘+Enter): salva de qualquer campo, inclusive de uma caixa de texto (a ação do rodapé)
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.defaultPrevented && teclaSalvaTelaCheia(raizRef.current, document.activeElement)) {
        const lugar = raizRef.current?.querySelector<HTMLElement>("[data-rodape-tela-cheia] > div");
        const acao = lugar ? acaoDoRodape(acharRodape(lugar, { oProprio: true }) ?? lugar) : null;
        if (acao) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) acao.click(); }
        return;
      }
      if (e.key !== "Escape" || e.defaultPrevented || !escFechaTelaCheia(raizRef.current)) return;
      e.preventDefault(); e.stopPropagation(); // sem parar aqui, a pergunta que se abre recebe o mesmo Esc e já se fecha
      voltar();
    };
    window.addEventListener("keydown", tecla, true);
    return () => window.removeEventListener("keydown", tecla, true);
  }, [voltar]);

  useFocoQueSumiu(raizRef);

  // A página de baixo não rola enquanto a tela cheia está aberta
  useEffect(() => {
    const r = document.getElementById("conteudo-scroll");
    const antes = r?.style.overflowY ?? "";
    if (r) r.style.overflowY = "hidden";
    return () => { if (r) r.style.overflowY = antes; };
  }, []);

  const registrarRodape = useCallback(() => {
    setComRodape((n) => n + 1);
    return () => setComRodape((n) => n - 1);
  }, []);
  const valor = useMemo(() => ({ voltar, rodape, registrarRodape, acoes: slotAcoes }), [voltar, rodape, registrarRodape, slotAcoes]);
  const faixa = { maxWidth: LARGURA_FAIXA };

  return (
    <TelaCheiaCtx.Provider value={valor}>
      <div ref={raizRef} role="dialog" aria-modal="true" aria-labelledby={idTitulo} tabIndex={-1}
        className={cn("fixed inset-0 flex flex-col bg-surface-page outline-none print:static print:block", CAMADA.painelPagina)}
        data-tela-cheia {...dados}>
        {/* No iPhone com o app instalado, a barra e o rodapé somam a área segura (relógio em cima, barra de início
            embaixo); fora dele ela vale 0 e nada muda */}
        <header className="shrink-0 h-[calc(4rem+var(--area-segura-topo))] pt-[var(--area-segura-topo)] bg-white border-b border-surface-border print:hidden" data-tela-cheia-barra>
          <div className={cn(FAIXA_TELA_CHEIA, "h-full flex items-center gap-3")} style={faixa}>
            <div className="min-w-0 flex-1 flex items-center gap-x-3 gap-y-1">
              {/* o texto corta com reticências (o inteiro no title) e a (i) fica sempre à vista: no celular, com as ações
                  ao lado, o título longo empurrava a (i) para fora */}
              <h1 id={idTitulo} className="min-w-0 flex items-center font-display text-lg sm:text-[22px] font-semibold text-ink"
                title={titulo} data-titulo-tela-cheia>
                <span className="truncate">{titulo}</span>
                {dica && <Dica texto={dica} rotulo={titulo} nome={nomeDaDica} className="ml-1.5 shrink-0" lado="direita" />}
              </h1>
              {aoLadoDoTitulo && <div className="hidden sm:flex items-center gap-2 min-w-0 text-xs text-ink-muted" data-ao-lado-do-titulo>{aoLadoDoTitulo}</div>}
            </div>
            <div ref={setSlotAcoes} className="flex items-center gap-2 shrink-0 empty:hidden" data-acoes-tela-cheia>{acoes}</div>
            <button type="button" onClick={() => voltar()} aria-label="Fechar" title="Fechar (Esc)" data-fechar-tela-cheia
              className="p-2 -mr-2 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-page">
              <X className="w-5 h-5" />
            </button>
          </div>
        </header>
        <div ref={corpoRef} className="relative flex-1 overflow-y-auto overscroll-contain print:overflow-visible" data-tela-cheia-corpo>
          <div className={cn(FAIXA_TELA_CHEIA, "pt-4", comRodape ? "pb-4" : "pb-[calc(1rem+var(--area-segura-baixo))]")} style={faixa}>{children}</div>
        </div>
        <footer className={cn("shrink-0 pb-[var(--area-segura-baixo)] bg-white border-t border-surface-border print:hidden", !comRodape && "hidden")} data-rodape-tela-cheia>
          <div ref={setRodape} className={cn(FAIXA_TELA_CHEIA, "py-3")} style={faixa} />
        </footer>
      </div>
    </TelaCheiaCtx.Provider>
  );
}
