"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cn, formatarData } from "@/lib/utils";
import { PLANILHA } from "@/lib/planilha";
import { um, type ParamsUrl } from "@/lib/listagem";
import { StatusPill } from "@/components/ui/status-pill";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { PaginacaoUrl } from "@/components/listagem/lista-url";
import { avaliacoesTexto } from "@/lib/clientes/satisfacao";
import { ABAS, hrefAba, textoHorasMin, textoMedia, type AbaRelatorio } from "@/lib/relatorios-operacional/abas";
import { ROTULO_SITUACAO_RELATORIO, type SituacaoRelatorio } from "@/lib/relatorios-operacional/atividades";
import type { LinhaAtividadeRelatorio, ListaDoNumero } from "@/lib/relatorios-operacional/servidor";
import { percentualDosPontos, textoPercentual } from "@/lib/relatorios-operacional/formularios";
import { ItemAvaliacao } from "./aba-avaliacoes";
import { TabelaFormularios } from "./tabela-formularios";

const TOM: Record<SituacaoRelatorio, "previsto" | "acento" | "deslocamento" | "atencao" | "ok" | "atrasado"> = {
  PENDENTE: "previsto", AGENDADA: "acento", EM_DESLOCAMENTO: "deslocamento", EM_ANDAMENTO: "atencao", PAUSADA: "atencao", IMPEDIDA: "atrasado", CONCLUIDA: "ok", CANCELADA: "previsto",
};
const quando = (l: LinhaAtividadeRelatorio) => (!l.quando ? "Sem data" : formatarData(l.quando, l.semHora ? "dd/MM/yyyy" : "dd/MM/yyyy HH:mm"));

