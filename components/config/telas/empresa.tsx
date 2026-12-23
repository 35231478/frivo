import { semDecimal } from "@/lib/decimal";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ConfiguracoesClient, type ParteConfig } from "@/components/forms/configuracoes-client";
import { responsaveisTecnicos } from "@/lib/rt/responsaveis-server";

/** Configurações › Conta › Dados da empresa e as preferências por assunto (a mesma tela, um bloco em cada cartão). */
export async function TelaEmpresa({ parte }: { parte: ParteConfig }) {
  const session = await auth();
  const empresaId = session!.user!.empresaId;

  const empresa = await prisma.empresa.findUnique({ where: { id: empresaId } });
  let config = await prisma.configuracao.findUnique({ where: { empresaId } });
  if (!config) {
    config = await prisma.configuracao.create({ data: { empresaId } });
  }

  const tecnicosRt = parte === "empresa" ? await responsaveisTecnicos(empresaId) : [];

  // Decimal não atravessa para o cliente: todos (ISS, multa e juros do boleto, e os que vierem) vão como número
  return <ConfiguracoesClient empresa={empresa!} config={semDecimal(config)} parte={parte} tecnicosRt={tecnicosRt} />;
}
