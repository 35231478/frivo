import { NextRequest } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { chaveHojeBR } from "@/lib/fuso";
import { LABELS_PRIORIDADE, formatarDataHora } from "@/lib/utils";
import { protegerFormula } from "@/lib/exportacao/formula";
import { solicitacoesParaPlanilha } from "@/lib/solicitacoes-server";
import { ROTULO_SITUACAO_SOLICITACAO } from "@/lib/solicitacoes-lista";
import { registrarExportacao } from "@/lib/auditoria/trilha-server";

// Texto que começa com = + - @ sai com apóstrofo (contra fórmula), como nas outras planilhas
const campo = (v: string | null | undefined) => `"${String(protegerFormula(v ?? "—")).replace(/"/g, '""')}"`;

/** O "Exportar" de Solicitações: a planilha da lista, com os mesmos filtros e a mesma ordem da tela */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return bloqueio;
  const u = guard.session.user!;
  const linhas = await solicitacoesParaPlanilha(u.empresaId, Object.fromEntries(req.nextUrl.searchParams), u);

  const cabecalho = ["Número", "Recebida em", "Situação", "Cliente", "Endereço", "Descrição", "Canal", "Prioridade", "Urgência do cliente", "Equipamento", "Contato", "Tipo de OS", "Responsável", "Agendada para", "Motivo da recusa"];
  const corpo = linhas.map((s) => [
    s.numero, formatarDataHora(s.criadoEm), ROTULO_SITUACAO_SOLICITACAO[s.situacao], s.cliente, s.endereco, s.descricao, s.canal,
    LABELS_PRIORIDADE[s.prioridade] ?? s.prioridade, s.urgenciaCliente, s.equipamento, s.contato, s.tipoOs, s.responsavel,
    s.agendadaPara && formatarDataHora(s.agendadaPara), s.recusa?.motivo,
  ].map(campo).join(";"));
  await registrarExportacao(u, "Solicitações", { linhas: linhas.length, formato: "csv" });
  // BOM + ";" para abrir certo no Excel em português
  return new Response("\ufeff" + [cabecalho.map(campo).join(";"), ...corpo].join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="solicitacoes-${chaveHojeBR()}.csv"`,
    },
  });
}
