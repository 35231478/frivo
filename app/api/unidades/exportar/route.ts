import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { podeExportar } from "@/lib/acoes-massa/acoes";
import { registrarExportacao } from "@/lib/auditoria/trilha-server";
import { gerarXlsx } from "@/lib/folha/planilha";
import { respostaXlsx } from "@/lib/exportacao/xlsx";
import { carregarLocalizacoes } from "@/lib/localizacoes/lista-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { formatarData, formatarTelefone } from "@/lib/utils";

/** Exportar das Localizações: a lista inteira do filtro da tela, com todas as colunas */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("clientes", "visualizar");
  if (guard.erro) return guard.resposta;
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return bloqueio;
  const u = guard.session.user!;
  if (!podeExportar(u.permissoes, u.role, "clientes")) return NextResponse.json({ erro: "Sem permissão para exportar. Fale com o administrador." }, { status: 403 });
  const { linhas } = await carregarLocalizacoes(u.empresaId, Object.fromEntries(req.nextUrl.searchParams), { tudo: true });
  const xlsx = gerarXlsx([{
    nome: "Localizações", larguras: [34, 20, 34, 12, 40, 24, 24, 18, 14, 10],
    linhas: [
      ["Nome", "CPF/CNPJ", "Cliente", "Criado em", "Endereço", "Cidade", "Contato", "Telefone", "Equipamentos", "Situação"],
      ...linhas.map((l) => [l.nome, l.documento ?? "", l.cliente, formatarData(l.criadoEm), l.endereco ?? "", l.cidade ?? "", l.contato ?? "", l.telefone ? formatarTelefone(l.telefone) : "", l.equipamentos, l.ativo ? "Ativo" : "Inativo"]),
    ],
  }]);
  await registrarExportacao(u, "Localizações", { linhas: linhas.length, formato: "xlsx" });
  return respostaXlsx(xlsx, "localizacoes.xlsx");
}
