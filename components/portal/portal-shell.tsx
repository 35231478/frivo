"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { portalLogout } from "@/app/(portal)/portal/actions";
import { LayoutDashboard, Headset, Snowflake, FileText, Wallet, CalendarDays, LogOut, MapPin, FileSignature, ClipboardCheck, HardHat, MoreHorizontal, Users, X, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { estadoMenu, lerPreferenciaMenu, preferenciaDoClique, LARGURA_MENU_AUTOMATICO, type PreferenciaMenu } from "@/lib/layout/menu-lateral";
import { acento } from "@/lib/ui/tokens";
import { CAMADA } from "@/lib/ui/camadas";
import { ROTA_PERFIL_PORTAL, TITULO_PERFIL } from "@/lib/portal/perfil";

interface Branding { empresaNome: string; logo: string | null; cor: string }
interface Props {
  contatoNome: string;
  clienteNome: string;
  branding: Branding;
  permissoes: Record<string, boolean>;
  /** PC-2: o contato é o comprador (permissão ou "Contato de compras") e o cliente exige o pedido de compra */
  pedidoCompra?: boolean;
  /** PC2-14: a aba Orçamentos (o histórico) é do contato (lib/portal/orcamento-local-server › orcamentosDoHistorico) */
  orcamentos?: boolean;
  /** O-5 (PR B): o contato vê obras no portal */
  obras?: boolean;
  /** Loja de Módulos: os módulos da empresa (lib/portal/modulos-server). Sem o mapa, tudo ligado */
  modulos?: Partial<Record<string, boolean>>;
  /** Pessoas no portal (#607, item c): o Administrador do cliente, com a autogestão ligada pela empresa */
  pessoas?: boolean;
  /** O resumo por local: só para quem vê vários (lib/portal/locais › MINIMO_DE_LOCAIS) */
  locais?: boolean;
  children: React.ReactNode;
}

type Perms = Record<string, boolean>;
// `modulo`: o item some com o módulo da empresa desligado (Loja de Módulos)
const ITENS: { href: string; label: string; curto?: string; icone: typeof LayoutDashboard; modulo?: string; perm: (p: Perms, extra: { pedidoCompra: boolean; obras: boolean; orcamentos: boolean; pessoas: boolean; locais: boolean }) => boolean }[] = [
  { href: "/portal/dashboard", label: "Início", icone: LayoutDashboard, perm: () => true },
  { href: "/portal/chamados", label: "Chamados", icone: Headset, perm: (p) => !!(p?.verOS || p?.abrirChamados) },
  { href: "/portal/equipamentos", label: "Equipamentos", curto: "Equip.", icone: Snowflake, modulo: "equipamentos", perm: (p) => !!p?.verEquipamentos },
  { href: "/portal/locais", label: "Locais", icone: MapPin, perm: (p, e) => e.locais && !!(p?.verEquipamentos || p?.verOS || p?.verDocumentos) },
  { href: "/portal/agenda", label: "Agenda", icone: CalendarDays, perm: (p) => !!p?.verOS },
  { href: "/portal/documentos", label: "Documentos", curto: "Docs", icone: FileText, perm: (p) => !!p?.verDocumentos },
  // "Faturas" (rótulo leigo — C1): é aqui que o boleto e a fatura do mês se entregam sozinhos
  { href: "/portal/financeiro", label: "Faturas", icone: Wallet, modulo: "financeiro", perm: (p) => !!p?.verFinanceiro },
  // PC2-14: o histórico dos orçamentos (enviados, aprovados e recusados)
  { href: "/portal/orcamentos", label: "Orçamentos", curto: "Orçam.", icone: ClipboardCheck, modulo: "orcamentos", perm: (_, e) => e.orcamentos },
  // O-5 (PR B): as obras do cliente (Ver histórico de OS, o módulo Projetos e ao menos uma obra visível)
  { href: "/portal/obras", label: "Obras", icone: HardHat, perm: (_, e) => e.obras },
  // PC-2: no portal o nome é o do cliente, "Pedido de compra"
  { href: "/portal/pedidos-compra", label: "Pedido de compra", curto: "Pedido", icone: FileSignature, perm: (_, e) => e.pedidoCompra },
  { href: "/portal/pessoas", label: "Pessoas", icone: Users, perm: (_, e) => e.pessoas },
];

/** Na barra inferior do celular cabem 5: com mais itens, 4 ficam à vista e o resto vai para "Mais" */
const NA_BARRA = 5;

/**
 * Recolher/expandir o menu lateral do portal: a MESMA regra do menu do painel (lib/layout/menu-lateral), lembrada no
 * navegador. O portal não tem o usuário interno: a chave é uma só por navegador.
 */
export const CHAVE_MENU_PORTAL = "frivo:portal-menu-lateral";

const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] || nome;
const iniciais = (nome: string) => nome.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "?";

