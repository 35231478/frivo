"use client";

import { registrarVoltar } from "@/components/ui/camadas";
import { CAMADA } from "@/lib/ui/camadas";
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ChevronDown, Loader2, MoreVertical } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { useMenuTeclado } from "@/components/ui/menu-teclado";
import { cn } from "@/lib/utils";
import { ALVO_TOQUE } from "@/lib/listas/alvo-toque";
import { posicaoFlutuante, rolagemMoveAncora, type PosicaoFlutuante } from "@/lib/ui/flutuante";
import { alvoPortal } from "@/lib/ui/portal";

const ALTURA_MENU = 300;

/**
 * Dentro de uma linha de tabela das listas que seguem o Conta Azul, o menu da linha abre por um botão "Ações ▾" no
 * lugar do ⋮ (docs/financeiro/auditoria-padrao-ca.md, G4). Quem decide é a lista: embrulha a célula de ações em
 * `<AcoesComBotao>`. Um menu com `gatilho` próprio não muda. Os cartões do celular seguem com o ⋮.
 */
const ContextoAcoesComBotao = createContext(false);
export function AcoesComBotao({ children }: { children: React.ReactNode }) {
  return <ContextoAcoesComBotao.Provider value>{children}</ContextoAcoesComBotao.Provider>;
}
/**
 * O menu da linha nas telas que seguem o Conta Azul: os itens sem ícone e todos na mesma cor (diferenças 22). Vale para
 * o menu dentro de `<AcoesComBotao>` e para o que pede `semIcones` (o ⋮ dos cartões do celular, com as mesmas ações).
 */
export const ContextoItemSimples = createContext(false);
export const GATILHO_ACOES_LINHA = cn("inline-flex items-center gap-1 h-7 px-2.5 rounded-md border border-surface-border bg-white text-xs font-semibold",
  "text-primary-700 hover:border-primary-300 hover:bg-primary-50 whitespace-nowrap");

/**
 * Menu de ações ⋮ de uma linha: fixo na tela, em portal (nem a tabela com rolagem nem a coluna fixa o
 * cobrem); perto do rodapé abre para cima; fecha ao rolar, redimensionar, clicar fora ou Esc.
 * Os itens recebem `fechar` para fechar o menu antes de agir.
 *
 * Largura: o menu cresce até caber o item mais longo numa linha (o `ItemMenu` não quebra), sem passar da tela
 * (1rem de folga); `largura` é o mínimo (`min-w-*`). Um `w-*` fixo ainda vale, para o menu cujos itens têm uma
 * segunda linha que deve quebrar (ex.: os da ficha da OS).
 */
