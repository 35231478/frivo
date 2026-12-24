"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronLeft, ChevronRight, Loader2, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import {
  SECOES_CONFIGURACOES, hrefAbaConfig, hrefSecaoConfig, itemConfig, telasDoCartao, temCartao, type ItemConfig, type SecaoConfigId,
} from "@/lib/navegacao/configuracoes";
import { buscarNoItem } from "@/lib/navegacao/busca-config";
import { ONDE_VALE } from "@/lib/navegacao/onde-vale";
import { moduloDaRota } from "@/lib/permissoes";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { SemResultado } from "@/components/ui/sem-dado";

interface Props {
  /** Itens que o perfil pode abrir (ids) — a filtragem por permissão é feita no servidor */
  visiveis: string[];
  abaInicial: SecaoConfigId | null;
  /** Item aberto na gaveta segundo a URL (?secao=…), já liberado no servidor */
  secaoAberta: string | null;
  /** ?secao=… pedido mas não liberado para o perfil (ou inexistente) */
  secaoNegada?: string | null;
  /** QA-53: o perfil libera o item negado, mas o módulo dele está desligado (com o atalho para Módulos, se puder) */
  moduloDesligado?: { nome: string; hrefModulos: string | null } | null;
  /** A tela completa do item aberto (renderizada no servidor) */
  children?: ReactNode;
}

/** Rola até a opção (pelo nome que a tela mostra) e a marca por dois segundos. false = a tela ainda não a desenhou */
function levarAteOpcao(raiz: HTMLElement | null, nome: string): boolean {
  const texto = (e: Element) => (e.textContent ?? "").replace(/\s+/g, " ").trim();
  const el = [...(raiz?.querySelectorAll<HTMLElement>("label, h2, h3, h4, legend, span, p") ?? [])]
    .filter((e) => texto(e) === nome || (e.matches("label, h2, h3, h4") && texto(e).startsWith(nome))).pop();
  if (!el) return false;
  const linha = el.closest<HTMLElement>("label") ?? el;
  linha.scrollIntoView?.({ block: "center", behavior: "smooth" });
  linha.setAttribute("data-opcao-achada", "");
  window.setTimeout(() => linha.removeAttribute("data-opcao-achada"), 2500);
  return true;
}

/**
 * Página de Configurações (D12; 16/12 na ordem de uso e sem ícones coloridos): seis grupos — no computador numa coluna à esquerda, no celular numa lista — e a
 * busca no topo, que acha o cartão pelo rótulo de qualquer opção de dentro dele. Clicar num cartão abre a tela
 * COMPLETA do item numa gaveta lateral. A URL acompanha (?aba=…&secao=…): refresh e links reabrem a mesma gaveta.
 */
