import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { errosDoZod } from "@/lib/licitacoes/regras";
import { responderLicitacao, veContratos, veDocumentos, veObras } from "@/lib/licitacoes/rotas";
import { ErroLicitacao } from "@/lib/licitacoes/servidor";
import { ataSchema, bdiSchema, itemSchema, lanceSchema, numeroDe, pedidoSchema, precoFinalSchema, propostaSchema, type Bdi } from "@/lib/licitacoes/planilha";
import { exigenciaSchema } from "@/lib/licitacoes/habilitacao";
import { TIPOS_ACHADO, type TipoAchado } from "@/lib/licitacoes/leitura";
import {
  aceitarAchado, aceitarGrupo, aplicarValorFinal, conferirExigencia, criarExigencia, criarItem, criarLance, criarPedido,
  descartarAchado, desfazerAchado, editarExigencia, editarItem, excluirExigencia, excluirItem, excluirLance, excluirPedido,
  fichaDaLicitacao, salvarAta, salvarBdi, salvarPrecoFinal, salvarProposta, salvarResumo, usarTotalComoProposta,
  vincularCliente, vincularContrato, vincularObra,
} from "@/lib/licitacoes/ficha-servidor";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/licitacoes/[id]/ficha — a ficha da licitação: planilha, BDI, proposta, habilitação, lances, achados da
 * leitura do edital, ata, pedidos, cliente e contrato. Pede Licitações › Visualizar (e o módulo ligado: o middleware).
 */
export async function GET(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("licitacao", "visualizar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { id } = await params;
  return responderLicitacao(async () => {
    const [documentos, contratos, obras] = await Promise.all([veDocumentos(u), veContratos(u), veObras(u)]);
    const f = await fichaDaLicitacao(u.empresaId, id, { documentos });
    if (!f) throw new ErroLicitacao("Licitação não encontrada. Atualize a página.", 404);
    // sem Contratos (ou Obras), o número do contrato (ou da obra) não aparece
    return { ...f, contrato: contratos ? f.contrato : null, obra: obras ? f.obra : null, veContratos: contratos, veObras: obras, veDocumentos: documentos };
  });
}

const idDe = (b: Record<string, unknown>, k = "alvoId") => {
  const v = b[k];
  if (typeof v !== "string" || !v) throw new ErroLicitacao("Dados inválidos. Confira os campos e tente de novo.", 400);
  return v;
};
function validar<T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>, v: unknown): T {
  const r = schema.safeParse(v);
  if (!r.success) { const e = errosDoZod(r.error.issues); throw new ErroLicitacao(e.erro, 400, e.campos); }
  return r.data;
}
const textoOpcional = z.string().trim().max(4000, "Até 4000 caracteres.").optional().nullable().transform((v) => v || null);

/**
 * POST (JSON) — uma ação da ficha: `{acao, alvoId?, ...dados}`. Pede Licitações › Editar; tudo conferido na empresa e
 * na licitação (o id de outra empresa responde 404).
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("licitacao", "editar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { empresaId } = u;
  const { id } = await params;
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object" || typeof b.acao !== "string") return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  return responderLicitacao(async () => {
    switch (b.acao) {
      case "item.criar": return criarItem(empresaId, u.id, id, validar(itemSchema, b));
      case "item.editar": await editarItem(empresaId, id, idDe(b), validar(itemSchema, b)); break;
      case "item.excluir": await excluirItem(empresaId, id, idDe(b)); break;
      case "item.precoFinal": await salvarPrecoFinal(empresaId, id, idDe(b), validar(precoFinalSchema, b).precoFinal); break;
      case "bdi": await salvarBdi(empresaId, id, validar(bdiSchema, b) as Bdi); break;
      case "proposta": await salvarProposta(empresaId, id, validar(propostaSchema, b)); break;
      case "proposta.usarTotal": return usarTotalComoProposta(empresaId, id);
      case "exigencia.criar": return criarExigencia(empresaId, id, validar(exigenciaSchema, b));
      case "exigencia.editar": await editarExigencia(empresaId, id, idDe(b), validar(exigenciaSchema, b)); break;
      case "exigencia.conferir": await conferirExigencia(empresaId, u.id, id, idDe(b), b.conferida === true); break;
      case "exigencia.excluir": await excluirExigencia(empresaId, id, idDe(b)); break;
      case "lance.criar": return criarLance(empresaId, u.id, id, validar(lanceSchema, b));
      case "lance.excluir": await excluirLance(empresaId, u.id, id, idDe(b)); break;
      case "achado.aceitar": await aceitarAchado(empresaId, u.id, id, idDe(b)); break;
      case "achado.descartar": await descartarAchado(empresaId, u.id, id, idDe(b)); break;
      case "achado.desfazer": await desfazerAchado(empresaId, id, idDe(b)); break;
      case "achado.aceitarGrupo": {
        if (!(TIPOS_ACHADO as readonly string[]).includes(b.tipo)) throw new ErroLicitacao("Dados inválidos. Confira os campos e tente de novo.", 400);
        return aceitarGrupo(empresaId, u.id, id, b.tipo as TipoAchado);
      }
      case "ata": await salvarAta(empresaId, u.id, id, validar(ataSchema, b)); break;
      case "ata.valorFinal": {
        const v = numeroDe(b.valorFinal, 2);
        if (v == null || v === "invalido" || v <= 0) throw new ErroLicitacao("Informe o valor final.", 400, { valorFinal: "Informe o valor final." });
        await aplicarValorFinal(empresaId, id, v); break;
      }
      case "pedido.criar": return criarPedido(empresaId, u.id, id, validar(pedidoSchema, b));
      case "pedido.excluir": await excluirPedido(empresaId, u.id, id, idDe(b)); break;
      case "cliente": await vincularCliente(empresaId, id, typeof b.clienteId === "string" && b.clienteId ? b.clienteId : null); break;
      case "contrato":
        if (!(await veContratos(u))) throw new ErroLicitacao("Sem permissão para ver contratos. Fale com o administrador.", 403);
        await vincularContrato(empresaId, id, typeof b.contratoId === "string" && b.contratoId ? b.contratoId : null); break;
      case "obra":
        if (!(await veObras(u))) throw new ErroLicitacao("Sem permissão para ver obras. Fale com o administrador.", 403);
        await vincularObra(empresaId, id, typeof b.projetoId === "string" && b.projetoId ? b.projetoId : null); break;
      case "resumo": await salvarResumo(empresaId, id, validar(textoOpcional, b.resumo)); break;
      default: throw new ErroLicitacao("Ação inválida. Atualize a página e tente de novo.", 400);
    }
    return { ok: true };
  });
}
