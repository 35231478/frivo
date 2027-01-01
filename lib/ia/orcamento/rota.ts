/**
 * FRIVO IA, FASE 3 — a porta das rotas do "Elaborar com a IA" (/api/orcamentos/[id]/ia/...), na ordem:
 *  1. sessão e permissão de Orçamentos (ver para ler a conversa; editar para perguntar e mandar documento);
 *  2. o escopo "Ver só os próprios" (fora dele: 404, como no resto do orçamento);
 *  3. o módulo Frivo IA ligado na empresa (desligado: nada chega à IA nem gasta nada);
 *  4. o orçamento da empresa da sessão (de outra empresa: 404).
 * Empresa, usuário e orçamento saem daqui, nunca do corpo da requisição.
 */
import { conferirLimiteIa } from "@/lib/ia/limite-server";
import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { MSG_MODULO_DESLIGADO, empresaTemModulo } from "@/lib/modulos/catalogo";
import { MODULO_IA } from "@/lib/ia/ferramentas";
import { ErroIA } from "@/lib/ia/assistente";
import { ErroDocumentoIA } from "@/lib/ia/orcamento/documentos-server";
import { veCustoNaListaDaIa } from "@/lib/orcamentos/estoque-margem-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";

export const MSG_CANCELADO = "Orçamento cancelado. Reabra para enviar documentos ou perguntar.";

export interface OrcamentoDaIA { id: string; codigo: string; nome: string; status: string; cliente: string | null; local: string | null }

export type PortaIA =
  | { erro: NextResponse }
  | { erro?: undefined; empresaId: string; usuarioId: string; orcamento: OrcamentoDaIA; veCusto: boolean };

export async function portaIaOrcamento(id: string, acao: "visualizar" | "editar"): Promise<PortaIA> {
  const guard = await exigirPermissao("orcamentos", acao);
  if (guard.erro) return { erro: guard.resposta };
  // Tela do escritório, com preço de venda: fechada no login do app (decisão da coordenação, 01/01/2027)
  const doApp = bloqueioPainelTecnico(guard.session);
  if (doApp) return { erro: doApp };
  const u = guard.session.user!;
  const empresaId = u.empresaId;
  // "Ver só os próprios": o orçamento de outro vendedor some (404) antes de qualquer outra resposta
  const fora = await escopoBarra("orcamento", id);
  if (fora) return { erro: fora };
  if (!empresaTemModulo(await modulosDesligados(empresaId), MODULO_IA)) {
    return { erro: NextResponse.json({ erro: MSG_MODULO_DESLIGADO(MODULO_IA), modulo: MODULO_IA }, { status: 403 }) };
  }
  // Os pedidos do teste grátis e o limite de gasto do mês (ler a conversa continua)
  if (acao === "editar") {
    const limite = await conferirLimiteIa(empresaId);
    if (limite) return { erro: NextResponse.json({ erro: limite }, { status: 429 }) };
  }
  const o = await prisma.orcamento.findFirst({
    where: { id, empresaId },
    select: {
      id: true, codigo: true, nome: true, status: true,
      cliente: { select: { nome: true, nomeFantasia: true } },
      unidade: { select: { nome: true, cidade: true, estado: true } },
    },
  });
  if (!o) return { erro: NextResponse.json({ erro: "Orçamento não encontrado. Atualize a página." }, { status: 404 }) };
  // Excluído (cancelado): as cópias na Anthropic já foram apagadas; nada sobe de novo até reabrir. Ler continua.
  if (acao === "editar" && o.status === "CANCELADO") return { erro: NextResponse.json({ erro: MSG_CANCELADO }, { status: 409 }) };
  const local = o.unidade ? [o.unidade.nome, o.unidade.cidade && `${o.unidade.cidade}${o.unidade.estado ? `/${o.unidade.estado}` : ""}`].filter(Boolean).join(", ") : null;
  return {
    empresaId, usuarioId: u.id,
    // Entrega C: o custo e o preço pelo custo só para quem tem Orçamentos › Ver custo e margem
    veCusto: veCustoNaListaDaIa(u),
    orcamento: { id: o.id, codigo: o.codigo, nome: o.nome, status: o.status, cliente: o.cliente ? o.cliente.nomeFantasia || o.cliente.nome : null, local },
  };
}

/** Erro conhecido (documento, IA) vira a resposta com a mensagem; o resto, 500 com o log */
export function respostaDeErro(e: unknown, onde: string): NextResponse {
  if (e instanceof ErroDocumentoIA || e instanceof ErroIA) return NextResponse.json({ erro: e.message }, { status: e.status });
  console.error(`[ia-orcamento] ${onde}:`, e);
  return NextResponse.json({ erro: "Não foi possível concluir agora. Tente de novo." }, { status: 500 });
}
