import { NextRequest, NextResponse } from "next/server";
import { gerarXlsx } from "@/lib/folha/planilha";
import { anexo, XLSX } from "@/lib/importacao/rotas";
import { produtosDoInventario } from "@/lib/estoque/inventario-planilha-server";
import { INSTRUCOES_INVENTARIO, linhasDaPlanilhaInventario } from "@/lib/estoque/inventario-planilha";
import { localDoParametro } from "@/lib/estoque/contagem";
import { respostaDeErro, sessaoDaContagem } from "@/lib/estoque/contagem-api";
import { hojeBR } from "@/lib/periodo";

/**
 * GET /api/estoque/contagens/planilha/modelo?local=ALMOXARIFADO|LOCAL|VEICULO&veiculoId=&categoriaProdutoId=
 * A planilha do inventário (Estoque › Aprovar contagem): os produtos do local e da categoria, com a quantidade vazia.
 */
export async function GET(req: NextRequest) {
  const s = await sessaoDaContagem();
  if (s.erro) return s.resposta;
  const sp = req.nextUrl.searchParams;
  const localTipo = localDoParametro(sp.get("local"));
  try {
    const { produtos, placa, nome } = await produtosDoInventario(s.ator, { localTipo, veiculoId: sp.get("veiculoId"), categoriaProdutoId: sp.get("categoriaProdutoId") });
    if (!produtos.length) return NextResponse.json({ erro: "Nenhum produto ativo que controla estoque neste inventário." }, { status: 400 });
    const xlsx = gerarXlsx([
      { nome: "Inventário", linhas: linhasDaPlanilhaInventario(produtos), larguras: [10, 48, 10, 20] },
      { nome: "Instruções", linhas: INSTRUCOES_INVENTARIO, larguras: [22, 100] },
    ]);
    const local = placa ? `veiculo-${placa.replace(/[^A-Za-z0-9]/g, "")}` : nome ? nome.normalize("NFD").replace(/[^A-Za-z0-9]+/g, " ").trim().replace(/ /g, "-").toLowerCase() || "local" : "almoxarifado";
    return anexo(new Uint8Array(xlsx), XLSX, `inventario-${local}-${hojeBR()}.xlsx`);
  } catch (e) { return respostaDeErro(e); }
}
