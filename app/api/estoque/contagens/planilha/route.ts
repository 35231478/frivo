import { NextRequest, NextResponse } from "next/server";
import { ErroPlanilha, lerPlanilha } from "@/lib/folha/planilha";
import { MAX_BYTES_IMPORTACAO } from "@/lib/importacao/motor";
import { criarInventarioPorPlanilha, previaInventario } from "@/lib/estoque/inventario-planilha-server";
import { podeAprovarContagem } from "@/lib/estoque/contagem-server";
import { ErroInventarioPlanilha } from "@/lib/estoque/inventario-planilha";
import { dadosDaPlanilhaSchema, localDoParametro } from "@/lib/estoque/contagem";
import { respostaDeErro, respostaDeValidacao, sessaoDaContagem } from "@/lib/estoque/contagem-api";

/**
 * POST /api/estoque/contagens/planilha (multipart: arquivo, descricao, dataInventario, local, veiculoId, categoriaProdutoId, observacao, etapa)
 * etapa "previa" (padrão): o que a planilha traz, sem gravar. etapa "confirmar": cria a contagem (origem PLANILHA) já
 * em conferência. Só quem tem Estoque › Aprovar contagem (o servidor confere).
 */
export async function POST(req: NextRequest) {
  const s = await sessaoDaContagem();
  if (s.erro) return s.resposta;
  if (!podeAprovarContagem(s.ator)) return NextResponse.json({ erro: "Sem permissão para criar inventário. Fale com o administrador." }, { status: 403 });
  const form = await req.formData().catch(() => null);
  const arquivo = form?.get("arquivo");
  if (!form || !(arquivo instanceof Blob)) return NextResponse.json({ erro: "Envie a planilha do inventário (.xlsx, .xls ou .csv)." }, { status: 400 });
  if (arquivo.size > MAX_BYTES_IMPORTACAO) return NextResponse.json({ erro: "Arquivo maior que 5 MB. Envie um arquivo menor." }, { status: 400 });
  const txt = (k: string) => { const v = form.get(k); return typeof v === "string" && v.trim() ? v.trim().slice(0, 500) : null; };
  const escopo = { localTipo: localDoParametro(txt("local")), veiculoId: txt("veiculoId"), categoriaProdutoId: txt("categoriaProdutoId") };
  try {
    const tabela = lerPlanilha(Buffer.from(await arquivo.arrayBuffer()), (arquivo as File).name ?? "", MAX_BYTES_IMPORTACAO);
    if (form.get("etapa") === "confirmar") {
      const dados = dadosDaPlanilhaSchema.safeParse({ descricao: txt("descricao") ?? "", dataInventario: txt("dataInventario") });
      if (!dados.success) return respostaDeValidacao(dados.error);
      const r = await criarInventarioPorPlanilha(s.ator, { ...escopo, ...dados.data, observacao: txt("observacao") }, tabela);
      console.info("[estoque] inventário por planilha", { empresaId: s.ator.empresaId, contagem: r.numero, contados: r.contados });
      return NextResponse.json(r, { status: 201 });
    }
    return NextResponse.json(await previaInventario(s.ator, escopo, tabela));
  } catch (e) {
    if (e instanceof ErroPlanilha || e instanceof ErroInventarioPlanilha) return NextResponse.json({ erro: e.message }, { status: 400 });
    return respostaDeErro(e);
  }
}
