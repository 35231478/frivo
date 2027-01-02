import type { ConteudoProposta } from "@/lib/ia/acoes-token";
import type { ContextoIA } from "@/lib/ia/base";
import { estadoDoEnvio, oQueMudou, type MarcasDoEnvio } from "@/lib/ia/enviar-orcamento-server";
import type { FeitoIA } from "@/lib/ia/proposta";
import { enviarOrcamentoAoCliente } from "@/lib/orcamentos/envio-server";

/**
 * Frivo IA: o Confirmar do envio do orçamento. Envia o que o cartão mostrou, para quem ele mostrou, pela mesma regra da
 * tela. O valor, o destinatário, a validade, os itens ou a mensagem mudou no meio do caminho: nada sai. A conferência
 * repete na hora de mandar, depois que a situação já foi gravada; se o e-mail não sai, a situação volta.
 */
type Execucao = { ok: true; feito: FeitoIA; registro: string } | { ok: false; erro: string; status: number };

export async function executarEnvioDoOrcamento(c: ConteudoProposta, ctx: ContextoIA, base: string): Promise<Execucao> {
  const d = c.dados as { orcamentoId: string; codigo: string; marcas: MarcasDoEnvio };
  const antes = oQueMudou(d.marcas, (await estadoDoEnvio(d.orcamentoId, ctx))?.marcas);
  if (antes) return { ok: false, erro: antes, status: 409 };

  let mudou: string | null = null;
  const r = await enviarOrcamentoAoCliente({
    empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, id: d.orcamentoId, canal: "EMAIL", origem: new URL(base).origin,
    conferir: async () => (mudou = oQueMudou(d.marcas, (await estadoDoEnvio(d.orcamentoId, ctx))?.marcas, ["situacao"])),
  });
  if (mudou) return { ok: false, erro: mudou, status: 409 };
  if (r.status !== 200) return { ok: false, erro: String(r.corpo.erro), status: r.status };
  if (!r.corpo.emailEnviado) return { ok: false, erro: `O e-mail não foi enviado. ${r.corpo.erroEmail ?? "Envie pela tela do orçamento."}`, status: 502 };
  return { ok: true, feito: { texto: `${d.codigo} enviado para ${d.marcas.destinatario}.`, href: `/orcamentos/${d.orcamentoId}` }, registro: d.orcamentoId };
}
