import type { NextRequest } from "next/server";
import type { ConteudoProposta } from "@/lib/ia/acoes-token";
import type { ContextoIA } from "@/lib/ia/base";
import { notaNoHistorico } from "@/lib/ia/nota-historico-server";
import type { FeitoIA } from "@/lib/ia/proposta";
import { mudouDesdeOCartao, type LinhaSelada } from "@/lib/ia/separar-material-server";
import { POST as separar } from "@/app/api/ordens/[id]/separacao/route";

/**
 * Frivo IA: o Confirmar da separação do material. Grava pela rota da tela (permissão, escopo, razão do estoque e histórico
 * são os dela). Se o material da OS mudou ou o saldo não cobre mais o que o cartão mostrou, nada é gravado.
 */
type Execucao = { ok: true; feito: FeitoIA; registro: string } | { ok: false; erro: string; status: number };
interface Ajuda { pedido: (caminho: string, metodo: string, dados: unknown) => NextRequest; erroDa: (r: Response) => Promise<string>; nota: string }

export async function executarSeparacao(c: ConteudoProposta, ctx: ContextoIA, a: Ajuda): Promise<Execucao> {
  const d = c.dados as { ordemServicoId: string; numero: string; linhas: LinhaSelada[]; resumo: string }, id = d.ordemServicoId;
  const mudou = await mudouDesdeOCartao(ctx.empresaId, id, d.linhas);
  if (mudou) return { ok: false, erro: `${mudou} Peça de novo no chat.`, status: 409 };
  const r = await separar(a.pedido(`/api/ordens/${id}/separacao`, "POST", { materiais: d.linhas.map((l) => ({ id: l.id, quantidade: l.alvo })) }), { params: Promise.resolve({ id }) });
  if (!r.ok) return { ok: false, erro: await a.erroDa(r), status: r.status };
  const texto = `Material separado para a ${d.numero}: ${d.resumo}.`;
  await notaNoHistorico(id, ctx, `${texto} ${a.nota}`);
  return { ok: true, feito: { texto, href: `/ordens/${id}` }, registro: id };
}
