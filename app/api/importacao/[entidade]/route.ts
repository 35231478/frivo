import { NextRequest, NextResponse } from "next/server";
import { ErroPlanilha, lerPlanilha } from "@/lib/folha/planilha";
import { defPara } from "@/lib/importacao/entidades";
import { analisar, ErroColunas, ErroImportacao, lerLigacoes, MAX_BYTES_IMPORTACAO } from "@/lib/importacao/motor";
import { carregarContexto, conferirEmailsUnicos, conferirObrigatoriosCliente, gravarImportacao } from "@/lib/importacao/servidor";
import { exigirImportacao, type Ctx } from "@/lib/importacao/rotas";

/**
 * Importação em massa por planilha (clientes, unidades, contatos, equipamentos, fornecedores, serviços, produtos, estoque, colaboradores, veículos) — motor único.
 * - etapa=previa: analisa e devolve o que vai acontecer (nada é gravado);
 * - etapa=confirmar: analisa o arquivo DE NOVO e grava as linhas válidas em lotes.
 * - ligacoes (opcional, JSON): o de-para escolhido na tela (coluna do modelo → coluna da planilha),
 *   para aceitar a planilha exportada de outro sistema sem renomear colunas. Faltando coluna
 *   obrigatória, o 400 traz o cabeçalho da planilha (`ligar`) para a tela ligar as colunas.
 * Empresa sempre da sessão; criar exige a permissão de criar; atualizar duplicados, a de editar.
 */
export const maxDuration = 60;

export async function POST(req: NextRequest, ctx: Ctx) {
  const g = await exigirImportacao(ctx);
  if (!g.ok) return g.resposta;
  const def = defPara(g.entidade, g.permitido, g.papel);

  const form = await req.formData().catch(() => null);
  const arquivo = form?.get("arquivo");
  if (!form || !(arquivo instanceof Blob)) return NextResponse.json({ erro: "Envie o arquivo da planilha (.xlsx ou .csv)." }, { status: 400 });
  if (arquivo.size > MAX_BYTES_IMPORTACAO) return NextResponse.json({ erro: "Arquivo maior que 5 MB." }, { status: 400 });
  const confirmar = form.get("etapa") === "confirmar";

  let analise;
  try {
    const ligacoes = lerLigacoes(form.get("ligacoes"), def.colunas);
    const tabela = lerPlanilha(Buffer.from(await arquivo.arrayBuffer()), (arquivo as File).name ?? "", MAX_BYTES_IMPORTACAO);
    const contexto = await carregarContexto(g.entidade, g.empresaId, g.podeAtualizar, g.permitido);
    analise = analisar(tabela, def, contexto, ligacoes);
    // E-mail que é login (colaborador com acesso ao app, contato com portal): a mesma checagem da ficha, já na prévia
    // SEG-02: e trocar o e-mail de um login do app exige a permissão de dar acesso (quem importa: g.ator)
    analise = await conferirEmailsUnicos(g.entidade, analise, g.empresaId, g.ator);
    // CF-01: os campos que a empresa exige no cadastro de clientes (só nas linhas que criam)
    analise = await conferirObrigatoriosCliente(g.entidade, analise, g.empresaId);
  } catch (e) {
    if (e instanceof ErroColunas) return NextResponse.json({ erro: e.message, ligar: e.ligar }, { status: 400 });
    if (e instanceof ErroPlanilha || e instanceof ErroImportacao) return NextResponse.json({ erro: e.message }, { status: 400 });
    throw e;
  }

  // Prévia: sem os dados convertidos (só o que a tela mostra)
  if (!confirmar) {
    return NextResponse.json({
      podeAtualizar: g.podeAtualizar,
      analise: { ...analise, linhas: analise.linhas.map(({ dados: _d, existenteId: _e, chave: _c, ...l }) => l) },
    });
  }
  if (analise.resumo.criar + analise.resumo.atualizar === 0)
    return NextResponse.json({ erro: "Nenhuma linha válida para gravar: corrija a planilha e envie de novo." }, { status: 400 });

  // Toda importação confirmada vira um lote (Implantação › Importações), com o nome do arquivo
  const analiseOk = analise;
  const r = await gravarImportacao(g.entidade, analiseOk, g.empresaId, { usuarioId: g.usuarioId, arquivo: (arquivo as File).name ?? "planilha" });
  return NextResponse.json({ ok: true, criados: r.criados, atualizados: r.atualizados, comErro: r.erros.length, erros: r.erros, observacoes: r.observacoes, avisos: r.avisos, loteId: r.loteId });
}
