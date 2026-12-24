import { conferirConfig, lerEnvioDaRota } from "@/lib/ao-mesmo-tempo/config-rota";
import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { configComissaoSchema } from "@/lib/comissoes/regras";
import { configParaGravar, telaDeComissoes } from "@/lib/comissoes/servidor";
import { gravarRetornoDias } from "@/lib/desempenho/retorno-dias-server";

/**
 * COM-1 — Configurações › Comissões: as regras, QUANDO a comissão fica devida e a base. Valores de pagamento:
 * "Desempenho › Gerenciar" (o mesmo de quem configura bônus e fecha o mês).
 */
export async function GET() {
  const guard = await exigirPermissao("desempenho", "gerenciar");
  if (guard.erro) return guard.resposta;
  return NextResponse.json(await telaDeComissoes(guard.session.user!.empresaId));
}

/**
 * Grava a configuração da empresa (quando fica devida, base líquida de impostos — vale para as comissões que
 * nascerem daqui em diante — e o vencimento da conta a pagar do fechamento, que vale para o próximo fechamento) e, da
 * COM-2, opcionais: quando a comissão do técnico fica devida, os dias do retorno e os tipos de OS que contam como
 * retorno (a mesma lista do Desempenho); da COM-1.2, se a renovação do contrato também gera comissão.
 */
export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("desempenho", "gerenciar");
  if (guard.erro) return guard.resposta;
  const envio = await lerEnvioDaRota(req);
  const parsed = configComissaoSchema.safeParse(envio.corpo);
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.errors[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const empresaId = guard.session.user!.empresaId;
  const { dados: d, recusa } = conferirConfig(envio, parsed.data, await configParaGravar(empresaId), {
    quando: "Liberar a comissão", executorQuando: "Liberar a comissão do técnico", vencimentoTipo: "Vence no mês seguinte", vencimentoDia: "Dia do vencimento",
    tiposRetorno: "Tipos de OS de retorno", retornoDias: "Retorno no mesmo equipamento (dias)",
  }, (v) => configComissaoSchema.safeParse(v).data);
  if (recusa) return recusa;
  if (d.tiposRetorno?.length && (await prisma.tipoOs.count({ where: { empresaId, id: { in: d.tiposRetorno } } })) !== new Set(d.tiposRetorno).size) {
    return NextResponse.json({ erro: "Tipo de OS não encontrado nesta empresa. Atualize a página." }, { status: 400 });
  }
  const data = {
    comissaoQuando: d.quando, comissaoLiquidaImpostos: d.liquidaImpostos,
    // COM-1.1: o vencimento da conta a pagar do fechamento
    ...(d.vencimentoTipo ? { comissaoVencimentoTipo: d.vencimentoTipo, comissaoVencimentoDia: d.vencimentoDia } : {}),
    // COM-2: o técnico
    ...(d.executorQuando ? { comissaoExecutorQuando: d.executorQuando } : {}),
    ...(d.retornoDias !== undefined ? { comissaoRetornoDias: d.retornoDias } : {}),
    // COM-1.2: a renovação do contrato também gera?
    ...(d.renovacaoGera !== undefined ? { comissaoRenovacaoGera: d.renovacaoGera } : {}),
  };
  await prisma.$transaction(async (tx) => {
    await tx.configuracao.upsert({ where: { empresaId }, update: data, create: { empresaId, ...data } });
    // CF-10: o prazo do retorno é o mesmo do Desempenho (um valor só: mudar aqui muda lá)
    if (d.retornoDias !== undefined) await gravarRetornoDias(empresaId, d.retornoDias, tx);
    if (d.tiposRetorno) {
      await tx.desempenhoTipoRetorno.deleteMany({ where: { empresaId, tipoOsId: { notIn: d.tiposRetorno } } });
      const ja = (await tx.desempenhoTipoRetorno.findMany({ where: { empresaId }, select: { tipoOsId: true } })).map((t) => t.tipoOsId);
      const novos = [...new Set(d.tiposRetorno)].filter((t) => !ja.includes(t));
      if (novos.length) await tx.desempenhoTipoRetorno.createMany({ data: novos.map((tipoOsId) => ({ empresaId, tipoOsId })) });
    }
  });
  return NextResponse.json({ ok: true });
}
