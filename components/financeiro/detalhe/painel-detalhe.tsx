"use client";

import { createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { abrirCamada, fecharCamada, noTopo, prenderFoco } from "@/components/ui/camadas";
import { CAMADA } from "@/lib/ui/camadas";
import { cn, formatarMoeda } from "@/lib/utils";
import { Dica } from "@/components/ui/dica";
import { valorSemMoeda } from "@/lib/planilha";
import type { LinhasDoQuadro, RotulosLancamento } from "@/lib/financeiro/detalhe-lancamento";

const RodapePainelCtx = createContext<{ alvo: HTMLElement | null; registrar: () => () => void } | null>(null);

/**
 * O rodapé do painel quando os botões são do formulário de dentro (Editar despesa, Nova por cima da conciliação): vão
 * por portal para o pé do painel, no mesmo lugar dos outros. Fora de um painel, `fora`.
 */
export function RodapeDoPainel({ children, fora }: { children: ReactNode; fora: ReactNode }) {
  const ctx = useContext(RodapePainelCtx);
  const registrar = ctx?.registrar;
  useLayoutEffect(() => registrar?.(), [registrar]);
  if (!ctx) return <>{fora}</>;
  return ctx.alvo ? createPortal(children, ctx.alvo) : null;
}

/**
 * O painel do "Detalhe do lançamento" (docs/financeiro/detalhe-do-lancamento.md, PR A): em TELA CHEIA, como no Conta
 * Azul (22/12): a mesma casca da tela cheia dos formulários (components/ui/tela-cheia.tsx), com a barra branca de 64px
 * (o título na borda do conteúdo, o documento ao lado e o X), o miolo na largura de lib/layout/largura-conteudo.ts e o
 * rodapé preso embaixo nas mesmas bordas (Voltar | Editar ou Outras ações | a ação principal).
 *
 * É uma camada (components/ui/camadas): o Esc fecha só ela (um modal aberto de dentro dela fecha primeiro), o foco fica
 * preso nela e a página por baixo não rola. O histórico (voltar do navegador) é do endereço `?conta=`
 * (use-detalhe-na-url), não da camada: um voltar = um nível. A rolagem da lista por baixo é guardada ao abrir e
 * devolvida ao fechar, e a lista (`fundo`) fica inerte enquanto o painel está aberto.
 */
export function PainelDetalhe({ aberto, onFechar, titulo, documento, rodape, children, fundo, dados }: {
  aberto: boolean; onFechar: () => void;
  titulo: string;
  /** Ao lado do título: o número da conta e o link da origem ("Venda: N" no Conta Azul) */
  documento?: ReactNode;
  rodape?: ReactNode;
  children: ReactNode;
  /** O que fica por baixo e não recebe foco/clique enquanto o painel está aberto (seletor CSS) */
  fundo?: string;
  dados?: Record<`data-${string}`, string>;
}) {
  const painelRef = useRef<HTMLDivElement>(null);
  const idTitulo = useId();
  const fecharRef = useRef(onFechar);
  fecharRef.current = onFechar;
  const [montado, setMontado] = useState(false);
  useEffect(() => setMontado(true), []);
  const [rodapesDeDentro, setRodapesDeDentro] = useState(0);
  const [alvo, setAlvo] = useState<HTMLElement | null>(null);
  const rodapeCtx = useMemo(() => ({
    alvo, registrar: () => { setRodapesDeDentro((n) => n + 1); return () => setRodapesDeDentro((n) => n - 1); },
  }), [alvo]);

  useEffect(() => {
    if (!aberto) return;
    const camada = abrirCamada();
    const antes = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (!noTopo(camada)) return;
      if (e.key === "Escape") { if (e.defaultPrevented) return; e.stopPropagation(); fecharRef.current(); return; }
      prenderFoco(e, painelRef.current);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      fecharCamada(camada);
      if (antes && document.contains(antes)) antes.focus?.({ preventScroll: true });
    };
  }, [aberto]);

  // A lista por baixo: não rola, não recebe foco; ao fechar, volta à mesma posição de rolagem
  useLayoutEffect(() => {
    if (!aberto) return;
    const rolagem = document.getElementById("conteudo-scroll");
    const topo = rolagem?.scrollTop ?? 0;
    const janela = typeof window !== "undefined" ? window.scrollY : 0;
    const antes = rolagem?.style.overflowY ?? "";
    if (rolagem) rolagem.style.overflowY = "hidden";
    const inertes = fundo ? [...document.querySelectorAll<HTMLElement>(fundo)].filter((el) => !el.hasAttribute("inert")) : [];
    inertes.forEach((el) => el.setAttribute("inert", ""));
    const p = painelRef.current;
    if (p && !p.contains(document.activeElement)) p.focus({ preventScroll: true });
    return () => {
      inertes.forEach((el) => el.removeAttribute("inert"));
      if (rolagem) {
        rolagem.style.overflowY = antes;
        rolagem.scrollTop = topo;
        requestAnimationFrame(() => { rolagem.scrollTop = topo; });
      }
      if (window.scrollY !== janela) try { window.scrollTo(0, janela); } catch { /* jsdom */ }
    };
  }, [aberto, fundo]);

  if (!aberto || !montado) return null;
  return createPortal(
    <div className={cn("fixed inset-0 text-left print:hidden", CAMADA.gaveta)} data-painel-detalhe {...dados}>
      <div ref={painelRef} role="dialog" aria-modal="true" aria-labelledby={idTitulo} tabIndex={-1}
        className="absolute inset-0 flex flex-col bg-surface-page overflow-hidden outline-none">
        {/* No celular, o documento (número e origem) passa para baixo do título: a barra cresce só o necessário */}
        {/* No iPhone com o app instalado, o cabeçalho soma a área segura do topo (relógio); fora dele ela vale 0 */}
        <header className={cn("shrink-0 min-h-[calc(4rem+var(--area-segura-topo))] sm:h-[calc(4rem+var(--area-segura-topo))] py-2 pt-[calc(0.5rem+var(--area-segura-topo))] sm:py-0 sm:pt-[var(--area-segura-topo)] flex items-center gap-3 bg-white border-b border-surface-border", BORDAS_TELA_CHEIA)}>
          <div className="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-center gap-x-3 gap-y-0.5 overflow-hidden">
            <h2 id={idTitulo} className="font-display text-lg sm:text-[22px] font-semibold text-ink truncate" data-titulo-detalhe>{titulo}</h2>
            {documento && <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted min-w-0" data-documento-detalhe>{documento}</div>}
          </div>
          <button type="button" onClick={() => fecharRef.current()} aria-label="Fechar" data-fechar-detalhe
            className="p-2 -mr-2 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-page">
            <X className="w-5 h-5" />
          </button>
        </header>
        {/* relative: rótulo e campo invisíveis (sr-only) ficam dentro da área que rola; fora dela, o foco empurrava o painel inteiro */}
        <div className={cn("relative flex-1 overflow-y-auto overscroll-contain py-4 space-y-4", BORDAS_MIOLO)} data-miolo-detalhe>
          <RodapePainelCtx.Provider value={rodapeCtx}>{children}</RodapePainelCtx.Provider>
        </div>
        {(rodape || rodapesDeDentro > 0) && (
          <footer ref={rodape ? undefined : setAlvo} className={cn("flex flex-wrap items-center justify-between gap-2 py-3 bg-white border-t border-surface-border pb-[max(0.75rem,var(--area-segura-baixo))]", BORDAS_TELA_CHEIA)} data-rodape-detalhe>
            {rodape}
          </footer>
        )}
      </div>
    </div>,
    document.body,
  );
}

/**
 * As bordas da tela cheia (as mesmas de components/ui/tela-cheia.tsx): o conteúdo com 1606px no meio
 * (lib/layout/largura-conteudo.ts) e, em tela menor, o respiro de sempre. Literais, para o Tailwind ler.
 */
const BORDAS_TELA_CHEIA = "px-4 sm:px-[max(1.5rem,calc((100%_-_1606px)/2))]";
const BORDAS_MIOLO = "px-3 sm:px-[max(1.5rem,calc((100%_-_1606px)/2))]";

/** Um bloco branco do miolo (como os cartões do Conta Azul), com o título e uma ação opcional ao lado */
export function Bloco({ titulo, acao, children, dados }: { titulo?: string; acao?: ReactNode; children: ReactNode; dados?: Record<`data-${string}`, string> }) {
  return (
    <section className="bg-white border border-surface-border rounded-card px-4 sm:px-5 py-4 space-y-4" {...dados}>
      {titulo && (
        <div className="flex flex-wrap items-center gap-3 border-b border-surface-linha pb-3">
          <h3 className="font-display text-base font-semibold text-ink">{titulo}</h3>
          {acao}
        </div>
      )}
      {children}
    </section>
  );
}

/** Um subtítulo dentro do bloco ("Informações detalhadas do recebimento", no mesmo cartão do Conta Azul) */
export function Subtitulo({ children }: { children: ReactNode }) {
  return <h3 className="font-display text-base font-semibold text-ink border-b border-surface-linha pb-3">{children}</h3>;
}

/**
 * Seção que abre e fecha (Observações, Anexos, Informações de categoria e centro de custo, e as do Frivo). O conteúdo
 * fica no DOM mesmo fechado (escondido): a busca do navegador e o leitor de tela continuam achando.
 */
export function Recolhivel({ titulo, acao, aberto, onAlternar, children, dados }: {
  titulo: string; acao?: ReactNode; aberto: boolean; onAlternar: () => void; children: ReactNode;
  dados?: Record<`data-${string}`, string>;
}) {
  const id = useId();
  return (
    <section className="bg-white border border-surface-border rounded-card" data-recolhivel={titulo} {...dados}>
      <div className="flex items-center gap-3 px-4 sm:px-5 py-3">
        <h3 className="font-display text-base font-semibold text-ink">{titulo}</h3>
        {acao}
        <button type="button" onClick={onAlternar} aria-expanded={aberto} aria-controls={id} aria-label={aberto ? `Fechar ${titulo}` : `Abrir ${titulo}`}
          className="ml-auto p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-page" data-alternar-secao>
          {aberto ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>
      <div id={id} hidden={!aberto} className="px-4 sm:px-5 pb-4">{children}</div>
    </section>
  );
}

/** Um campo de leitura (rótulo em cima, valor embaixo), como no Conta Azul */
export function Campo({ rotulo, dica, children, dados, className }: {
  rotulo: string; dica?: string; children: ReactNode; dados?: Record<`data-${string}`, string>; className?: string;
}) {
  return (
    <div className={cn("min-w-0", className)} {...dados}>
      <dt className="flex items-center gap-1 text-xs font-semibold text-ink">{rotulo}{dica && <Dica texto={dica} rotulo={rotulo} />}</dt>
      <dd className="mt-1 text-sm text-ink-muted min-w-0 break-words">{children}</dd>
    </div>
  );
}

/** O valor grande à direita ("Valor total", "Valor da parcela") */
export function ValorGrande({ rotulo, valor, dica }: { rotulo: string; valor: number; dica?: string }) {
  return (
    <div className="text-right shrink-0" data-valor-grande>
      <p className="flex items-center justify-end gap-1 text-xs font-semibold text-ink">{rotulo}{dica && <Dica texto={dica} rotulo={rotulo} lado="esquerda" />}</p>
      <p className="font-display text-2xl sm:text-3xl font-semibold text-ink tabular-nums" data-detalhe-valor>{formatarMoeda(valor)}</p>
    </div>
  );
}

/** Uma linha da tabela "Informações detalhadas do recebimento/pagamento" */
export interface LinhaMovimento {
  id: string;
  vencimento: string; forma: string; conta: string;
  valor: number; juros: number; desconto: number;
  /** `icone` (PR C): ao lado da situação (o relógio do pagamento agendado) */
  situacao: { rotulo: string; classe: string; detalhe?: string; icone?: ReactNode };
  riscada?: boolean;
  /** O ícone do boleto (abre a cobrança) */
  boleto?: ReactNode;
  /** O "Ações ▾" da linha (null = a linha não tem ação) */
  acoes?: ReactNode;
  dados?: Record<`data-${string}`, string>;
}

const GRADE = "md:grid md:grid-cols-[104px_minmax(0,1.1fr)_minmax(0,1.1fr)_96px_104px_120px_minmax(0,1fr)_112px] md:items-center md:gap-3";

/**
 * A tabela do recebimento/pagamento: uma linha por recebimento (ou a do saldo em aberto). Uma estrutura só: no
 * desktop vira grade com cabeçalho; no celular cada linha é um cartão com o rótulo de cada campo.
 */
export function TabelaMovimentos({ linhas, rotulos }: { linhas: LinhaMovimento[]; rotulos: RotulosLancamento }) {
  const titulos = ["Vencimento", "Forma de pagamento", "Conta", "Valor R$", "Juros/Multa R$", rotulos.colunaDesconto, "Situação", ""];
  const num = "md:text-right tabular-nums";
  return (
    <div role="table" aria-label={rotulos.secaoMovimento} className="text-sm" data-tabela-movimentos>
      <div role="row" className={cn("hidden px-3 py-2.5 bg-surface-alt rounded-lg text-xs font-semibold text-ink-muted", GRADE)}>
        {titulos.map((t, i) => <span key={i} role="columnheader" className={cn(i >= 3 && i <= 5 && "text-right")}>{t}</span>)}
      </div>
      <div className="divide-y divide-surface-linha">
        {linhas.map((l) => {
          const cel = (rotulo: string, conteudo: ReactNode, classe?: string) => (
            <div role="cell" className={cn("flex justify-between gap-3 md:block min-w-0", classe)}>
              <span className="md:hidden text-xs text-ink-muted shrink-0">{rotulo}</span>
              <span className={cn("min-w-0 md:block md:truncate text-ink", l.riscada && "line-through text-ink-subtle")}>{conteudo}</span>
            </div>
          );
          return (
            <div key={l.id} role="row" className={cn("px-3 py-3 space-y-1.5 md:space-y-0", GRADE)} data-linha-movimento={l.id} {...l.dados}>
              {cel("Vencimento", l.vencimento, "tabular-nums")}
              {cel("Forma de pagamento", l.forma)}
              {cel("Conta", l.conta)}
              {cel("Valor R$", valorSemMoeda(l.valor), num)}
              {cel("Juros/Multa R$", valorSemMoeda(l.juros), num)}
              {cel(rotulos.colunaDesconto, valorSemMoeda(l.desconto), num)}
              <div role="cell" className="flex items-center justify-between gap-3 md:block">
                <span className="md:hidden text-xs text-ink-muted">Situação</span>
                <span className="inline-flex flex-col items-end md:items-start">
                  <span className="inline-flex items-center gap-1">
                    <span className={cn("inline-flex text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap", l.situacao.classe)} data-situacao-movimento>{l.situacao.rotulo}</span>
                    {l.situacao.icone}
                  </span>
                  {l.situacao.detalhe && <span className="text-[11px] text-ink-muted mt-0.5" data-detalhe-situacao>{l.situacao.detalhe}</span>}
                </span>
              </div>
              <div role="cell" className="flex items-center justify-end gap-2 pt-1 md:pt-0">
                {l.boleto}
                {l.acoes}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * O quadro que abre e fecha embaixo da tabela: "Valor em aberto (R$)" e "Valor recebido (R$)" lado a lado, por
 * Parcelas, Descontos, Juros, Multas e Tarifas (lib/financeiro/detalhe-lancamento: quadroDeValores).
 */
export function QuadroValores({ quadro, rotulos }: { quadro: { aberto: LinhasDoQuadro; recebido: LinhasDoQuadro }; rotulos: RotulosLancamento }) {
  const [aberto, setAberto] = useState(true);
  // A linha das tarifas só onde há tarifa (receita; o Conta Azul não tem tarifa no pagar)
  const linhas: [string, keyof LinhasDoQuadro][] = [["Parcelas (R$):", "parcelas"], ["Descontos (R$):", "descontos"], ["Juros (R$):", "juros"], ["Multas (R$):", "multas"], ["Tarifas (R$):", "tarifas"]]
    .filter(([, k]) => k !== "tarifas" || rotulos.tarifa) as [string, keyof LinhasDoQuadro][];
  return (
    <div className="border border-surface-border rounded-lg px-3 sm:px-4 py-3" data-quadro-valores>
      <div className="flex items-start justify-end gap-4 sm:gap-6">
        <div className="text-right" data-total-aberto>
          <p className="text-xs text-ink-muted">Valor em aberto (R$)</p>
          <p className={cn("font-semibold tabular-nums", quadro.aberto.total > 0 ? "text-atrasado-texto" : "text-ink")}>{valorSemMoeda(quadro.aberto.total)}</p>
        </div>
        <div className="text-right" data-total-recebido>
          <p className="text-xs text-ink-muted">{rotulos.valorMovido}</p>
          <p className="font-semibold tabular-nums text-acento">{valorSemMoeda(quadro.recebido.total)}</p>
        </div>
        <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} aria-label={aberto ? "Esconder o detalhe dos valores" : "Mostrar o detalhe dos valores"}
          className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-page" data-alternar-quadro>
          {aberto ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>
      <dl hidden={!aberto} className="mt-3 space-y-1.5 text-sm">
        {linhas.map(([rotulo, k]) => (
          <div key={k} className="flex items-center justify-end gap-3 sm:gap-6" data-linha-quadro={k}>
            <dt className="text-ink-muted whitespace-nowrap">{rotulo}</dt>
            <dd className="w-20 sm:w-24 text-right font-semibold tabular-nums text-ink" data-aberto>{valorSemMoeda(quadro.aberto[k])}</dd>
            <dd className="w-20 sm:w-24 text-right font-semibold tabular-nums text-ink" data-recebido>{valorSemMoeda(quadro.recebido[k])}</dd>
            <span className="w-4 sm:w-7" aria-hidden />
          </div>
        ))}
      </dl>
    </div>
  );
}
