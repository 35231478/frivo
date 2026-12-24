import { NextRequest } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { prisma } from "@/lib/prisma";
import { formatarData, LABELS_STATUS_OS, LABELS_PRIORIDADE } from "@/lib/utils";
import { chaveHojeBR } from "@/lib/fuso";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { whereOrdensDaLista } from "@/lib/listas/filtros-server";
import { atrasoJustificado, prazoEfetivo, rotuloMotivoAtraso, rotuloResponsabilidadeAtraso, situacaoPrazoExecucao } from "@/lib/os/prazo-execucao";
import { formatarDiaCivil, textoPrazo } from "@/lib/os/prazos";
import { lerListaInteira } from "@/lib/exportacao/lista-inteira";
import { SORT_ORDENS, SORT_TIPO } from "@/lib/os/lista-server";
import { compararPorTipo, tiposDaOs } from "@/lib/os/ordem-por-tipo";
import { protegerFormula } from "@/lib/exportacao/formula";
import { registrarExportacao } from "@/lib/auditoria/trilha-server";
import { SELECT_COMECOU } from "@/lib/os/comecou";
import { corpoDoTexto } from "@/lib/pdf/fluxo";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

function csvCampo(v: string | null | undefined): string {
  // Texto que começa com = + - @ sai com apóstrofo (contra fórmula; números não) — lib/exportacao/formula
  const s = String(protegerFormula(v ?? "")).replace(/"/g, '""');
  return `"${s}"`;
}

export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const bloqueio = bloqueioPainelTecnico(session); // SEG-03: a planilha é do painel
  if (bloqueio) return bloqueio;
  const empresaId = session.user!.empresaId;
  const sp = req.nextUrl.searchParams;

  const sort = sp.get("sort") && SORT_ORDENS[sp.get("sort")!] ? sp.get("sort")! : "criadoEm";
  const dir: "asc" | "desc" = sp.get("dir") === "asc" ? "asc" : "desc";

  // O MESMO filtro da lista (lib/listas/filtros.ts): o arquivo traz o que a tela está mostrando —
  // período, busca, status, prazo (atrasadas, vencem hoje, justificadas) e os demais.
  const agora = new Date();
  const where = await whereOrdensDaLista(empresaId, Object.fromEntries(sp), agora, session.user); // COM-1: escopo

  const ordens = await lerListaInteira((janela) => prisma.ordemServico.findMany({
    where,
    // só as colunas que a planilha usa: a OS inteira tem textos longos (velocidade, 24/12)
    select: {
      id: true, numero: true, chamadoNumero: true, status: true, prioridade: true, criadoEm: true, previsaoConclusao: true, prazoExecucao: true,
      dataConclusao: true, atrasoJustificadoMotivo: true, atrasoJustificadoObs: true, atrasoResponsavel: true,
      cliente: { select: { nome: true, nomeFantasia: true } },
      responsavel: { select: { nome: true } },
      atividades: { select: { ...SELECT_COMECOU, tipoOs: { select: { nome: true } } } },
    },
    // a mesma ordem da lista, com o mesmo desempate
    orderBy: [SORT_ORDENS[sort](dir), { id: "asc" }],
    ...janela,
  }));
  // Pela coluna Tipo de OS, a ordem é feita aqui, como na lista (lib/os/ordem-por-tipo)
  if (sp.get("sort") === SORT_TIPO) {
    const compara = compararPorTipo(dir);
    const chave = new Map(ordens.map((o) => [o.id, { id: o.id, criadoEm: o.criadoEm, tipos: tiposDaOs(o.atividades.map((a) => a.tipoOs?.nome)) }]));
    ordens.sort((a, b) => compara(chave.get(a.id)!, chave.get(b.id)!));
  }

  const cabecalho = ["Identificador", "Cliente", "Tipo de OS", "Status", "Prioridade", "Responsável", "Data de abertura", "Data prevista", "Prazo", "Situação do prazo", "Atraso justificado", "Causa do atraso", "Data de conclusão"];
  const linhas = ordens.map((o) => {
    const tipos = [...new Set(o.atividades.map((a) => a.tipoOs?.nome).filter(Boolean))].join(" / ");
    return [
      o.chamadoNumero ?? o.numero,
      nomeExibido(o.cliente),
      tipos || "—",
      LABELS_STATUS_OS[o.status] ?? o.status,
      LABELS_PRIORIDADE[o.prioridade] ?? o.prioridade,
      o.responsavel?.nome ?? "—",
      formatarData(o.criadoEm),
      o.previsaoConclusao ? formatarDiaCivil(o.previsaoConclusao) : "—",
      // o prazo de execução que vale (o próprio ou, sem ele, o dia previsto) e a situação dele hoje
      formatarDiaCivil(prazoEfetivo(o)),
      prazoEfetivo(o) ? textoPrazo(situacaoPrazoExecucao(o, agora), true) : "—",
      atrasoJustificado(o) ? [rotuloMotivoAtraso(o.atrasoJustificadoMotivo), o.atrasoJustificadoObs].filter(Boolean).join(": ") : "—",
      // de quem foi a causa (só a do cliente pausa o SLA no relatório); justificativa antiga vem sem
      rotuloResponsabilidadeAtraso(o.atrasoResponsavel) || "—",
      o.dataConclusao ? formatarData(o.dataConclusao) : "—",
    ].map(csvCampo).join(";");
  });

  // BOM + separador ";" para abrir corretamente no Excel pt-BR
  const csv = "﻿" + [cabecalho.map(csvCampo).join(";"), ...linhas].join("\r\n");
  const dataArquivo = chaveHojeBR();

  await registrarExportacao(session.user!, "Ordens de serviço", { linhas: linhas.length, formato: "csv" });
  return new Response(corpoDoTexto(csv), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="ordens-servico-${dataArquivo}.csv"`,
    },
  });
}
