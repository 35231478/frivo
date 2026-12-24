import { prisma } from "@/lib/prisma";
import { caminhoDoLogo } from "@/lib/publico/previa-server";
import type { EmpresaDocumento } from "@/components/documento/timbre-empresa";

/**
 * A empresa do cabeçalho das listas impressas (contas a pagar e a receber). A logo vai pelo endereço dela, guardado pelo
 * navegador, e não dentro da página: a lista é aberta o dia inteiro e quase nunca impressa.
 */
export async function empresaDaListaImpressa(empresaId: string): Promise<EmpresaDocumento | null> {
  const [empresa, comLogo] = await Promise.all([
    prisma.empresa.findUnique({
      where: { id: empresaId },
      select: {
        nome: true, nomeFantasia: true, cnpj: true, inscricaoEstadual: true, inscricaoMunicipal: true, vendeProduto: true, vendeServico: true, email: true, telefone: true, site: true,
        endereco: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, cep: true,
      },
    }),
    prisma.empresa.count({ where: { id: empresaId, logo: { not: null } } }),
  ]);
  return empresa && { ...empresa, logo: comLogo ? caminhoDoLogo(empresaId) : null };
}
