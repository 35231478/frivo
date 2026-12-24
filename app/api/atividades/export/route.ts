import { NextRequest } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { chaveHojeBR } from "@/lib/fuso";
import { formatarData } from "@/lib/utils";
import { protegerFormula } from "@/lib/exportacao/formula";
import { atividadesParaPlanilha } from "@/lib/atividades/lista-server";
import { ROTULO_SITUACAO_ATIVIDADE, textoAgendamento, type SituacaoAtividadeLista } from "@/lib/atividades/lista";
import { registrarExportacao } from "@/lib/auditoria/trilha-server";
import { corpoDoTexto } from "@/lib/pdf/fluxo";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

function csvCampo(v: string | null | undefined): string {
  // Texto que começa com = + - @ sai com apóstrofo (contra fórmula) — lib/exportacao/formula
  return `"${String(protegerFormula(v ?? "")).replace(/"/g, '""')}"`;
}

/** O "Exportar" das Atividades (op01): a planilha da lista, com os mesmos filtros e a mesma ordem da tela */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const bloqueio = bloqueioPainelTecnico(session); // SEG-03: a planilha é do painel (tinha as OS da empresa toda)
  if (bloqueio) return bloqueio;
  const linhas = await atividadesParaPlanilha(session.user!.empresaId, Object.fromEntries(req.nextUrl.searchParams), new Date(), session.user);

  const cabecalho = ["Identificador", "Data do agendamento", "Cliente", "Localização", "Endereço", "Atividade", "Descrição da OS", "Tipo de OS", "Situação", "Colaborador", "Arquivada", "Obra", "Etapa da obra"];
  const corpo = linhas.map((a) => [
    a.identificador,
    textoAgendamento(a.agendada, a.semHorario, formatarData, a.duracaoMin),
    a.cliente,
    a.localizacao ?? "—",
    a.endereco ?? "—",
    a.titulo,
    a.descricao ?? "—",
    a.tipo ?? "—",
    ROTULO_SITUACAO_ATIVIDADE[a.situacao as SituacaoAtividadeLista] ?? a.situacao,
    a.colaborador ?? "—",
    a.arquivada ? "Sim" : "Não",
    a.obra ? `${a.obra.numero} ${a.obra.titulo}` : "—",
    a.obra?.etapa ?? "—",
  ].map(csvCampo).join(";"));

  // BOM + ";" para abrir certo no Excel em português
  const csv = "﻿" + [cabecalho.map(csvCampo).join(";"), ...corpo].join("\r\n");
  await registrarExportacao(session.user!, "Atividades", { linhas: linhas.length, formato: "csv" });
  return new Response(corpoDoTexto(csv), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="atividades-${chaveHojeBR()}.csv"`,
    },
  });
}
