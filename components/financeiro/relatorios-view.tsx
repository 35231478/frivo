"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarClock, ChevronDown, Download, ExternalLink, Plus, Settings, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { Tabs } from "@/components/ui/tabs";
import { PedirRelatorio } from "@/components/ia/pedir-relatorio";
import { useFiltrosFavoritos } from "@/components/listagem/gaveta-filtros";
import { TELA_FAVORITOS_RELATORIOS } from "@/components/financeiro/estrela-relatorio";
import { relatoriosFavoritos, type GrupoRelatorios, type Relatorio } from "@/lib/financeiro/relatorios";
import { chavePersonalizado, MSG_PERSONALIZADO, type LinhaPersonalizado } from "@/lib/financeiro/relatorios-personalizados";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { URL_NOVO_PERSONALIZADO } from "@/lib/relatorios/tipos-personalizado";
import { EstrelaDaLista } from "@/components/financeiro/estrela-da-lista";
import { ListaPersonalizados } from "@/components/financeiro/relatorios-personalizados";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { PrimeiraVez } from "@/components/ui/sem-dado";
import { ItemMenu } from "@/components/ui/menu-acoes";
import { MenuTopoCelular } from "@/components/ui/menu-topo-celular";

/** A chave dos favoritos desta página (a mesma da estrela dentro de cada relatório) */
const TELA_FAVORITOS = TELA_FAVORITOS_RELATORIOS;

/** O nome do relatório como link: a tela no lugar, a impressão numa aba nova ou o PDF baixado */
function LinkRelatorio({ r }: { r: Relatorio }) {
  const classe = "font-medium text-ink hover:text-acento hover:underline underline-offset-2 inline-flex items-center gap-1.5";
  if (r.modo === "baixar") {
    return <a href={r.href} download className={classe} data-abrir-relatorio={r.id}>{r.nome} <Download className="w-3.5 h-3.5 text-ink-subtle" aria-label="(baixa o PDF)" /></a>;
  }
  if (r.modo === "aba") {
    return <a href={r.href} target="_blank" rel="noopener" className={classe} data-abrir-relatorio={r.id}>{r.nome} <ExternalLink className="w-3.5 h-3.5 text-ink-subtle" aria-label="(abre numa aba nova)" /></a>;
  }
  return <Link href={r.href} className={classe} data-abrir-relatorio={r.id}>{r.nome}</Link>;
}

/** Uma linha: o nome (link), a linha do que mostra e a estrela */
function LinhaRelatorio({ r, favorito, alternar }: { r: Relatorio; favorito: boolean; alternar: (id: string) => void }) {
  return (
    <li className="flex items-start gap-3 px-4 py-3 border-t border-surface-border first:border-t-0" data-relatorio={r.id}>
      <div className="min-w-0 flex-1">
        <LinkRelatorio r={r} />
        <p className="text-sm text-ink-muted mt-0.5">{r.descricao}</p>
      </div>
      <EstrelaDaLista id={r.id} nome={r.nome} favorito={favorito} alternar={alternar} />
    </li>
  );
}

/** A tela que configura as linhas do grupo: o selo "Configurável" e a engrenagem, para quem pode configurar */
const CONFIGURAR: Record<string, string> = { dre: "/financeiro/relatorios/dre/configurar", "visao-caixa": "/financeiro/relatorios/visao-de-caixa/configurar" };

/** O grupo que abre e fecha (na aba Padrão, fechado ao abrir a página, como no Conta Azul; nos Favoritos, aberto) */
function Grupo({ g, favoritos, alternar, abre = false, configurar }: { g: GrupoRelatorios; favoritos: string[]; alternar: (id: string) => void; abre?: boolean; configurar?: string | null }) {
  const [aberto, setAberto] = useState(abre);
  const idLista = `grupo-relatorios-${g.id}`;
  return (
    <section className="rounded-card border border-surface-border bg-white" data-grupo-relatorios={g.id}>
      {/* A engrenagem antes da seta, e as setas de todos os grupos na mesma linha, na ponta direita (como no Conta Azul) */}
      <div className="relative">
        <h2>
          <button type="button" onClick={() => setAberto((a) => !a)} aria-expanded={aberto} aria-controls={idLista} data-abrir-grupo={g.id}
            className={cn("w-full flex items-center justify-between gap-3 px-4 py-4 text-left font-display text-base font-semibold text-ink hover:bg-surface-alt transition-colors",
              aberto ? "rounded-t-card" : "rounded-card")}>
            <span className={cn("flex items-center gap-2 flex-wrap", configurar && "pr-10")}>{g.nome}{configurar && <span className="rounded-full bg-surface-alt px-2 py-0.5 text-xs font-normal font-sans text-ink-muted" data-selo-configuravel>Configurável</span>}</span>
            <ChevronDown className={cn("w-5 h-5 shrink-0 text-ink-muted transition-transform", aberto && "rotate-180")} />
          </button>
        </h2>
        {configurar && (
          <Link href={configurar} prefetch={false} aria-label={`Configurar ${g.nome}`} title={`Configurar ${g.nome}`} data-configurar-grupo={g.id}
            className="absolute right-11 top-1/2 -translate-y-1/2 p-2 rounded-md text-ink-muted hover:text-ink hover:bg-surface-alt"><Settings className="w-5 h-5" aria-hidden /></Link>
        )}
      </div>
      {aberto && (
        <ul id={idLista} className="border-t border-surface-border">
          {g.relatorios.map((r) => <LinhaRelatorio key={r.id} r={r} favorito={favoritos.includes(r.id)} alternar={alternar} />)}
        </ul>
      )}
    </section>
  );
}

