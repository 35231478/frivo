import { NextRequest, NextResponse } from "next/server";
import { ErroPlanilha, lerPlanilha } from "@/lib/folha/planilha";
import { ErroColunas, ErroImportacao, lerLigacoes, MAX_BYTES_IMPORTACAO } from "@/lib/importacao/motor";
import { COLUNAS_LANCAMENTOS, lerCriar, lerLeitura } from "@/lib/importacao/lancamentos";
import { conferirLancamentos, gravarLancamentos } from "@/lib/importacao/lancamentos-server";
import { exigirImportarLancamentos } from "@/lib/importacao/lancamentos-rotas";

/**
 * Importar receitas e despesas numa planilha só.
 * - etapa=previa: confere e devolve as linhas, os totais e o que a planilha cita e não existe (nada é gravado);
 * - etapa=confirmar: confere o arquivo DE NOVO, cria os cadastros marcados que as linhas usam e lança.
 * `leitura` (como ler o valor), `conta` (vale para a planilha inteira), `criar` (JSON) e `ligacoes` (JSON) vêm da tela.
 */
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const g = await exigirImportarLancamentos();
  if (!g.ok) return g.resposta;
  const form = await req.formData().catch(() => null);
  const arquivo = form?.get("arquivo");
  if (!form || !(arquivo instanceof Blob)) return NextResponse.json({ erro: "Envie o arquivo da planilha (.xlsx ou .csv)." }, { status: 400 });
  if (arquivo.size > MAX_BYTES_IMPORTACAO) return NextResponse.json({ erro: "Arquivo maior que 5 MB." }, { status: 400 });
  const nome = (arquivo as File).name ?? "";
  const conta = form.get("conta");
  try {
    const conferencia = await conferirLancamentos(g.quem, {
      tabela: lerPlanilha(Buffer.from(await arquivo.arrayBuffer()), nome, MAX_BYTES_IMPORTACAO),
      ligacoes: lerLigacoes(form.get("ligacoes"), COLUNAS_LANCAMENTOS), leitura: lerLeitura(form.get("leitura")),
      criar: lerCriar(form.get("criar")), contaId: typeof conta === "string" && conta ? conta : null,
    });
    if (form.get("etapa") !== "confirmar") return NextResponse.json(conferencia.previa);
    if (conferencia.analise.resumo.criar === 0) return NextResponse.json({ erro: "Nenhuma linha válida para importar: corrija a planilha e envie de novo." }, { status: 400 });
    if (conferencia.previa.precisaDeConta && conferencia.previa.contas.length && !conferencia.contaId) return NextResponse.json({ erro: "Escolha a conta financeira." }, { status: 400 });
    return NextResponse.json({ ok: true, ...(await gravarLancamentos(g.quem, conferencia, nome || "planilha")) });
  } catch (e) {
    if (e instanceof ErroColunas) return NextResponse.json({ erro: e.message, ligar: e.ligar }, { status: 400 });
    if (e instanceof ErroPlanilha || e instanceof ErroImportacao) return NextResponse.json({ erro: e.message }, { status: 400 });
    throw e;
  }
}
