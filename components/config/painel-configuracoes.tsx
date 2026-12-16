"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronLeft, ChevronRight, Loader2, Search, Settings, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import {
  ITENS_SEM_CARTAO, SECOES_CONFIGURACOES, hrefAbaConfig, hrefSecaoConfig, itemCasaComBusca, itemConfig, type ItemConfig, type SecaoConfigId,
} from "@/lib/navegacao/configuracoes";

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

/**
 * Página de Configurações (D12): cinco grupos — no computador numa coluna à esquerda, no celular numa lista — e a
 * busca no topo, que acha o cartão pelo rótulo de qualquer opção de dentro dele. Clicar num cartão abre a tela
 * COMPLETA do item numa gaveta lateral. A URL acompanha (?aba=…&secao=…): refresh e links reabrem a mesma gaveta.
 */
export function PainelConfiguracoes({ visiveis, abaInicial, secaoAberta, secaoNegada, moduloDesligado, children }: Props) {
  const router = useRouter();
  const pode = new Set(visiveis);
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
  // C13: item sem cartão aberto na gaveta → link de volta para a tela de origem (se o perfil a vê)
  const idOrigem = ITENS_SEM_CARTAO.find((i) => i.id === alvo)?.origem;
  const origemAberta = idOrigem && pode.has(idOrigem) ? itemConfig(idOrigem) : null;
  // A busca olha todos os grupos, avançado incluído
  const achados = busca.trim()
    ? abas.flatMap((s) => s.subgrupos.flatMap((g) => g.itens.filter((i) => itemCasaComBusca(i, busca, s.label)).map((i) => ({ ...i, grupo: s.label }))))
    : null;

  function trocarAba(id: SecaoConfigId) {
    setAba(id);
    setEscolhido(true);
    // Só o grupo: troca na hora, sem ida ao servidor (a URL acompanha para o refresh)
    window.history.replaceState(null, "", hrefAbaConfig(id));
  }
  function abrir(id: string) {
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

  const cartao = (i: ItemConfig, grupo?: string) => (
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
        abrir(i.id);
      }}
      className={cn(
        "group flex items-center gap-3 rounded-card border bg-white p-3.5 sm:p-4 shadow-card hover:border-primary-300 hover:shadow-card-hover transition-all min-w-0 text-left",
        alvo === i.id ? "border-primary-400" : "border-surface-border",
      )}
    >
      <span className="p-2 rounded-lg bg-primary-50 text-primary-600 shrink-0"><i.icone className="w-5 h-5" /></span>
      <span className="min-w-0 flex-1">
        {grupo && <span className="block text-[11px] font-semibold uppercase tracking-wider text-ink-subtle" data-grupo-do-achado>{grupo}</span>}
        <span className="block text-sm font-semibold text-ink group-hover:text-primary-700">{i.label}</span>
        <span className="block text-xs text-ink-muted leading-snug">{i.dica}</span>
      </span>
      <ChevronRight className="w-4 h-4 text-ink-subtle shrink-0 group-hover:text-primary-500" />
    </Link>
  );

  return (
    <div className="space-y-5 max-w-6xl" data-pagina-configuracoes>
      <div className="flex items-center gap-3">
        <div className="p-2 bg-surface-alt rounded-lg"><Settings className="w-5 h-5 text-ink-muted" /></div>
        <div>
          <h1 className="page-title">Configurações</h1>
          <p className="page-subtitle">Parâmetros do sistema, organizados por assunto</p>
        </div>
      </div>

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
              <p className="py-10 text-center text-sm text-ink-muted" data-busca-vazia>Nenhuma configuração encontrada.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">{achados.map((i) => cartao(i, i.grupo))}</div>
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
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-card bg-acento-claro text-acento shrink-0"><abaAtual.icone className="w-5 h-5" /></div>
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold text-ink">{abaAtual.label}</h2>
                  <p className="text-sm text-ink-muted">{abaAtual.descricao}</p>
                </div>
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
                        {aberto ? "Esconder avançado" : `Mostrar avançado (${g.itens.length})`}
                      </button>
                    ) : g.titulo ? (
                      <h3 className="text-xs font-bold uppercase tracking-wider text-ink-muted" data-subgrupo>{g.titulo}</h3>
                    ) : null}
                    {aberto && <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">{g.itens.map((i) => cartao(i))}</div>}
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
            <span className="truncate">{itemAberto.label}</span>
          </span>
        ) : ""}
        largura="w-full sm:w-[88vw] md:w-[76vw] lg:w-[64vw] lg:min-w-[720px] lg:max-w-[1200px]"
      >
        {/* A tela completa do item; o "voltar" da página some (quem fecha é a gaveta) */}
        <div className="[&_[data-voltar]]:hidden" data-gaveta-config={alvo ?? undefined}>
          {/* Tela sem cartão (ex.: Modelos de e-mail): o caminho de volta para a tela de onde se chega a ela */}
          {origemAberta && (
            <Link href={hrefSecaoConfig(origemAberta.id)} scroll={false} data-voltar-origem={origemAberta.id}
              onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); abrir(origemAberta.id); }}
              className="inline-flex items-center gap-1 mb-4 text-sm font-semibold text-primary-600 hover:text-primary-700">
              <ChevronLeft className="w-4 h-4" aria-hidden /> {origemAberta.label}
            </Link>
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
