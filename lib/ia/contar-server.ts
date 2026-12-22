/**
 * "Contar o que foi feito" no servidor: as consultas (sempre pela empresa) e o pedido ao modelo. A regra roda antes
 * (lib/ia/contar › contarPelaRegra); o modelo só completa o que ela não achou, e o que ele devolve passa pelo mesmo
 * filtro (validarDoModelo). Nada é gravado aqui: a proposta volta para o técnico conferir.
 */
import { prisma } from "@/lib/prisma";
import { pode, type Permissoes } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { MODULO_IA } from "@/lib/ia/ferramentas";
import { pedirTextoIA } from "@/lib/ia/texto";
import type { ClienteIA, RespostaIA } from "@/lib/ia/assistente";
import {
  INSTRUCOES_CONTAR, contarPelaRegra, entradaDoModelo, lerSaidaModelo, validarDoModelo, type ContextoContar, type ResultadoContar,
} from "@/lib/ia/contar";

/** A origem no registro de uso da IA (ia_uso.origem) */
export const ORIGEM_CONTAR = "app_contar";

/** Quem pode ver o botão: a mesma permissão de responder o checklist no app (OS › Editar ou Concluir) */
export const podeContar = (permissoes: unknown, role?: string | null) =>
  pode(permissoes as Permissoes, "ordens", "editar", role ?? undefined) || pode(permissoes as Permissoes, "ordens", "concluir", role ?? undefined);

/** O que vai no retrato do aparelho: null = o botão não aparece (módulo Frivo IA desligado ou sem permissão) */
export async function contarParaRetrato(empresaId: string, osId: string, quem: { permissoes: unknown; role?: string | null }): Promise<{ pmoc: boolean } | null> {
  if (!podeContar(quem.permissoes, quem.role) || !(await temModulo(empresaId, MODULO_IA))) return null;
  return { pmoc: await osDoPmoc(empresaId, osId) };
}

/** A OS veio do cronograma do PMOC (da mesma empresa) */
export async function osDoPmoc(empresaId: string, osId: string): Promise<boolean> {
  return (await prisma.pmocExecucao.count({ where: { ordemServicoId: osId, pmoc: { empresaId } } })) > 0;
}

/** Quem (outro que não quem está falando) respondeu cada item desta atividade: equipamento → item → nome */
export async function outrosQueResponderam(empresaId: string, atividadeId: string, usuarioId: string): Promise<Record<string, Record<string, string>>> {
  const rs = await prisma.checklistResposta.findMany({
    where: { atividadeId, atividade: { empresaId }, respondidoPorId: { not: null, notIn: [usuarioId] } },
    select: { equipamentoId: true, itemId: true, respondidoPor: { select: { nome: true, empresaId: true } } },
  });
  const saida: Record<string, Record<string, string>> = {};
  for (const r of rs) {
    if (!r.respondidoPor || r.respondidoPor.empresaId !== empresaId) continue;
    (saida[r.equipamentoId] ??= {})[r.itemId] = r.respondidoPor.nome;
  }
  return saida;
}

/** A regra e, havendo a IA, o modelo por cima. `uso` = o que o modelo gastou (null = não foi chamado) */
export async function contarComIA(fala: string, c: ContextoContar, opts: { cliente?: ClienteIA; comModelo: boolean }): Promise<{ resultado: ResultadoContar; uso: RespostaIA | null; erro: string | null }> {
  const regra = contarPelaRegra(fala, c);
  if (!opts.comModelo) return { resultado: regra, uso: null, erro: null };
  const entrada = entradaDoModelo(fala, c, regra);
  // nada sobrou para o modelo (todo item já tratado pela regra): não chama
  if (!/"itens":\[\{/.test(entrada)) return { resultado: regra, uso: null, erro: null };
  try {
    const r = await pedirTextoIA({ instrucoes: INSTRUCOES_CONTAR, texto: entrada, cliente: opts.cliente, maxTokens: 2000, recusa: "A IA não conseguiu ler o relato." });
    return { resultado: validarDoModelo(lerSaidaModelo(r.resposta), fala, c, regra), uso: r, erro: null };
  } catch (e) {
    // o modelo falhou: fica a regra (o técnico confere do mesmo jeito)
    return { resultado: regra, uso: null, erro: e instanceof Error ? e.message : "A IA está indisponível no momento." };
  }
}