export function MenuAcoes({ children, ocupado, largura = "min-w-60", rotulo = "Mais opções", gatilho, classeGatilho, dadosGatilho, desabilitado, motivo, semIcones = false }: {
  children: (fechar: () => void) => React.ReactNode;
  /** Botão com texto no lugar do ⋮ (ex.: "Novo ▾"); sem isso, o ⋮ de sempre */
  gatilho?: React.ReactNode;
  classeGatilho?: string;
  dadosGatilho?: Record<`data-${string}`, string>;
  /** O botão não abre; `motivo` diz por quê na dica do navegador */
  desabilitado?: boolean;
  motivo?: string;
  /** Mostra o giro no lugar do ⋮ (ação em andamento) */
  ocupado?: boolean;
  /** A largura mínima (`min-w-*`, padrão `min-w-60`); um `w-*` fixa a largura */
  largura?: string;
  rotulo?: string;
  /** Itens sem ícone e numa cor só (o menu da linha do Conta Azul) */
  semIcones?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const comBotao = useContext(ContextoAcoesComBotao) && !gatilho;
  const textoGatilho = comBotao ? <>Ações<ChevronDown className="w-3.5 h-3.5" aria-hidden /></> : gatilho;
  const classeDoGatilho = comBotao ? GATILHO_ACOES_LINHA : classeGatilho;
  // lib/ui/flutuante dá a posição; perto da borda esquerda (celular) o menu troca o `right` por `left`
  const [pos, setPos] = useState<(Omit<PosicaoFlutuante, "right"> & { right?: number; left?: number }) | null>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!aberto || !botao.current) return;
    // O mesmo cálculo do menu "Colunas" (lib/ui/flutuante): para baixo se couber, senão para cima; rola por dentro
    setPos(posicaoFlutuante(botao.current.getBoundingClientRect(), { largura: window.innerWidth, altura: window.innerHeight }, ALTURA_MENU));
  }, [aberto]);
  // Botão perto da borda esquerda (celular): o menu, alinhado pela direita, sairia da tela — encosta à esquerda
  useLayoutEffect(() => {
    if (!pos || pos.left != null || !menu.current) return;
    if (menu.current.getBoundingClientRect().left < 8) setPos({ ...pos, right: undefined, left: 8 });
  }, [pos]);
  useEffect(() => {
    if (!aberto) return;
    const fechar = () => setAberto(false);
    const rolar = (e: Event) => { if (rolagemMoveAncora(e, botao.current)) fechar(); };
    window.addEventListener("scroll", rolar, true);
    window.addEventListener("resize", fechar);
    return () => { window.removeEventListener("scroll", rolar, true); window.removeEventListener("resize", fechar); };
  }, [aberto]);
  const fechar = () => setAberto(false);
  useMenuTeclado(menu, botao, aberto && !!pos, fechar);
  // Esc fecha o menu com o foco em qualquer lugar (o clique no ⋮ deixa o foco no botão, fora do menu). Escuta na
  // captura da janela, antes de todos: fecha SÓ o menu (a gaveta, a janela e o painel da OS de trás ficam abertos,
  // e o foco volta ao ⋮). Com uma dica (ⓘ) aberta por cima, o 1º Esc é dela (components/ui/dica)
  useEffect(() => {
    if (!aberto) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("[data-dica-texto]:not([hidden])")) return;
      e.preventDefault();
      e.stopPropagation();
      setAberto(false);
      botao.current?.focus();
    };
    window.addEventListener("keydown", aoTeclar, true);
    return () => window.removeEventListener("keydown", aoTeclar, true);
  }, [aberto]);
  // D15: o voltar do aparelho fecha só o menu
  useEffect(() => (aberto ? registrarVoltar({ fechar: () => setAberto(false) }) : undefined), [aberto]);
  return (
    <>
      <button ref={botao} type="button" onClick={() => setAberto((v) => !v)} aria-haspopup="menu" aria-expanded={aberto} aria-label={rotulo} title={desabilitado && motivo ? motivo : rotulo} disabled={desabilitado}
        className={textoGatilho ? classeDoGatilho : cn("p-1.5 rounded text-ink-muted hover:text-primary-600", ALVO_TOQUE)} data-acao="menu" {...dadosGatilho}>
        {ocupado && !comBotao ? <Loader2 className="w-4 h-4 animate-spin" /> : textoGatilho ?? <MoreVertical className="w-4 h-4" />}
        {ocupado && comBotao && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />}
      </button>
      {aberto && pos && createPortal(
        <>
          <div className={cn("fixed inset-0", CAMADA.flutuante)} onClick={fechar} />
          {/* Link que troca de tela sem recarregar (o Next segura o clique): fecha, senão o menu fica por cima da tela nova */}
          <div ref={menu} role="menu" style={pos} onClick={(e) => { if (e.defaultPrevented && (e.target as HTMLElement).closest("a[href]")) fechar(); }} className={cn("fixed w-max max-w-[calc(100vw-1rem)] overflow-y-auto bg-white border border-surface-border rounded-lg shadow-card-hover py-1 text-left", CAMADA.flutuante, largura)} data-menu-acoes>
            <ContextoItemSimples.Provider value={comBotao || semIcones}>{children(fechar)}</ContextoItemSimples.Provider>
          </div>
        </>,
        alvoPortal(),
      )}
    </>
  );
}

export function SeparadorMenu() {
  return <div role="separator" className="my-1 border-t border-surface-border" />;
}

export function ItemMenu({ icone: Icone, children, onClick, href, novaAba, download, dados, desabilitado, motivo, perigo, id, className }: {
  icone: React.ComponentType<{ className?: string }>; children: React.ReactNode; onClick?: () => void; href?: string; novaAba?: boolean;
  /** O link baixa um arquivo (Exportar para o Excel) */
  download?: boolean;
  /** Atributos data-* extras (os que os testes de cada tela já usam) */
  dados?: Record<`data-${string}`, string | boolean>;
  desabilitado?: boolean; motivo?: string | null; perigo?: boolean; id: string; className?: string;
}) {
  const simples = useContext(ContextoItemSimples);
  const icone = simples ? null : <Icone className="w-3.5 h-3.5 shrink-0" />;
  // Desabilitado vence tudo: vira texto (sem link nem clique) com o motivo na dica.
  // Cada item numa linha, alinhado à esquerda (docs/contas-receber/proposta.md, Parte 5): o menu é que cresce
  const cls = cn("flex items-center gap-2 w-full px-3 py-2 max-md:min-h-11 text-sm whitespace-nowrap text-left", className, desabilitado ? "text-ink-subtle cursor-not-allowed" : perigo && !simples ? "text-atrasado hover:bg-atrasado-claro" : "text-ink hover:bg-surface-alt");
  if (desabilitado) {
    return (
      <span role="menuitem" aria-disabled="true" title={motivo ?? undefined} className={cls} data-item={id} data-desabilitado="" {...dados}>
        {icone}<span className="flex-1">{children}</span>{motivo && <Dica texto={motivo} rotulo={typeof children === "string" ? children : undefined} lado="esquerda" />}
      </span>
    );
  }
  if (href) {
    return novaAba || download || href.startsWith("/api/")
      ? <a role="menuitem" href={href} target={novaAba ? "_blank" : undefined} rel="noreferrer" download={download || undefined} onClick={onClick} className={cls} data-item={id} {...dados}>{icone}{children}</a>
      : <Link role="menuitem" href={href} onClick={onClick} className={cls} data-item={id} {...dados}>{icone}{children}</Link>;
  }
  return <button type="button" role="menuitem" onClick={onClick} className={cls} data-item={id} {...dados}>{icone}{children}</button>;
}
