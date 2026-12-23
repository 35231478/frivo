import { type NextRequest } from "next/server";
import { gerarXlsx } from "@/lib/folha/planilha";
import { anexo, XLSX } from "@/lib/importacao/rotas";
import { conferenciaDaContagem } from "@/lib/estoque/contagem-server";
import { planilhaDoResumo } from "@/lib/estoque/contagem";
import { respostaDeErro, sessaoDaContagem } from "@/lib/estoque/contagem-api";

type Params = { params: Promise<{ id: string }> };

/** GET → o resumo do inventário em planilha, com todos os produtos (Estoque › Aprovar contagem) */
export async function GET(_: NextRequest, { params }: Params) {
  const s = await sessaoDaContagem();
  if (s.erro) return s.resposta;
  const { id } = await params;
  try {
    const c = await conferenciaDaContagem(s.ator, id);
    const xlsx = gerarXlsx([{ nome: "Resumo", linhas: planilhaDoResumo(c.linhas), larguras: [10, 48, 10, 18, 22, 14, 16, 18] }]);
    return anexo(new Uint8Array(xlsx), XLSX, `inventario-${c.numero.toLowerCase()}.xlsx`);
  } catch (e) { return respostaDeErro(e); }
}