export function PainelConfiguracoes({ visiveis, abaInicial, secaoAberta, secaoNegada, moduloDesligado, children }: Props) {
  const router = useRouter();
  const pode = new Set(visiveis);
  const { pode: permitido } = usePermissoes();
  const abas = SECOES_CONFIGURACOES
    .map((s) => ({ ...s, subgrupos: s.subgrupos.map((g) => ({ ...g, itens: g.itens.filter((i) => pode.has(i.id)) })).filter((g) => g.itens.length > 0) }))
    .filter((s) => s.subgrupos.length > 0);

  const [aba, setAba] = useState<SecaoConfigId | null>(abaInicial ?? abas[0]?.id ?? null);
  // No celular, a lista de grupos aparece até um grupo ser escolhido (ou já vir na URL)
  const [escolhido, setEscolhido] = useState(!!abaInicial);
  const [busca, setBusca] = useState("");
  const [avancadoAberto, setAvancadoAberto] = useState<Set<string>>(new Set());
  // A gaveta abre na hora (com "carregando") e a tela chega do servidor logo depois
  const [alvo, setAlvo] = useState<string | null>(secaoAberta);
  useEffect(() => { setAlvo(secaoAberta); }, [secaoAberta]);
  useEffect(() => { if (abaInicial) { setAba(abaInicial); setEscolhido(true); } }, [abaInicial]);

  const abaAtual = abas.find((s) => s.id === aba) ?? abas[0];
  const itemAberto = itemConfig(alvo);
  // As telas do mesmo cartão (Impressão da OS e Envio do relatório…): a troca fica no topo da gaveta
  const telas = alvo ? telasDoCartao(alvo).filter((i) => pode.has(i.id)) : [];
  const lugares = (alvo && ONDE_VALE[alvo]) || [];
  // A busca olha todos os grupos, avançado incluído; o nome da tela vem antes da opção de dentro, e ela, da linha de ajuda
  const achados = busca.trim()
    ? abas.flatMap((s) => s.subgrupos.flatMap((g) => g.itens.flatMap((i) => {
        const a = buscarNoItem(i, busca, s.label);
        return a ? [{ ...i, grupo: s.label, ...a }] : [];
      }))).sort((a, b) => a.ordem - b.ordem)
    : null;

  // A opção achada na busca: quando a tela chega, rola até ela e marca por um instante
  const [opcaoAlvo, setOpcaoAlvo] = useState<string | null>(null);
  const gavetaRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!opcaoAlvo || !alvo || alvo !== secaoAberta) return;
    let tentativas = 0;
    const t = window.setInterval(() => {
      const achou = levarAteOpcao(gavetaRef.current, opcaoAlvo);
      if (achou || ++tentativas > 25) { window.clearInterval(t); setOpcaoAlvo(null); }
    }, 200);
    return () => window.clearInterval(t);
  }, [opcaoAlvo, alvo, secaoAberta]);

  function trocarAba(id: SecaoConfigId) {
    setAba(id);
    setEscolhido(true);
    // Só o grupo: troca na hora, sem ida ao servidor (a URL acompanha para o refresh)
    window.history.replaceState(null, "", hrefAbaConfig(id));
  }
  function abrir(id: string, opcao: string | null = null) {
    setOpcaoAlvo(opcao);
    setAlvo(id);
    router.push(hrefSecaoConfig(id), { scroll: false });
  }
  function fechar() {
    setAlvo(null);
    router.replace(hrefAbaConfig(itemConfig(alvo)?.aba ?? abaAtual?.id ?? "empresa"), { scroll: false });
  }
  function alternarAvancado(chave: string) {
    setAvancadoAberto((a) => { const n = new Set(a); if (n.has(chave)) n.delete(chave); else n.add(chave); return n; });
  }

  /** `achado` = o resultado da busca (o nome da tela, o grupo e a opção que casou); sem ele, o cartão do grupo */
  const cartao = (i: ItemConfig, achado?: { grupo: string; opcao: string | null }) => (
    <Link
      key={i.id}
      href={i.pagina ? i.href : hrefSecaoConfig(i.id)}
      scroll={false}
      aria-haspopup={i.pagina ? undefined : "dialog"}
      data-cartao-config={i.id}
      data-cartao-pagina={i.pagina ? "" : undefined}
      onClick={(e) => {
        // A tela que tem página própria (veio do menu lateral) abre a página, não a gaveta
        if (i.pagina) return;
        // Ctrl/⌘/meio: abre em outra aba normalmente; clique simples: gaveta na hora
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        abrir(i.id, achado?.opcao);
      }}
      className={cn(
        "group flex items-center gap-3.5 rounded-lg border bg-white px-4 py-3.5 hover:border-acento/50 hover:shadow-card transition-[border-color,box-shadow] min-w-0 text-left",
        alvo && (alvo === i.id || (!achado && itemConfig(alvo)?.juntoDe === i.id)) ? "border-primary-400" : "border-surface-border",
      )}
    >
      <i.icone className="w-5 h-5 text-ink-muted shrink-0 group-hover:text-acento" aria-hidden />
      <span className="min-w-0 flex-1">
        {achado && <span className="block text-xs text-ink-subtle" data-grupo-do-achado>{achado.grupo}</span>}
        <span className="block text-sm font-semibold text-ink group-hover:text-primary-700">{achado ? i.label : (i.cartao?.label ?? i.label)}</span>
        {achado?.opcao
          ? <span className="block text-xs text-ink leading-snug" data-opcao-do-achado>{achado.opcao}</span>
          : <span className="block text-xs text-ink-muted leading-snug">{achado ? i.dica : (i.cartao?.dica ?? i.dica)}</span>}
      </span>
      <ChevronRight className="w-4 h-4 text-ink-subtle shrink-0 group-hover:text-primary-500" />
    </Link>
  );

  return (
    <div className="space-y-5" data-pagina-configuracoes>
      <h1 className="page-title">Configurações</h1>

      {secaoNegada && (
        <div role="alert" className="rounded-card border border-atencao/30 bg-atencao-claro px-4 py-3 text-sm text-atencao-texto flex flex-wrap items-center gap-x-3 gap-y-1" data-secao-negada>
          {moduloDesligado ? (<>
            <span data-motivo="modulo">Módulo desligado: {moduloDesligado.nome}{itemConfig(secaoNegada) ? ` (${itemConfig(secaoNegada)!.label})` : ""}.</span>
            {moduloDesligado.hrefModulos && (
              <Link href={moduloDesligado.hrefModulos} className="font-semibold underline underline-offset-2 min-h-[44px] sm:min-h-0 inline-flex items-center" data-atalho-modulos>
                Ligar o módulo
              </Link>
            )}
          </>) : (
            <span data-motivo="perfil">Seu perfil de acesso não libera esta configuração{itemConfig(secaoNegada) ? ` (${itemConfig(secaoNegada)!.label})` : ""}.</span>
          )}
        </div>
      )}

      {abas.length === 0 ? (
        <div className="bg-white rounded-card border border-dashed border-surface-border p-10 text-center text-sm text-ink-muted">
          Seu perfil de acesso não libera nenhuma configuração.
        </div>
      ) : (<>
        {/* Busca: acha o cartão pelo rótulo de qualquer opção de dentro dele */}
        <div className="relative max-w-xl">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-subtle pointer-events-none" aria-hidden />
          <Input
            type="text"
            role="searchbox"
            enterKeyHint="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Pesquisar configuração"
            aria-label="Pesquisar configuração"
            data-busca-config
            className="pl-9 pr-9"
          />
          {busca && (
            <button type="button" onClick={() => setBusca("")} aria-label="Limpar busca" data-limpar-busca-config
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-ink-subtle hover:text-ink">
              <X className="w-4 h-4" aria-hidden />
            </button>
          )}
        </div>

        {achados ? (
          <section aria-label="Resultado da busca" data-resultado-busca-config>
            {achados.length === 0 ? (
              <SemResultado busca={busca.trim()} rotulo="Limpar pesquisa" onLimpar={() => setBusca("")} data-busca-vazia />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">{achados.map((i) => cartao(i, i))}</div>
            )}
          </section>
        ) : (
          <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-6 lg:items-start">
            {/* Grupos: coluna à esquerda no computador; no celular, a lista que abre cada grupo */}
            <div role="tablist" aria-label="Grupos de configurações" aria-orientation="vertical"
              className={cn("flex-col gap-1.5 lg:sticky lg:top-4", escolhido ? "hidden lg:flex" : "flex")} data-grupos-config>
              {abas.map((s) => {
                const ativa = s.id === abaAtual.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    role="tab"
                    id={`aba-config-${s.id}`}
                    aria-selected={ativa}
                    aria-controls={`painel-config-${s.id}`}
                    onClick={() => trocarAba(s.id)}
                    data-aba-config={s.id}
                    className={cn(
                      "flex items-center gap-3 rounded-card border px-3 py-3 lg:py-2.5 text-left text-sm transition-colors",
                      ativa ? "lg:bg-primary-50 lg:border-primary-200 lg:text-primary-700 lg:font-semibold bg-white border-surface-border text-ink"
                        : "bg-white border-surface-border text-ink lg:bg-transparent lg:border-transparent lg:text-ink-muted hover:text-ink lg:hover:bg-surface-alt",
                    )}
                  >
                    <span className="p-2 rounded-lg bg-primary-50 text-primary-600 shrink-0 lg:p-0 lg:bg-transparent lg:text-current"><s.icone className="w-5 h-5 lg:w-4 lg:h-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium lg:font-[inherit]" data-rotulo-grupo>{s.curto}</span>
                      <span className="block text-xs text-ink-muted leading-snug lg:hidden">{s.descricao}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-ink-subtle shrink-0 lg:hidden" aria-hidden />
                  </button>
                );
              })}
            </div>

            <section role="tabpanel" id={`painel-config-${abaAtual.id}`} aria-labelledby={`aba-config-${abaAtual.id}`}
              className={cn("space-y-6 min-w-0", escolhido ? "block" : "hidden lg:block")} data-secao-config={abaAtual.id}>
              <button type="button" onClick={() => setEscolhido(false)} data-voltar-grupos
                className="lg:hidden inline-flex items-center gap-1 text-sm font-semibold text-primary-600 hover:text-primary-700">
                <ChevronLeft className="w-4 h-4" aria-hidden /> Todos os grupos
              </button>
              <div className="min-w-0">
                <h2 className="text-lg font-semibold text-ink">{abaAtual.label}</h2>
                <p className="text-sm text-ink-muted">{abaAtual.descricao}</p>
              </div>

              {abaAtual.subgrupos.map((g) => {
                const chave = `${abaAtual.id}:${g.titulo}`;
                const aberto = !g.avancado || avancadoAberto.has(chave);
                return (
                  <div key={chave} className="space-y-2.5">
                    {g.avancado ? (
                      <button type="button" onClick={() => alternarAvancado(chave)} aria-expanded={aberto} data-mostrar-avancado={abaAtual.id}
                        className="inline-flex items-center gap-1 text-sm font-semibold text-primary-600 hover:text-primary-700">
                        <ChevronDown className={cn("w-4 h-4 transition-transform", aberto && "rotate-180")} aria-hidden />
                        {aberto ? "Esconder avançado" : `Mostrar avançado (${g.itens.filter((i) => temCartao(i, pode)).length})`}
                      </button>
                    ) : g.titulo ? (
                      <h3 className="text-sm font-semibold text-ink-muted" data-subgrupo>{g.titulo}</h3>
                    ) : null}
                    {aberto && <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">{g.itens.filter((i) => temCartao(i, pode)).map((i) => cartao(i))}</div>}
                  </div>
                );
              })}
            </section>
          </div>
        )}
      </>)}

      <Drawer
        aberto={!!itemAberto}
        onFechar={fechar}
        titulo={itemAberto ? (
          <span className="flex items-center gap-1.5 min-w-0">
            <span className="hidden sm:inline text-ink-muted font-normal">Configurações ›</span>
            <span className="truncate">{telas.length > 1 ? (telas[0].cartao?.label ?? telas[0].label) : itemAberto.label}</span>
          </span>
        ) : ""}
        largura="w-full sm:w-[88vw] md:w-[76vw] lg:w-[64vw] lg:min-w-[720px] lg:max-w-[1200px]"
      >
        {/* A tela completa do item; o "voltar" da página some (quem fecha é a gaveta) */}
        <div className="[&_[data-voltar]]:hidden" data-gaveta-config={alvo ?? undefined} ref={gavetaRef}>
          {telas.length > 1 && (
            <div role="tablist" aria-label={telas[0].cartao?.label ?? telas[0].label} className="flex gap-1 mb-4 border-b border-surface-border overflow-x-auto" data-telas-do-cartao>
              {telas.map((t) => (
                <Link key={t.id} href={hrefSecaoConfig(t.id)} scroll={false} role="tab" aria-selected={t.id === alvo} data-tela-do-cartao={t.id}
                  onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); if (t.id !== alvo) abrir(t.id); }}
                  className={cn("shrink-0 min-h-[44px] inline-flex items-center px-3 text-sm font-semibold border-b-2 -mb-px",
                    t.id === alvo ? "border-acento text-acento" : "border-transparent text-ink-muted hover:text-ink")}>
                  {t.label}
                </Link>
              ))}
            </div>
          )}
          {lugares.length > 0 && (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-4 text-xs text-ink-muted" data-onde-vale={alvo ?? undefined}>
              <span className="font-semibold">Vale em</span>
              {lugares.map((l) => {
                const m = l.href ? moduloDaRota(l.href) : null;
                return l.href && (!m || permitido(m))
                  ? <Link key={l.rotulo} href={l.href} className="rounded-full bg-surface-alt px-2.5 py-1 text-acento hover:underline">{l.rotulo}</Link>
                  : <span key={l.rotulo} className="rounded-full bg-surface-alt px-2.5 py-1">{l.rotulo}</span>;
              })}
            </p>
          )}
          {alvo && alvo === secaoAberta ? children : (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-ink-muted" role="status" data-carregando-config>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…
            </div>
          )}
        </div>
      </Drawer>
    </div>
  );
}
