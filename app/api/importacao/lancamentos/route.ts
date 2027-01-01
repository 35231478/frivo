import { NextRequest, NextResponse } from "next/server";
import { ErroPlanilha, lerPlanilha } from "@/lib/folha/planilha";
import { ErroColunas, ErroImportacao, lerLigacoes, MAX_BYTES_IMPORTACAO } from "@/lib/importacao/motor";
import { aplicarAjustes, lerAjustes } from "@/lib/importacao/ajustes";
import { COLUNAS_LIDAS_LANCAMENTOS, lerCriar, lerLeitura } from "@/lib/importacao/lancamentos";
import { conferirLancamentos, gravarLancamentos } from "@/lib/importacao/lancamentos-server";
import { textoComErros } from "@/lib/importacao/erro-linha";
import { ErroGravacao } from "@/lib/importacao/servidor";
import { exigirImportarLancamentos } from "@/lib/importacao/lancamentos-rotas";

/**
 * Importar receitas e despesas numa planilha só.
 * - etapa=previa: confere e devolve as linhas, os totais e o que a planilha cita e não existe (nada é gravado);
 * - etapa=confirmar: confere o arquivo DE NOVO, cria os cadastros marcados que as linhas usam e lança. Tudo ou nada:
 *   com uma linha em erro, nenhuma entra.
 * `leitura` (como ler o valor), `conta` (vale para a planilha inteira), `criar` (JSON), `ligacoes` e `ajustes` (JSON) vêm da tela.
 */
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const g = await exigirImportarLancamentos();
  if (!g.ok) return g.resposta;
  const inicio = Date.now();
  const form = await req.formData().catch(() => null);
  const arquivo = form?.get("arquivo");
  if (!form || !(arquivo instanceof Blob)) return NextResponse.json({ erro: "Envie o arquivo da planilha (.xlsx, .xls ou .csv)." }, { status: 400 });
  if (arquivo.size > MAX_BYTES_IMPORTACAO) return NextResponse.json({ erro: "Arquivo maior que 5 MB." }, { status: 400 });
  const nome = (arquivo as File).name ?? "";
  const conta = form.get("conta");
  try {
    const conferencia = await conferirLancamentos(g.quem, {
      ...aplicarAjustes(lerPlanilha(Buffer.from(await arquivo.arrayBuffer()), nome, MAX_BYTES_IMPORTACAO), COLUNAS_LIDAS_LANCAMENTOS,
        lerLigacoes(form.get("ligacoes"), COLUNAS_LIDAS_LANCAMENTOS), lerAjustes(form.get("ajustes"), COLUNAS_LIDAS_LANCAMENTOS)),
      leitura: lerLeitura(form.get("leitura")),
      criar: lerCriar(form.get("criar")), contaId: typeof conta === "string" && conta ? conta : null,
    });
    if (form.get("etapa") !== "confirmar") return NextResponse.json(conferencia.previa);
    // Antes dos erros: sem a conta, a linha já baixada também sai com erro
    if (conferencia.previa.precisaDeConta && conferencia.previa.contas.length && !conferencia.contaId) return NextResponse.json({ erro: "Escolha a conta financeira." }, { status: 400 });
    if (conferencia.analise.resumo.erros > 0) return NextResponse.json({ erro: textoComErros(conferencia.analise.resumo.erros), previa: conferencia.previa }, { status: 400 });
    if (conferencia.analise.resumo.criar === 0) return NextResponse.json({ erro: conferencia.analise.resumo.fora ? "Nada para importar: tudo já está no Frivo." : "Nenhuma linha válida para importar: corrija a planilha e envie de novo." }, { status: 400 });
    return NextResponse.json({ ok: true, ...(await gravarLancamentos(g.quem, conferencia, nome || "planilha", inicio)) });
  } catch (e) {
    if (e instanceof ErroGravacao) return NextResponse.json({ erro: e.message, linha: e.linha?.linha }, { status: 409 });
    if (e instanceof ErroColunas) return NextResponse.json({ erro: e.message, ligar: e.ligar }, { status: 400 });
    if (e instanceof ErroPlanilha || e instanceof ErroImportacao) return NextResponse.json({ erro: e.message }, { status: 400 });
    throw e;
  }
}