/**
 * O ESQUELETO DO PORTAL (todas as telas): cabeçalho branco com o logo e o nome da EMPRESA prestadora (a cor configurada
 * no portal vira só um filete fino no topo; sem cor, o petróleo do Frivo), o cliente e quem está logado; navegação
 * LATERAL no computador e BARRA INFERIOR no celular (até 5 itens; com mais, "Mais" abre o resto). Item ativo no acento.
 */
export function PortalShell({ contatoNome, clienteNome, branding, permissoes, pedidoCompra = false, obras = false, orcamentos = false, modulos = {}, pessoas = false, locais = false, children }: Props) {
  const pathname = usePathname() ?? "";
  // Portal desligado: nenhuma seção (o layout mostra a mensagem); módulo desligado: a seção dele some
  const itens = modulos.portal === false ? [] : ITENS.filter((i) => (!i.modulo || modulos[i.modulo] !== false) && i.perm(permissoes ?? {}, { pedidoCompra, obras, orcamentos, pessoas, locais }));
  const cor = branding.cor || acento.DEFAULT;
  const ativo = (href: string) => pathname === href || pathname.startsWith(href + "/");
  const naBarra = itens.length <= NA_BARRA ? itens : itens.slice(0, NA_BARRA - 1);
  const noMais = itens.length <= NA_BARRA ? [] : itens.slice(NA_BARRA - 1);
  const [mais, setMais] = useState(false);
  useEffect(() => { setMais(false); }, [pathname]);
  // Sem escolha feita: notebook estreito (< 1280 px) começa recolhido; o clique fixa e fica lembrado no navegador
  const [preferencia, setPreferencia] = useState<PreferenciaMenu>(null);
  const [largura, setLargura] = useState(LARGURA_MENU_AUTOMATICO);
  const [montado, setMontado] = useState(false);
  useEffect(() => {
    try { setPreferencia(lerPreferenciaMenu(localStorage.getItem(CHAVE_MENU_PORTAL))); } catch { /* sem armazenamento */ }
    setLargura(window.innerWidth);
    setMontado(true);
    const aoMudar = () => setLargura(window.innerWidth);
    window.addEventListener("resize", aoMudar);
    return () => window.removeEventListener("resize", aoMudar);
  }, []);
  const { recolhido } = estadoMenu({ preferencia, largura, hover: false });
  const alternarMenu = () => {
    const nova = preferenciaDoClique({ recolhido, expandidoPorHover: false });
    setPreferencia(nova);
    try { localStorage.setItem(CHAVE_MENU_PORTAL, nova); } catch { /* sem armazenamento */ }
  };
  useEffect(() => {
    if (!mais) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMais(false); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [mais]);

  return (
    <div className="min-h-screen flex flex-col bg-surface-page" style={{ ["--portal-cor" as any]: cor }}>
      <header className="sticky top-0 z-30 bg-white border-b border-surface-border pt-[var(--area-segura-topo)]" data-portal-cabecalho>
        <div className="h-[3px]" style={{ backgroundColor: cor }} aria-hidden />
        <div className="px-4 md:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {branding.logo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={branding.logo} alt="" className="h-9 w-auto max-w-[120px] object-contain shrink-0" />
            )}
            {/* Jornada 20/12 (iPhone): com o logo, o nome da empresa e "Portal do cliente · <cliente>" cortavam os dois
                ("Polar Cli...", "Portal do cl...") e o nome do cliente não aparecia. No celular, com o logo: o logo diz a
                empresa e a linha mostra o cliente inteiro (até 2 linhas); da tela média para cima, como antes */}
            <div className="min-w-0 leading-tight">
              <p className={cn("font-display font-semibold text-ink truncate", branding.logo && "hidden sm:block")} data-portal-empresa>{branding.empresaNome}</p>
              <p className={cn("text-xs text-ink-muted", branding.logo ? "line-clamp-2 break-words sm:line-clamp-none sm:truncate" : "truncate")} data-portal-cliente-linha>
                <span className={branding.logo ? "hidden sm:inline" : undefined}>Portal do cliente <span aria-hidden>·</span> </span><span data-portal-cliente>{clienteNome}</span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* PC2-15: quem está logado, também no celular (o primeiro nome), leva à Minha conta */}
            <Link href={ROTA_PERFIL_PORTAL} title={`${contatoNome} · ${TITULO_PERFIL}`} aria-current={ativo(ROTA_PERFIL_PORTAL) ? "page" : undefined} data-portal-perfil-link
              className={cn("flex min-h-[44px] items-center gap-2 rounded-lg px-1.5 py-1 -mx-1.5 transition-colors hover:bg-surface-page", ativo(ROTA_PERFIL_PORTAL) && "bg-acento-claro")}>
              <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-acento-claro text-acento text-xs font-semibold shrink-0" aria-hidden>{iniciais(contatoNome)}</span>
              <span className="text-sm text-ink max-w-[88px] md:max-w-[160px] truncate" data-portal-contato>
                <span className="md:hidden">{primeiroNome(contatoNome)}</span><span className="hidden md:inline">{contatoNome}</span>
              </span>
            </Link>
            <form action={portalLogout}>
              <button type="submit" className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink border border-surface-border bg-white hover:bg-surface-page h-11 min-w-[44px] justify-center px-3 sm:h-9 rounded-lg transition-colors" aria-label="Sair" title="Sair" data-portal-sair>
                <LogOut className="w-4 h-4" aria-hidden /> <span className="hidden sm:inline">Sair</span>
              </button>
            </form>
          </div>
        </div>
      </header>

      {/* Largura toda da tela (sem coluna central limitada): a tabela de equipamentos cabe em 1366 px sem rolar */}
      <div className="flex-1 w-full md:px-6 flex">
        {/* Navegação lateral (computador): recolhida, só os ícones (o nome no tooltip) */}
        <nav aria-label="Portal" data-nav-lateral data-menu-portal={recolhido ? "recolhido" : "aberto"}
          className={cn("hidden md:block shrink-0 py-4", montado && "transition-[width] duration-200 ease-in-out", recolhido ? "w-14 pr-3" : "w-52 pr-5")}>
          <div className="sticky top-20">
            <div className={cn("flex mb-1", recolhido ? "justify-center" : "justify-end")}>
              <button type="button" onClick={alternarMenu} data-alternar-menu-portal
                title={recolhido ? "Expandir menu" : "Recolher menu"} aria-label={recolhido ? "Expandir menu" : "Recolher menu"} aria-expanded={!recolhido}
                className="p-1.5 rounded-lg text-ink-muted hover:bg-white hover:text-ink transition-colors">
                {recolhido ? <PanelLeftOpen className="w-5 h-5" aria-hidden /> : <PanelLeftClose className="w-5 h-5" aria-hidden />}
              </button>
            </div>
            <ul className="space-y-0.5">
              {itens.map((i) => (
                <li key={i.href}>
                  <Link href={i.href} aria-current={ativo(i.href) ? "page" : undefined} title={recolhido ? i.label : undefined}
                    className={cn("flex items-center gap-2.5 h-10 rounded-lg text-sm transition-colors", recolhido ? "justify-center px-0" : "px-3",
                      ativo(i.href) ? "bg-acento-claro text-acento font-semibold" : "text-ink-muted hover:text-ink hover:bg-white")}>
                    <i.icone className="w-4 h-4 shrink-0" aria-hidden /><span className={recolhido ? "sr-only" : "truncate"}>{i.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </nav>

        <main className="flex-1 min-w-0 px-4 md:px-0 py-6 pb-28 md:pb-12 max-md:[&_select]:min-h-[44px] max-md:[&_input[type=search]]:min-h-[44px]">{children}</main>
      </div>

      {/* Barra inferior (celular) */}
      <nav aria-label="Portal" className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-surface-border flex justify-around z-30 pb-[var(--area-segura-baixo)]" data-nav-inferior>
        {naBarra.map((i) => (
          <Link key={i.href} href={i.href} aria-current={ativo(i.href) ? "page" : undefined}
            // min-w-0 + truncate: o rótulo nunca estoura a largura do celular
            className={cn("flex-1 min-w-0 flex flex-col items-center gap-0.5 pt-2 pb-1.5 px-0.5 text-[11px]", ativo(i.href) ? "font-semibold text-acento" : "text-ink-muted")}
            title={i.label} data-nav-portal>
            <i.icone className="w-5 h-5 shrink-0" aria-hidden /> <span className="max-w-full truncate">{i.curto ?? i.label}</span>
          </Link>
        ))}
        {noMais.length > 0 && (
          <button type="button" onClick={() => setMais(true)} aria-expanded={mais} aria-haspopup="dialog" data-nav-mais
            className={cn("flex-1 min-w-0 flex flex-col items-center gap-0.5 pt-2 pb-1.5 px-0.5 text-[11px]", noMais.some((i) => ativo(i.href)) ? "font-semibold text-acento" : "text-ink-muted")}>
            <MoreHorizontal className="w-5 h-5 shrink-0" aria-hidden /> <span className="max-w-full truncate">Mais</span>
          </button>
        )}
      </nav>

      {mais && (
        <div className={cn("md:hidden fixed inset-0", CAMADA.gaveta)} role="dialog" aria-modal="true" aria-label="Mais opções" data-nav-mais-aberto>
          <button type="button" className="absolute inset-0 bg-ink/40" aria-label="Fechar" onClick={() => setMais(false)} />
          <div className="absolute bottom-0 left-0 right-0 bg-white rounded-t-card border-t border-surface-border shadow-elevated pb-[var(--area-segura-baixo)]">
            <div className="flex items-center justify-between px-5 py-1 border-b border-surface-linha">
              <p className="text-sm font-semibold text-ink">Mais</p>
              <button type="button" onClick={() => setMais(false)} className="inline-flex h-11 w-11 items-center justify-center -mr-3 rounded-lg text-ink-muted hover:bg-surface-page" aria-label="Fechar"><X className="w-5 h-5" aria-hidden /></button>
            </div>
            <ul className="py-2">
              {noMais.map((i) => (
                <li key={i.href}>
                  <Link href={i.href} aria-current={ativo(i.href) ? "page" : undefined}
                    className={cn("flex items-center gap-3 px-5 h-12 text-sm", ativo(i.href) ? "text-acento font-semibold" : "text-ink")}>
                    <i.icone className="w-5 h-5 shrink-0 text-ink-muted" aria-hidden />{i.label}
                  </Link>
                </li>
              ))}
              {/* No celular, o Sair do topo é só o ícone: aqui ele tem nome */}
              <li className="mt-2 border-t border-surface-linha pt-2">
                <form action={portalLogout}>
                  <button type="submit" className="flex w-full items-center gap-3 px-5 h-12 text-sm text-ink" data-portal-sair-mais>
                    <LogOut className="w-5 h-5 shrink-0 text-ink-muted" aria-hidden />Sair
                  </button>
                </form>
              </li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
