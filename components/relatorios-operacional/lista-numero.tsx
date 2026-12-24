"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { PLANILHA } from "@/lib/planilha";
import { um, type ParamsUrl } from "@/lib/listagem";
import { StatusPill } from "@/components/ui/status-pill";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { PaginacaoUrl } from "@/components/listagem/lista-url";
import { TabelaCumprimento } from "@/components/prazos/tabela-cumprimento";
import { medidos, textoDaContagem } from "@/lib/prazos/cumprimento";
import { ABAS, hrefAba, textoHorasMin, textoMedia, type AbaRelatorio, type ListaRelatorio } from "@/lib/relatorios-operacional/abas";
import { ROTULO_SITUACAO_RELATORIO, type SituacaoRelatorio } from "@/lib/relatorios-operacional/atividades";
import { textoKm } from "@/lib/veiculos/hodometro";
import type { LinhaAtividadeRelatorio, ListaDoNumero } from "@/lib/relatorios-operacional/servidor";
import { percentualDosPontos, textoPercentual } from "@/lib/relatorios-operacional/formularios";
import { ItemAvaliacao } from "./aba-avaliacoes";
import { SemResultado } from "@/components/ui/sem-dado";
import { TabelaFormularios } from "./tabela-formularios";
import { TabelaCustos, TabelaDespesas, TabelaPmoc, TabelaRetornos, TabelaUsos, TabelaVeiculos } from "./tabelas-lista-frota";
import { TabelaOrcamentos, TabelaOrdens } from "./tabelas-lista";

const TOM: Record<SituacaoRelatorio, "previsto" | "acento" | "deslocamento" | "atencao" | "ok" | "atrasado"> = {
  PENDENTE: "previsto", AGENDADA: "acento", EM_DESLOCAMENTO: "deslocamento", EM_ANDAMENTO: "atencao", PAUSADA: "atencao", IMPEDIDA: "atrasado", CONCLUIDA: "ok", CANCELADA: "previsto",
};
const quando = (l: LinhaAtividadeRelatorio) => (!l.quando ? "Sem data" : formatarData(l.quando, l.semHora ? "dd/MM/yyyy" : "dd/MM/yyyy HH:mm"));

const NOMES: Record<ListaDoNumero["tipo"], [string, string]> = {
  atividades: ["atividade", "atividades"], avaliacoes: ["avaliação", "avaliações"], formularios: ["formulário", "formulários"], ordens: ["OS", "OS"], orcamentos: ["orçamento", "orçamentos"], prazos: ["OS", "OS"],
  veiculos: ["veículo", "veículos"], usos: ["dia de uso", "dias de uso"], custos: ["lançamento", "lançamentos"], despesas: ["despesa", "despesas"], pmoc: ["manutenção", "manutenções"], retornos: ["retorno", "retornos"], garantias: ["OS", "OS"],
};
const quantos = ({ tipo, total }: ListaDoNumero) => `${total.toLocaleString("pt-BR")} ${NOMES[tipo][total === 1 ? 0 : 1]}`;

/** O que vem depois do total: a média, os pontos, os valores ou a conta dos prazos da própria lista */
function detalheDoResumo(l: ListaDoNumero, qual: ListaRelatorio): string[] {
  if (l.tipo === "avaliacoes") return l.media === null ? [] : [`média ${textoMedia(l.media)}`];
  if (l.tipo === "formularios") return l.pontos === null || l.maximo === null ? [] : [`${l.pontos.toLocaleString("pt-BR")} de ${l.maximo.toLocaleString("pt-BR")} pontos`, textoPercentual(percentualDosPontos(l.pontos, l.maximo))];
  if (l.tipo === "atividades") return l.horas === null ? [] : [textoHorasMin(l.horas)];
  if (l.tipo === "orcamentos") return [qual === "orc-produtos" ? `${formatarMoeda(l.valores.produtos)} em produtos` : qual === "orc-servicos" ? `${formatarMoeda(l.valores.servicos)} em serviços` : qual === "orc-despesas" ? `${formatarMoeda(l.valores.despesas)} em despesas` : formatarMoeda(l.valores.total)];
  if (l.tipo === "usos") return [...(l.horas > 0 ? [`${textoHorasMin(l.horas)} de deslocamento`] : []), ...(l.km != null ? [`${textoKm(l.km)} rodados`] : [])];
  if (l.tipo === "despesas" || l.tipo === "custos") return [formatarMoeda(l.valor)];
  return l.tipo === "prazos" && medidos(l.resumo[l.prazo ?? "geral"]) > 0 ? [textoDaContagem(l.resumo[l.prazo ?? "geral"])] : [];
}

/** A lista que formou o número: o total do alto é o número clicado; cada linha abre a OS */
export function ListaNumero({ aba, sp, qual, titulo, lista, porPagina, abreOs }: { aba: AbaRelatorio; sp: ParamsUrl; qual: ListaRelatorio; titulo: string; lista: ListaDoNumero; porPagina: number; abreOs: boolean }) {
  const { total, pagina } = lista;
  const resumo = [quantos(lista), ...detalheDoResumo(lista, qual)].join(" · ");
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
        {total === 0 ? <SemResultado periodo frase="Nenhum dado no período." />
          : lista.tipo === "avaliacoes" ? <div className="divide-y divide-surface-linha">{lista.linhas.map((l) => <ItemAvaliacao key={l.osId} l={l} abreOs={abreOs} />)}</div>
            : lista.tipo === "formularios" ? <TabelaFormularios lista={lista} abreOs={abreOs} />
              : lista.tipo === "ordens" ? <TabelaOrdens linhas={lista.linhas} abreOs={abreOs} />
                : lista.tipo === "orcamentos" ? <TabelaOrcamentos linhas={lista.linhas} />
                  : lista.tipo === "prazos" ? <TabelaCumprimento linhas={lista.linhas} abreOs={abreOs} />
                    : lista.tipo === "veiculos" ? <TabelaVeiculos linhas={lista.linhas} />
                      : lista.tipo === "usos" ? <TabelaUsos linhas={lista.linhas} />
                        : lista.tipo === "custos" ? <TabelaCustos linhas={lista.linhas} />
                        : lista.tipo === "despesas" ? <TabelaDespesas linhas={lista.linhas} />
                          : lista.tipo === "pmoc" ? <TabelaPmoc linhas={lista.linhas} abreOs={abreOs} />
                            : lista.tipo === "retornos" || lista.tipo === "garantias" ? <TabelaRetornos linhas={lista.linhas} abreOs={abreOs} porEquipamento={lista.tipo === "retornos"} /> : (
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
            <PaginacaoUrl total={total} pagina={pagina} porPagina={porPagina} rotulo={NOMES[lista.tipo][1]} estilo="field" padrao={porPagina} />
          </div>
        )}
      </div>
    </div>
  );
}
