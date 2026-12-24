"use client";

import { registrarVoltar } from "@/components/ui/camadas";
import { CAMADA } from "@/lib/ui/camadas";
import { cloneElement, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactElement, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { alvoPortal } from "@/lib/ui/portal";
import { Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { rolagemMoveAncora } from "@/lib/ui/flutuante";

/** Largura máxima do balão; no celular encolhe para caber na tela */
const LARGURA = 264;
/** Com conteúdo no lugar do ⓘ: o hover do mouse espera um instante (correr o mouse pela lista não pisca dicas) */
export const ESPERA_HOVER_MS = 250;
/** Distância mínima da borda da tela */
const MARGEM = 8;
/** Abaixo disso de espaço livre sob o ícone, o balão abre para cima */
const ESPACO_MINIMO = 140;

/** Onde se digita: dentro disso o Tab passa de campo em campo */
const FORMULARIO = '[data-form-campo], [data-form-secao], form, [role="dialog"]';

let dicasEmFormulario = 0;

/** F1: a dica do campo com o foco; sem ela, a da seção, a do formulário ou a da janela em volta (a que não é de outro campo) */
export function abrirAjudaDoCampo(e: KeyboardEvent) {
  if (e.key !== "F1" || e.defaultPrevented) return;
  for (let em = (e.target as Element | null)?.closest?.(FORMULARIO); em; em = em.parentElement?.closest(FORMULARIO)) {
    const achada = [...em.querySelectorAll<HTMLElement>("[data-dica]")].find((d) => em!.matches("[data-form-campo]") || !d.closest("[data-form-campo]"));
    if (achada) { e.preventDefault(); achada.click(); return; }
  }
}

/**
 * Ícone ⓘ com a explicação num balão (Princípio 7: rótulo curto na tela, o detalhe na dica).
 * O ÚNICO tooltip do sistema: use este em toda tela (direto ou pela prop `dica` de FormField,
 * FormSection, CardTitulo e PageHeader).
 *
 * - Desktop: abre no hover e fecha ao sair o mouse.
 * - Celular: abre e fecha no toque; toque fora ou rolar a tela fecha.
 * - Teclado: abre no foco, Esc fecha. Dentro de um formulário ou de uma janela o ⓘ fica fora do Tab (quem lança o dia
 *   inteiro passa de campo em campo, como no Conta Azul) e o F1 abre a dica do campo em que o foco está.
 * - Leitor de tela: o botão diz "Ajuda: <rótulo>" e é descrito pelo balão (`aria-describedby`,
 *   `role="tooltip"`), presente no DOM mesmo fechado.
 *
 * O balão vai para o `body` (portal, posição fixa): não é cortado por gaveta, modal ou tabela
 * com rolagem, e nunca sai da tela.
 *
 * Com `children` (Detalhe do lançamento, PR A): a dica é do PRÓPRIO conteúdo, sem o ⓘ — o "Resumo do lançamento" da
 * lista mostra o documento, a categoria e o cliente ao passar o mouse (como no Conta Azul). Abre no hover do mouse
 * (depois de um instante, para a dica não piscar ao correr o mouse pela lista) e no foco do teclado dentro do
 * conteúdo; fecha ao sair, no blur e no Esc. O elemento filho ganha o `aria-describedby` do balão.
 */
export function Dica({ texto, rotulo, className, lado = "centro", nome, children }: {
  texto: ReactNode;
  /** Do que a dica fala (ex.: "CNAE"): vira o nome acessível do botão */
  rotulo?: string;
  className?: string;
  /** Um nome à vista ao lado do ⓘ (ex.: "Ajuda rápida", no título da Nova receita, como no Conta Azul) */
  nome?: string;
  /** Alinhamento preferido do balão em relação ao ícone (é ajustado para caber na tela) */
  lado?: "centro" | "direita" | "esquerda";
  /** O conteúdo que mostra a dica ao passar o mouse (no lugar do ⓘ). Um elemento só: ele recebe o aria-describedby */
  children?: ReactElement;
}) {
  const id = useId();
  const [aberta, setAberta] = useState(false);
  const [montada, setMontada] = useState(false);
  const [pos, setPos] = useState<CSSProperties>({});
  const botao = useRef<HTMLButtonElement>(null);
  // Num formulário, o Tab vai de campo em campo; fora dele (títulos, listas, cartões), o ⓘ continua no caminho do Tab
  const [foraDoTab, setForaDoTab] = useState(false);
  useLayoutEffect(() => setForaDoTab(!!botao.current?.closest(FORMULARIO)), []);
  // A mesma função para todas as dicas da tela: o navegador guarda um ouvinte só
  useEffect(() => {
    if (!foraDoTab) return;
    dicasEmFormulario += 1;
    document.addEventListener("keydown", abrirAjudaDoCampo);
    return () => { dicasEmFormulario -= 1; if (!dicasEmFormulario) document.removeEventListener("keydown", abrirAjudaDoCampo); };
  }, [foraDoTab]);
  const envolvido = useRef<HTMLSpanElement>(null);
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ancora = () => (children ? envolvido.current : botao.current);
  const balao = useRef<HTMLSpanElement>(null);
  // Tipo do último ponteiro que apertou o botão: separa toque, mouse e teclado no clique
  const ponteiro = useRef<string | null>(null);

  useEffect(() => setMontada(true), []);

  // Cancela o clique já no botão (fase nativa), antes de subir: dentro de um <label>, o clique no ⓘ
  // não pode ligar o switch nem focar o campo (o preventDefault do React só roda no fim da propagação)
  useEffect(() => {
    const b = botao.current;
    if (!b) return;
    const cancelar = (e: Event) => e.preventDefault();
    b.addEventListener("click", cancelar);
    return () => b.removeEventListener("click", cancelar);
  }, []);

  const fechar = () => { if (espera.current) { clearTimeout(espera.current); espera.current = null; } setAberta(false); };
  useEffect(() => () => { if (espera.current) clearTimeout(espera.current); }, []);

  useLayoutEffect(() => {
    const a = ancora();
    if (!aberta || !a) return;
    const r = a.getBoundingClientRect();
    const largura = Math.min(LARGURA, window.innerWidth - 2 * MARGEM);
    const preferida = lado === "direita" ? r.left : lado === "esquerda" ? r.right - largura : r.left + r.width / 2 - largura / 2;
    const left = Math.max(MARGEM, Math.min(preferida, window.innerWidth - largura - MARGEM));
    const abaixo = window.innerHeight - r.bottom;
    setPos(abaixo < ESPACO_MINIMO && r.top > abaixo
      ? { left, width: largura, bottom: window.innerHeight - r.top + 6 }
      : { left, width: largura, top: r.bottom + 6 });
  }, [aberta, lado]);

  // D15: o voltar do aparelho fecha só o balão
  useEffect(() => (aberta ? registrarVoltar({ fechar }) : undefined), [aberta]);

  useEffect(() => {
    if (!aberta) return;
    const fora = (e: Event) => {
      const alvo = e.target as Node;
      if (!ancora()?.contains(alvo) && !balao.current?.contains(alvo)) fechar();
    };
    // Esc fecha SÓ o balão: na captura e sem deixar subir, para a gaveta ou o modal em volta não fecharem
    // junto (e levarem o formulário que estava sendo preenchido). O Esc seguinte fecha o painel.
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); fechar(); } else if (e.key === "Tab") fechar(); };
    document.addEventListener("pointerdown", fora, true);
    document.addEventListener("keydown", tecla, true);
    const rolar = (e: Event) => { if (rolagemMoveAncora(e, ancora())) fechar(); };
    window.addEventListener("scroll", rolar, true);
    window.addEventListener("resize", fechar);
    return () => {
      document.removeEventListener("pointerdown", fora, true);
      document.removeEventListener("keydown", tecla, true);
      window.removeEventListener("scroll", rolar, true);
      window.removeEventListener("resize", fechar);
    };
  }, [aberta]);

  const balaoNoPortal = montada && createPortal(
    <span
      ref={balao}
      id={id}
      role="tooltip"
      hidden={!aberta}
      style={pos}
      data-dica-texto
      onPointerLeave={(e) => { if (e.pointerType === "mouse" && !ancora()?.contains(e.relatedTarget as Node | null)) fechar(); }}
      className={`fixed ${CAMADA.flutuante} rounded-lg bg-ink px-3 py-2 text-xs font-normal leading-relaxed text-white shadow-elevated normal-case tracking-normal text-left whitespace-normal`}
    >
      {texto}
    </span>,
    alvoPortal(),
  );

  if (children && isValidElement(children)) {
    return (
      <span ref={envolvido} className={cn("block min-w-0", className)} data-dica-gatilho
        onPointerEnter={(e) => {
          if (e.pointerType !== "mouse") return;
          if (espera.current) clearTimeout(espera.current);
          espera.current = setTimeout(() => { espera.current = null; setAberta(true); }, ESPERA_HOVER_MS);
        }}
        onPointerLeave={(e) => { if (e.pointerType === "mouse" && !balao.current?.contains(e.relatedTarget as Node | null)) fechar(); }}
        onPointerDown={(e) => { ponteiro.current = e.pointerType; }}
        // Só o foco do TECLADO abre (o clique do mouse foca o botão e abre o painel: a dica não entra no caminho)
        onFocus={() => { if (!ponteiro.current) setAberta(true); ponteiro.current = null; }}
        onBlur={(e) => { if (!envolvido.current?.contains(e.relatedTarget as Node | null)) fechar(); }}>
        {cloneElement(children as ReactElement<Record<string, unknown>>, { "aria-describedby": montada ? id : undefined })}
        {balaoNoPortal}
      </span>
    );
  }

  return (
    <span className={cn("inline-flex align-middle", className)}>
      <button
        ref={botao}
        type="button"
        aria-label={rotulo ? `Ajuda: ${rotulo}` : "Mais informações"}
        aria-describedby={montada ? id : undefined}
        aria-expanded={aberta}
        data-dica
        tabIndex={foraDoTab ? -1 : undefined}
        onPointerEnter={(e) => { if (e.pointerType === "mouse") setAberta(true); }}
        // Sair do ícone para dentro do balão não fecha (WCAG 1.4.13: o conteúdo do tooltip pode ser
        // apontado e selecionado); sair do balão fecha
        onPointerLeave={(e) => { if (e.pointerType === "mouse" && !balao.current?.contains(e.relatedTarget as Node | null)) fechar(); }}
        onPointerDown={(e) => { ponteiro.current = e.pointerType; }}
        onFocus={() => { if (!ponteiro.current) setAberta(true); }}
        onBlur={() => { ponteiro.current = null; fechar(); }}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          const tipo = ponteiro.current;
          ponteiro.current = null;
          // Mouse: o hover já abriu, o clique não fecha. Toque ou teclado (Enter/Espaço): alterna
          setAberta((v) => tipo === "mouse" || !v);
        }}
        // Alvo de toque ≥ 44 px (hitbox invisível em volta do ícone de 18 px), sem mudar o desenho. Só na tela de toque: com
        // mouse ele não serve, e perto da borda direita de uma faixa ou tabela os 13 px a mais faziam a área rolar para o lado.
        // A regra fica no globals.css (`.alvo-dica`): a variante arbitrária punha um "@" no HTML
        className="alvo-dica p-0.5 rounded-full text-ink-subtle hover:text-acento focus:outline-none focus-visible:ring-2 focus-visible:ring-acento/40 relative before:absolute before:content-['']"
      >
        {nome ? <span className="inline-flex items-center gap-1 px-1 text-sm font-medium text-acento whitespace-nowrap"><Info className="w-4 h-4" aria-hidden /><span className="hidden sm:inline" data-dica-nome>{nome}</span></span> : <Info className="w-3.5 h-3.5" aria-hidden />}
      </button>
      {balaoNoPortal}
    </span>
  );
}
