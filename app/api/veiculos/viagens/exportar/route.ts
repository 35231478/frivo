import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { podeExportar } from "@/lib/acoes-massa/acoes";
import { registrarExportacao } from "@/lib/auditoria/trilha-server";
import { gerarXlsx } from "@/lib/folha/planilha";
import { respostaXlsx } from "@/lib/exportacao/xlsx";
import { horaBR } from "@/lib/fuso";
import { lerPeriodo } from "@/lib/periodo";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { formatarData } from "@/lib/utils";
import { textoDuracao } from "@/lib/viagens/duracao";
import { carregarViagens } from "@/lib/viagens/lista-server";

/** Exportar do Histórico de viagens: todas as do período e dos filtros da tela, com as mesmas permissões dela */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("veiculos", "visualizar");
  if (guard.erro) return guard.resposta;
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return bloqueio;
  const u = guard.session.user!;
  if (!pode(u.permissoes, "ordens", "visualizar", u.role) || !podeExportar(u.permissoes, u.role, "veiculos"))
    return NextResponse.json({ erro: "Sem permissão para exportar. Fale com o administrador." }, { status: 403 });
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const { viagens } = await carregarViagens(u.empresaId, u, sp, lerPeriodo(sp), { tudo: true });
  const xlsx = gerarXlsx([{
    nome: "Viagens", larguras: [30, 28, 14, 34, 28, 12, 10, 10, 14, 14, 20],
    linhas: [
      ["Veículo", "Colaborador", "OS", "Cliente", "Destino", "Data", "Saída", "Chegada", "Duração", "No cliente", "Distância estimada (km)"],
      ...viagens.map((v) => [v.veiculo ?? "", v.tecnico ?? "", v.os, v.cliente, v.destino ?? "", formatarData(v.saida), horaBR(v.saida), v.chegada ? horaBR(v.chegada) : "", v.minutos !== null ? textoDuracao(v.minutos) : "", v.noCliente !== null ? textoDuracao(v.noCliente) : "", v.km !== null ? Math.round(v.km * 10) / 10 : ""]),
    ],
  }]);
  await registrarExportacao(u, "Histórico de viagens", { linhas: viagens.length, formato: "xlsx" });
  return respostaXlsx(xlsx, "historico-de-viagens.xlsx");
}
