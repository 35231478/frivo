import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { diaQueExiste, temCentavo } from "@/lib/validations";
import { contaBancariaParaGravar, respostaRefEmpresa } from "@/lib/ref-empresa";
import { recusaFolha, semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { MAX_VALOR } from "@/lib/financeiro/acoes-lote";
import { MAX_PAGINAS_COMPROVANTES, TAMANHO_MAX_COMPROVANTES } from "@/lib/financeiro/comprovantes";
import { ErroComprovantes, gravarComprovantes, lerComprovantes } from "@/lib/financeiro/comprovantes-server";
import { tipoDoArquivo } from "@/lib/financeiro/documento-despesa";

const itens = z.array(z.object({
  pagina: z.number().int().min(1).max(MAX_PAGINAS_COMPROVANTES), contaId: z.string().min(1).max(40),
  valor: z.number().positive().max(MAX_VALOR).refine(temCentavo), data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(diaQueExiste),
}).strict()).min(1).max(MAX_PAGINAS_COMPROVANTES);

/**
 * POST /api/contas-pagar/comprovantes — o PDF do banco com um comprovante por página (campo `arquivo`). Sem `itens`: só lê
 * e diz a conta de cada página, sem gravar nada. Com `itens` (as páginas confirmadas): dá a baixa nas contas em aberto e
 * guarda cada página no pagamento dela. Financeiro › Fluxo de caixa, como o Informar pagamento.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const form = await req.formData().catch(() => null);
  const arquivo = form?.get("arquivo");
  if (!(arquivo instanceof File) || !arquivo.size) return NextResponse.json({ erro: "Escolha o PDF dos comprovantes." }, { status: 400 });
  if (arquivo.size > TAMANHO_MAX_COMPROVANTES) return NextResponse.json({ erro: "O PDF passa de 4 MB. Baixe do banco em partes menores." }, { status: 400 });
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  if (tipoDoArquivo(bytes) !== "pdf") return NextResponse.json({ erro: "Envie o PDF dos comprovantes. A foto de um comprovante vai no Informar pagamento da conta." }, { status: 400 });
  try {
    const pedido = form!.get("itens");
    if (pedido == null) return NextResponse.json(await lerComprovantes(u.empresaId, bytes, semFolhaPara(u)));
    let cru: unknown = null;
    try { cru = JSON.parse(String(pedido)); } catch { /* recusado embaixo */ }
    const lidos = itens.safeParse(cru);
    if (!lidos.success) return NextResponse.json({ erro: "Confira o valor e a data de cada página." }, { status: 400 });
    const folha = await recusaFolha(u, lidos.data.map((i) => i.contaId));
    if (folha) return folha;
    const { contaBancariaId } = await contaBancariaParaGravar(String(form!.get("contaBancariaId") ?? ""), u.empresaId);
    return NextResponse.json(await gravarComprovantes({ empresaId: u.empresaId, usuarioId: u.id ?? null, bytes, itens: lidos.data, contaBancariaId: contaBancariaId ?? null }));
  } catch (e) {
    if (e instanceof ErroComprovantes) return NextResponse.json({ erro: e.message }, { status: 400 });
    const r = respostaRefEmpresa(e); if (r) return r;
    throw e;
  }
}
