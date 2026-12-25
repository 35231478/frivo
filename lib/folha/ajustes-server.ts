/** O que vale só no mês da folha: tirar o item fixo e pagar o benefício no cartão ou direto. A empresa é a da sessão */
import { prisma } from "@/lib/prisma";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { rotuloCompetencia } from "@/lib/folha/calculo";
import { DEFINICAO, ehBeneficio, ROTULO_PAGO_EM, type Beneficio, type PagoEm } from "@/lib/folha/financeiro";
import { AJUSTE_ITEM_FORA, AJUSTE_PAGO_EM } from "@/lib/folha/itens-fixos";
import { comFolhaAberta, ErroLancamento, exigirColaborador, type Autor } from "@/lib/folha/lancamentos-server";

export type AjustePedido =
  | { tipo: typeof AJUSTE_ITEM_FORA; referencia: string; fora: boolean }
  /** `pagoEm` vazio = volta ao da ficha ou da empresa */
  | { tipo: typeof AJUSTE_PAGO_EM; referencia: Beneficio; pagoEm: PagoEm | null };

export async function ajustarMes(empresaId: string, colaboradorId: string, competencia: string, a: AjustePedido, autor: Autor) {
  const pessoa = await exigirColaborador(empresaId, colaboradorId);
  let nome: string;
  if (a.tipo === AJUSTE_ITEM_FORA) {
    const item = await prisma.folhaItemFixo.findFirst({ where: { id: a.referencia, empresaId, colaboradorId, removidoEm: null }, select: { nome: true } });
    if (!item) throw new ErroLancamento("Item fixo não encontrado. Atualize a página.", 404);
    nome = item.nome;
  } else {
    if (!ehBeneficio(a.referencia)) throw new ErroLancamento("Benefício inválido. Atualize a página.", 400);
    nome = DEFINICAO[a.referencia].rotulo;
  }
  const valor = a.tipo === AJUSTE_PAGO_EM ? a.pagoEm : null, existe = a.tipo === AJUSTE_ITEM_FORA ? a.fora : !!a.pagoEm;
  const chave = { colaboradorId, competencia, tipo: a.tipo, referencia: a.referencia };
  await comFolhaAberta(empresaId, competencia, async (tx) => {
    if (!existe) return void await tx.folhaAjusteMes.deleteMany({ where: { ...chave, empresaId } });
    await tx.folhaAjusteMes.upsert({
      where: { colaboradorId_competencia_tipo_referencia: chave }, create: { ...chave, empresaId, valor, criadoPorNome: autor.nome }, update: { valor, criadoPorNome: autor.nome },
    });
  });
  const oque = a.tipo === AJUSTE_ITEM_FORA ? (a.fora ? "tirado do mês" : "de volta ao mês") : a.pagoEm ? `pago em: ${ROTULO_PAGO_EM[a.pagoEm]}` : "pago em: padrão";
  await registrarTrilha({ empresaId, usuarioId: autor.id, grupo: "FOLHA", acao: `Ajustou a folha de ${rotuloCompetencia(competencia, true)} de`, nome: pessoa.nome, mudancas: [`${nome}: ${oque}`] });
  return { ok: true };
}