/**
 * Relatórios (docs/financeiro/relatorios.md): as abas Favoritos, Padrão e Personalizados do Conta Azul. Padrão tem
 * os grupos que abrem e fecham; a estrela guarda o relatório na aba Favoritos (para a pessoa, no navegador e no
 * servidor). Personalizados (lacunas do Conta Azul, 22/12): os relatórios salvos com nome e filtros, da empresa; o
 * "Salvar filtros" fica ao lado do título de cada relatório aberto.
 */
export function RelatoriosView({ grupos, agendador = false, personalizados = [], abaInicial = "padrao", novo = false, configura = false }: {
  grupos: GrupoRelatorios[]; agendador?: boolean;
  /** Pode montar um relatório personalizado e configurar as linhas da DRE e da Visão de caixa */
  novo?: boolean; configura?: boolean; personalizados?: LinhaPersonalizado[]; abaInicial?: string;
}) {
  const { favoritos, alternar } = useFiltrosFavoritos(TELA_FAVORITOS);
  const { somenteLeitura } = usePermissoes();
  const [aba, setAba] = useState(abaInicial);
  // Os favoritos nos grupos deles, com os personalizados da empresa no fim
  const marcados = new Set(relatoriosFavoritos(grupos, favoritos).map((r) => r.id));
  const doGrupo = grupos.map((g) => ({ ...g, relatorios: g.relatorios.filter((r) => marcados.has(r.id)) })).filter((g) => g.relatorios.length);
  const personalizadosMarcados = personalizados.filter((l) => favoritos.includes(chavePersonalizado(l.id)))
    .map((l): Relatorio => ({ id: chavePersonalizado(l.id), nome: l.nome, descricao: `${l.relatorioNome} · ${l.resumo}`, href: l.href, modo: "pagina" }));
  const lista = personalizadosMarcados.length ? [...doGrupo, { id: "personalizados", nome: MSG_PERSONALIZADO.aba, relatorios: personalizadosMarcados }] : doGrupo;
  return (
    <div className="space-y-4" data-pagina-relatorios>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">Relatórios</h1>
        <div className="flex flex-wrap items-center gap-2" data-botoes-topo>
        {novo && (
          <LinkSePode href={URL_NOVO_PERSONALIZADO} semAcesso={null} className="btn-primary inline-flex items-center gap-1.5 text-sm" data-novo-personalizado>
            <Plus className="w-4 h-4" aria-hidden /> <span>Novo<span className="max-md:sr-only"> relatório personalizado</span></span>
          </LinkSePode>
        )}
        {/* Como o do Conta Azul: o agendador manda os relatórios por e-mail numa frequência */}
        {agendador && (
          <Link href="/financeiro/agendador" className="btn-secondary inline-flex items-center gap-1.5 text-sm max-md:hidden" data-abrir-agendador>
            <CalendarClock className="w-4 h-4" aria-hidden /> Agendador de relatórios
          </Link>
        )}
        {agendador && (
          <MenuTopoCelular>
            {(fechar) => <ItemMenu id="agendador" icone={CalendarClock} href="/financeiro/agendador" onClick={fechar}>Agendador de relatórios</ItemMenu>}
          </MenuTopoCelular>
        )}
        </div>
      </div>
      <PedirRelatorio />
      <div className="bg-white rounded-card border border-surface-border px-2 sm:px-4 pb-4">
        <Tabs tabs={[{ id: "favoritos", label: "Favoritos" }, { id: "padrao", label: "Padrão" }, { id: "personalizados", label: MSG_PERSONALIZADO.aba }]} active={aba} onChange={setAba}>
          {(ativa) => ativa === "personalizados" ? (
            <ListaPersonalizados linhas={personalizados} somenteLeitura={somenteLeitura} favoritos={favoritos} alternar={alternar} />
          ) : ativa === "favoritos" ? (
            lista.length === 0 ? (
              <PrimeiraVez icone={Star} frase="Nenhum relatório favorito." texto="A estrela ao lado do relatório, na aba Padrão, traz ele para cá."
                acao={<button type="button" onClick={() => setAba("padrao")} className="btn-secondary">Ver relatórios</button>} data-favoritos-vazio />
            ) : (
              <div className="mt-4 space-y-3" data-lista-favoritos>
                {lista.map((g) => <Grupo key={g.id} g={g} favoritos={favoritos} alternar={alternar} abre />)}
              </div>
            )
          ) : (
            <div className="mt-4 space-y-3" data-lista-padrao>
              {grupos.map((g) => <Grupo key={g.id} g={g} favoritos={favoritos} alternar={alternar} configurar={configura ? CONFIGURAR[g.id] : null} />)}
            </div>
          )}
        </Tabs>
      </div>
    </div>
  );
}
