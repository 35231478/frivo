"use client";

import Link from "next/link";
import { cn, formatarData } from "@/lib/utils";
import { PLANILHA } from "@/lib/planilha";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { percentualDosPontos, textoPercentual } from "@/lib/relatorios-operacional/formularios";
import type { LinhaFormulario } from "@/lib/relatorios-operacional/formularios-server";
import type { ListaDoNumero } from "@/lib/relatorios-operacional/servidor";

const pontos = (l: LinhaFormulario) => (l.pontos === null || l.maximo === null ? "—" : `${l.pontos.toLocaleString("pt-BR")} de ${l.maximo.toLocaleString("pt-BR")} (${textoPercentual(percentualDosPontos(l.pontos, l.maximo))})`);
const quando = (l: LinhaFormulario) => formatarData(l.em, "dd/MM/yyyy HH:mm");

/** A lista de formulários respondidos; com a pergunta escolhida, a coluna Resposta; na pontuação, os pontos */
export function TabelaFormularios({ lista, abreOs }: { lista: Extract<ListaDoNumero, { tipo: "formularios" }>; abreOs: boolean }) {
  const comResposta = lista.pergunta !== null, comPontos = lista.pontos !== null;
  // Abre a OS na aba Formulários, onde estão as respostas
  const href = (l: LinhaFormulario) => `/ordens/${l.osId}?aba=formularios`;
  return (
    <TabelaPro
      tela={comPontos ? "relatorio-lista-pontuados" : comResposta ? "relatorio-lista-respostas" : "relatorio-lista-formularios"}
      colunas={[
        { id: "os", titulo: "OS", largura: 130, obrigatoria: true },
        { id: "cliente", titulo: "Cliente", obrigatoria: true, classe: "truncate" },
        ...(comResposta ? [{ id: "resposta", titulo: "Resposta", largura: 260, classe: "truncate" }] : [{ id: "formulario", titulo: "Formulário", largura: 240, classe: "truncate" }]),
        { id: "equipamento", titulo: "Equipamento", largura: 230, classe: "truncate" },
        { id: "colaborador", titulo: "Colaborador", largura: 180, classe: "truncate" },
        { id: "data", titulo: "Data", largura: 150 },
        ...(comPontos ? [{ id: "pontos", titulo: "Pontos", largura: 170, alinhar: "direita" as const }] : []),
      ]}
      linhas={lista.linhas.map((l) => ({
        id: l.id, href: abreOs ? href(l) : undefined, atributos: { "data-formulario": l.id },
        titulos: { cliente: l.cliente, formulario: l.formulario, resposta: l.resposta ?? undefined, equipamento: l.equipamento ?? undefined, colaborador: l.colaborador ?? undefined },
        celulas: {
          os: <span className={cn(PLANILHA.codigo, abreOs && "text-acento")}>{l.numero}</span>,
          cliente: <span className={PLANILHA.nome}>{l.cliente}</span>,
          formulario: <span className={PLANILHA.apagado}>{l.formulario}</span>,
          resposta: <span className="text-ink">{l.resposta}</span>,
          equipamento: <span className={PLANILHA.apagado}>{l.equipamento ?? "—"}</span>,
          colaborador: <span className={PLANILHA.apagado}>{l.colaborador ?? "—"}</span>,
          data: <span className={cn(PLANILHA.data, "whitespace-nowrap")}>{quando(l)}</span>,
          pontos: <span className="tabular-nums whitespace-nowrap">{pontos(l)}</span>,
        },
      }))}
      cartoes={
        <div className="p-3 grid grid-cols-1 gap-2">
          {lista.linhas.map((l) => {
            const corpo = (
              <>
                <span className="flex items-center justify-between gap-2">
                  <span className={cn("font-display font-semibold tabular-nums", abreOs && "text-acento")}>{l.numero}</span>
                  <span className="text-xs text-ink-muted tabular-nums">{quando(l)}</span>
                </span>
                <span className="block text-sm font-medium text-ink truncate mt-0.5">{l.cliente}</span>
                <span className={cn("block text-sm break-words", comResposta ? "text-ink" : "text-ink-muted")}>{comResposta ? l.resposta : l.formulario}</span>
                <span className="block text-xs text-ink-muted truncate mt-1">{[l.equipamento, l.colaborador].filter(Boolean).join(" · ")}</span>
                {comPontos && <span className="block text-xs text-ink tabular-nums mt-1">{pontos(l)}</span>}
              </>
            );
            return abreOs ? <Link key={l.id} href={href(l)} prefetch={false} className="card block p-3 hover:border-acento" data-cartao-formulario={l.id}>{corpo}</Link>
              : <div key={l.id} className="card p-3" data-cartao-formulario={l.id}>{corpo}</div>;
          })}
        </div>
      }
    />
  );
}
