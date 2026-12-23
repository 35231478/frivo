"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarClock, ChevronDown, Download, ExternalLink, Plus, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { Tabs } from "@/components/ui/tabs";
import { PedirRelatorio } from "@/components/ia/pedir-relatorio";
import { useFiltrosFavoritos } from "@/components/listagem/gaveta-filtros";
import { TELA_FAVORITOS_RELATORIOS } from "@/components/financeiro/estrela-relatorio";
import { relatoriosFavoritos, type GrupoRelatorios, type Relatorio } from "@/lib/financeiro/relatorios";
import { MSG_PERSONALIZADO, type LinhaPersonalizado } from "@/lib/financeiro/relatorios-personalizados";
import { ListaPersonalizados, NovoPersonalizadoModal } from "@/components/financeiro/relatorios-personalizados";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { Button } from "@/components/ui/button";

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
      <button type="button" onClick={() => alternar(r.id)} aria-pressed={favorito} data-favoritar-relatorio={r.id}
        aria-label={favorito ? `Tirar ${r.nome} dos favoritos` : `Marcar ${r.nome} como favorito`}
        title={favorito ? "Tirar dos favoritos" : "Favorito: fica na aba Favoritos"}
        className="p-1.5 -m-1 rounded-md text-ink-muted hover:text-ink hover:bg-surface-alt transition-colors shrink-0">
        {/* A mesma estrela dos filtros favoritos (gaveta Filtros) */}
        <Star className={cn("w-4 h-4", favorito && "fill-atencao text-atencao")} aria-hidden />
      </button>
    </li>
  );
}

/** O grupo que abre e fecha (fechado ao abrir a página, como no Conta Azul) */
function Grupo({ g, favoritos, alternar }: { g: GrupoRelatorios; favoritos: string[]; alternar: (id: string) => void }) {
  const [aberto, setAberto] = useState(false);
  const idLista = `grupo-relatorios-${g.id}`;
  return (
    <section className="rounded-card border border-surface-border bg-white" data-grupo-relatorios={g.id}>
      <h2>
        <button type="button" onClick={() => setAberto((a) => !a)} aria-expanded={aberto} aria-controls={idLista} data-abrir-grupo={g.id}
          className={cn("w-full flex items-center justify-between gap-3 px-4 py-4 text-left font-display text-base font-semibold text-ink hover:bg-surface-alt transition-colors",
            aberto ? "rounded-t-card" : "rounded-card")}>
          <span>{g.nome} <span className="ml-1 text-xs font-normal text-ink-subtle">{g.relatorios.length}</span></span>
          <ChevronDown className={cn("w-5 h-5 text-ink-muted transition-transform", aberto && "rotate-180")} />
        </button>
      </h2>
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
 * servidor). Personalizados (lacunas do Conta Azul, 22/12): os relatórios salvos com nome e filtros, da empresa.
 */
export function RelatoriosView({ grupos, agendador = false, personalizaveis = [], personalizados = [], abaInicial = "padrao" }: {
  grupos: GrupoRelatorios[]; agendador?: boolean; personalizaveis?: GrupoRelatorios[]; personalizados?: LinhaPersonalizado[]; abaInicial?: string;
}) {
  const { favoritos, alternar } = useFiltrosFavoritos(TELA_FAVORITOS);
  const { somenteLeitura } = usePermissoes();
  const [aba, setAba] = useState(abaInicial);
  const [novo, setNovo] = useState(false);
  const lista = relatoriosFavoritos(grupos, favoritos);
  const podeCriar = !somenteLeitura && personalizaveis.length > 0;
  return (
    <div className="space-y-4" data-pagina-relatorios>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">Relatórios</h1>
        <div className="flex flex-wrap items-center gap-2">
          {/* Como o do Conta Azul: o agendador manda os relatórios por e-mail numa frequência */}
          {agendador && (
            <Link href="/financeiro/agendador" className="btn-secondary inline-flex items-center gap-1.5 text-sm" data-abrir-agendador>
              <CalendarClock className="w-4 h-4" aria-hidden /> Agendador de relatórios
            </Link>
          )}
          {podeCriar && <Button onClick={() => setNovo(true)} data-novo-personalizado><Plus className="w-4 h-4" /> {MSG_PERSONALIZADO.novo}</Button>}
        </div>
      </div>
      <PedirRelatorio />
      <div className="bg-white rounded-card border border-surface-border px-2 sm:px-4 pb-4">
        <Tabs tabs={[{ id: "favoritos", label: "Favoritos", badge: lista.length }, { id: "padrao", label: "Padrão" }, { id: "personalizados", label: MSG_PERSONALIZADO.aba, badge: personalizados.length }]} active={aba} onChange={setAba}>
          {(ativa) => ativa === "personalizados" ? (
            <ListaPersonalizados linhas={personalizados} grupos={personalizaveis} somenteLeitura={somenteLeitura} />
          ) : ativa === "favoritos" ? (
            lista.length === 0 ? (
              <p className="px-2 py-10 text-center text-sm text-ink-muted" data-favoritos-vazio>
                Nenhum favorito ainda. Em Padrão, marque a estrela <Star className="inline w-4 h-4 -mt-0.5" aria-hidden /> de um relatório para ele aparecer aqui.
              </p>
            ) : (
              <ul className="mt-4 rounded-card border border-surface-border" data-lista-favoritos>
                {lista.map((r) => <LinhaRelatorio key={r.id} r={r} favorito alternar={alternar} />)}
              </ul>
            )
          ) : (
            <div className="mt-4 space-y-3" data-lista-padrao>
              {grupos.map((g) => <Grupo key={g.id} g={g} favoritos={favoritos} alternar={alternar} />)}
            </div>
          )}
        </Tabs>
      </div>
      {novo && <NovoPersonalizadoModal aberto onFechar={() => setNovo(false)} grupos={personalizaveis} />}
    </div>
  );
}