/** A lista que formou o número: o total do alto é o número clicado; cada linha abre a OS */
export function ListaNumero({ aba, sp, titulo, lista, porPagina, abreOs }: { aba: AbaRelatorio; sp: ParamsUrl; titulo: string; lista: ListaDoNumero; porPagina: number; abreOs: boolean }) {
  const { total, pagina } = lista;
  const resumo = lista.tipo === "avaliacoes"
    ? `${avaliacoesTexto(total)}${lista.media === null ? "" : ` · média ${textoMedia(lista.media)}`}`
    : lista.tipo === "formularios"
      ? `${total.toLocaleString("pt-BR")} ${total === 1 ? "formulário" : "formulários"}${lista.pontos === null || lista.maximo === null ? "" : ` · ${lista.pontos.toLocaleString("pt-BR")} de ${lista.maximo.toLocaleString("pt-BR")} pontos · ${textoPercentual(percentualDosPontos(lista.pontos, lista.maximo))}`}`
    : `${total.toLocaleString("pt-BR")} ${total === 1 ? "atividade" : "atividades"}${lista.horas === null ? "" : ` · ${textoHorasMin(lista.horas)}`}`;
  return (
    <div className="space-y-3" data-lista-numero>
      <div>
        <Link href={hrefAba(aba, sp, aba === "formularios" ? um(sp.form) : null)} className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink" data-voltar-aba>
          <ArrowLeft className="w-4 h-4" aria-hidden /> {ABAS.find((a) => a.id === aba)!.label}
        </Link>
        <h2 className="text-base font-semibold text-ink mt-1" data-titulo-lista>{titulo}</h2>
        <p className="text-sm text-ink-muted tabular-nums" data-resumo-lista data-total={total}>{resumo}</p>
      </div>
      <div className="card overflow-hidden">
        {total === 0 ? <p className="py-12 text-center text-sm text-ink-muted" data-lista-vazia>Nenhum dado no período.</p>
          : lista.tipo === "avaliacoes" ? <div className="divide-y divide-surface-linha">{lista.linhas.map((l) => <ItemAvaliacao key={l.osId} l={l} abreOs={abreOs} />)}</div>
            : lista.tipo === "formularios" ? <TabelaFormularios lista={lista} abreOs={abreOs} /> : (
              <TabelaPro
                tela="relatorio-lista-atividades"
                colunas={[
                  { id: "os", titulo: "OS", largura: 130, obrigatoria: true },
                  { id: "cliente", titulo: "Cliente", obrigatoria: true, classe: "truncate" },
                  { id: "local", titulo: "Local", largura: 170, classe: "truncate" },
                  { id: "atividade", titulo: "Atividade", largura: 200, classe: "truncate" },
                  { id: "tipo", titulo: "Tipo de OS", largura: 150, classe: "truncate" },
                  { id: "colaboradores", titulo: "Colaboradores", largura: 190, classe: "truncate" },
                  { id: "situacao", titulo: "Situação", largura: 140 },
                  { id: "data", titulo: "Data", largura: 140 },
                  { id: "tempo", titulo: "Tempo", largura: 100, alinhar: "direita" },
                ]}
                linhas={lista.linhas.map((l) => ({
                  id: l.id, href: abreOs ? `/ordens/${l.osId}` : undefined, atributos: { "data-atividade": l.id },
                  titulos: { cliente: l.cliente, local: l.local ?? undefined, atividade: l.titulo, tipo: l.tipo ?? undefined, colaboradores: l.colaboradores.join(", ") || undefined },
                  celulas: {
                    os: <span className={cn(PLANILHA.codigo, abreOs && "text-acento")}>{l.numero}</span>,
                    cliente: <span className={PLANILHA.nome}>{l.cliente}</span>,
                    local: <span className={PLANILHA.apagado}>{l.local ?? "—"}</span>,
                    atividade: <span className={PLANILHA.apagado}>{l.titulo}</span>,
                    tipo: <span className={PLANILHA.apagado}>{l.tipo ?? "—"}</span>,
                    colaboradores: <span className={PLANILHA.apagado}>{l.colaboradores.join(", ") || "—"}</span>,
                    situacao: <StatusPill tom={TOM[l.situacao]} tamanho="sm">{ROTULO_SITUACAO_RELATORIO[l.situacao]}</StatusPill>,
                    data: <span className={cn(PLANILHA.data, "whitespace-nowrap")}>{quando(l)}</span>,
                    tempo: <span className={cn("tabular-nums", PLANILHA.apagado)}>{l.horas === null ? "—" : textoHorasMin(l.horas)}</span>,
                  },
                }))}
                cartoes={
                  <div className="p-3 grid grid-cols-1 gap-2">
                    {lista.linhas.map((l) => {
                      const corpo = (
                        <>
                          <span className="flex items-center justify-between gap-2">
                            <span className={cn("font-display font-semibold tabular-nums", abreOs && "text-acento")}>{l.numero}</span>
                            <StatusPill tom={TOM[l.situacao]} tamanho="sm">{ROTULO_SITUACAO_RELATORIO[l.situacao]}</StatusPill>
                          </span>
                          <span className="block text-sm font-medium text-ink truncate mt-0.5">{l.cliente}</span>
                          <span className="block text-xs text-ink-muted truncate">{[l.local, l.tipo ?? l.titulo].filter(Boolean).join(" · ")}</span>
                          <span className="flex justify-between gap-2 text-xs text-ink-muted mt-1.5"><span className="truncate">{l.colaboradores.join(", ") || "Sem colaborador"}</span><span className="tabular-nums whitespace-nowrap">{quando(l)}{l.horas !== null && ` · ${textoHorasMin(l.horas)}`}</span></span>
                        </>
                      );
                      return abreOs ? <Link key={l.id} href={`/ordens/${l.osId}`} prefetch={false} className="card block p-3 hover:border-acento" data-cartao-atividade={l.id}>{corpo}</Link>
                        : <div key={l.id} className="card p-3" data-cartao-atividade={l.id}>{corpo}</div>;
                    })}
                  </div>
                }
              />
            )}
        {total > 0 && (
          <div className="px-4 sm:px-5 py-3 border-t border-surface-border">
            <PaginacaoUrl total={total} pagina={pagina} porPagina={porPagina} rotulo={lista.tipo === "avaliacoes" ? "avaliações" : lista.tipo === "formularios" ? "formulários" : "atividades"} estilo="field" padrao={porPagina} />
          </div>
        )}
      </div>
    </div>
  );
}
