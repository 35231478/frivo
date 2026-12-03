"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { portalLogout } from "@/app/(portal)/portal/actions";
import { LayoutDashboard, Headset, Snowflake, FileText, Wallet, CalendarDays, LogOut, FileSignature, HardHat, MoreHorizontal, X } from "lucide-react";
import { acento } from "@/lib/ui/tokens";
import { CAMADA } from "@/lib/ui/camadas";

interface Branding { empresaNome: string; logo: string | null; cor: string }
interface Props {
  contatoNome: string;
  clienteNome: string;
  branding: Branding;
  permissoes: Record<string, boolean>;
  /** PC-2: o contato é o comprador (permissão ou "Contato de compras") e o cliente exige o pedido de compra */
  pedidoCompra?: boolean;
  /** O-5 (PR B): o contato vê obras no portal */
  obras?: boolean;
  /** Loja de Módulos: os módulos da empresa (lib/portal/modulos-server). Sem o mapa, tudo ligado */
  modulos?: Partial<Record<string, boolean>>;
  children: React.ReactNode;
}

type Perms = Record<string, boolean>;
// `modulo`: o item some com o módulo da empresa desligado (Loja de Módulos)
const ITENS: { href: string; label: string; curto?: string; icone: typeof LayoutDashboard; modulo?: string; perm: (p: Perms, extra: { pedidoCompra: boolean; obras: boolean }) => boolean }[] = [
  { href: "/portal/dashboard", label: "Início", icone: LayoutDashboard, perm: () => true },
  { href: "/portal/chamados", label: "Chamados", icone: Headset, perm: (p) => !!(p?.verOS || p?.abrirChamados) },
  { href: "/portal/equipamentos", label: "Equipamentos", curto: "Equip.", icone: Snowflake, modulo: "equipamentos", perm: (p) => !!p?.verEquipamentos },
  { href: "/portal/agenda", label: "Agenda", icone: CalendarDays, perm: (p) => !!p?.verOS },
  { href: "/portal/documentos", label: "Documentos", curto: "Docs", icone: FileText, perm: (p) => !!p?.verDocumentos },
  // "Faturas" (rótulo leigo — C1): é aqui que o boleto e a fatura do mês se entregam sozinhos
  { href: "/portal/financeiro", label: "Faturas", icone: Wallet, modulo: "financeiro", perm: (p) => !!p?.verFinanceiro },
  // O-5 (PR B): as obras do cliente (Ver histórico de OS, o módulo Projetos e ao menos uma obra visível)
  { href: "/portal/obras", label: "Obras", icone: HardHat, perm: (_, e) => e.obras },
  // PC-2: no portal o nome é o do cliente, "Pedido de compra"
  { href: "/portal/pedidos-compra", label: "Pedido de compra", curto: "Pedido", icone: FileSignature, perm: (_, e) => e.pedidoCompra },
];

/** Na barra inferior do celular cabem 5: com mais itens, 4 ficam à vista e o resto vai para "Mais" */
const NA_BARRA = 5;

const iniciais = (nome: string) => nome.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "?";

/**
 * O ESQUELETO DO PORTAL (todas as telas): cabeçalho branco com o logo e o nome da EMPRESA prestadora (a cor configurada
 * no portal vira só um filete fino no topo; sem cor, o petróleo do Frivo), o cliente e quem está logado; navegação
 * LATERAL no computador e BARRA INFERIOR no celular (até 5 itens; com mais, "Mais" abre o resto). Item ativo no acento.
 */
export function PortalShell({ contatoNome, clienteNome, branding, permissoes, pedidoCompra = false, obras = false, modulos = {}, children }: Props) {
  const pathname = usePathname() ?? "";
  // Portal desligado: nenhuma seção (o layout mostra a mensagem); módulo desligado: a seção dele some
  const itens = modulos.portal === false ? [] : ITENS.filter((i) => (!i.modulo || modulos[i.modulo] !== false) && i.perm(permissoes ?? {}, { pedidoCompra, obras }));
  const cor = branding.cor || acento.DEFAULT;
  const ativo = (href: string) => pathname === href || pathname.startsWith(href + "/");
  const naBarra = itens.length <= NA_BARRA ? itens : itens.slice(0, NA_BARRA - 1);
  const noMais = itens.length <= NA_BARRA ? [] : itens.slice(NA_BARRA - 1);
  const [mais, setMais] = useState(false);
  useEffect(() => { setMais(false); }, [pathname]);
  useEffect(() => {
    if (!mais) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMais(false); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [mais]);

  return (
    <div className="min-h-screen flex flex-col bg-surface-page" style={{ ["--portal-cor" as any]: cor }}>
      <header className="sticky top-0 z-30 bg-white border-b border-surface-border" data-portal-cabecalho>
        <div className="h-[3px]" style={{ backgroundColor: cor }} aria-hidden />
        <div className="max-w-7xl mx-auto px-4 md:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {branding.logo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={branding.logo} alt="" className="h-9 w-auto max-w-[120px] object-contain shrink-0" />
            )}
            <div className="min-w-0 leading-tight">
              <p className="font-display font-semibold text-ink truncate" data-portal-empresa>{branding.empresaNome}</p>
              <p className="text-xs text-ink-muted truncate">Portal do cliente <span aria-hidden>·</span> <span data-portal-cliente>{clienteNome}</span></p>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden md:flex items-center gap-2" title={contatoNome}>
              <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-acento-claro text-acento text-xs font-semibold" aria-hidden>{iniciais(contatoNome)}</span>
              <span className="text-sm text-ink max-w-[160px] truncate">{contatoNome}</span>
            </div>
            <form action={portalLogout}>
              <button type="submit" className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink border border-surface-border bg-white hover:bg-surface-page h-9 px-3 rounded-lg transition-colors" data-portal-sair>
                <LogOut className="w-4 h-4" aria-hidden /> <span className="hidden sm:inline">Sair</span>
              </button>
            </form>
          </div>
        </div>
      </header>

      <div className="flex-1 w-full max-w-7xl mx-auto md:px-6 flex">
        {/* Navegação lateral (computador) */}
        <nav aria-label="Portal" className="hidden md:block w-52 shrink-0 py-6 pr-5" data-nav-lateral>
          <ul className="sticky top-24 space-y-0.5">
            {itens.map((i) => (
              <li key={i.href}>
                <Link href={i.href} aria-current={ativo(i.href) ? "page" : undefined}
                  className={cn("flex items-center gap-2.5 h-10 px-3 rounded-lg text-sm transition-colors",
                    ativo(i.href) ? "bg-acento-claro text-acento font-semibold" : "text-ink-muted hover:text-ink hover:bg-white")}>
                  <i.icone className="w-4 h-4 shrink-0" aria-hidden />{i.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <main className="flex-1 min-w-0 px-4 md:px-0 py-6 pb-28 md:pb-12">{children}</main>
      </div>

      {/* Barra inferior (celular) */}
      <nav aria-label="Portal" className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-surface-border flex justify-around z-30 pb-[env(safe-area-inset-bottom)]" data-nav-inferior>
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
          <div className="absolute bottom-0 left-0 right-0 bg-white rounded-t-card border-t border-surface-border shadow-elevated pb-[env(safe-area-inset-bottom)]">
            <div className="flex items-center justify-between px-5 py-3 border-b border-surface-linha">
              <p className="text-sm font-semibold text-ink">Mais</p>
              <button type="button" onClick={() => setMais(false)} className="p-1.5 -mr-1.5 rounded-lg text-ink-muted hover:bg-surface-page" aria-label="Fechar"><X className="w-4 h-4" aria-hidden /></button>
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
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
