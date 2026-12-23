/**
 * Os dados de faturamento da assinatura (Plano e faturamento › Dados de faturamento) e as notas das faturas.
 * Razão social, CNPJ e endereço são os do cadastro da empresa: um lugar só, a mudança vale para o sistema todo. O e-mail
 * que recebe a cobrança é da assinatura. O Asaas recebe a mudança antes de gravar: recusou, nada muda aqui.
 */
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { cnpjValido, digitos } from "@/lib/documento";
import { MSG_CNPJ_EM_USO, formatarCnpj } from "@/lib/empresa/criar-empresa";
import { comCodigoIbge } from "@/lib/municipios/municipios-server";
import { ErroAsaas, gatewayAsaas } from "@/lib/assinatura/asaas";
import { CAMPOS_DE_FATURAMENTO, clienteDoAsaas } from "@/lib/assinatura/cliente-asaas";
import { registrarEvento } from "@/lib/assinatura/cupons-servidor";
import { ErroAssinatura } from "@/lib/assinatura/erro";

const texto = (max: number) => z.string().trim().max(max, `Até ${max} caracteres.`);
const esquema = z.object({
  nome: texto(150).min(2, "Informe a razão social."),
  cnpj: texto(20),
  emailCobranca: texto(150).toLowerCase().email("E-mail inválido: confira o endereço."),
  cep: texto(10), endereco: texto(150), numero: texto(20), complemento: texto(100), bairro: texto(100), cidade: texto(100),
  estado: texto(2).toUpperCase(),
});

export async function salvarDadosDeFaturamento(empresaId: string, corpo: unknown, autorNome: string | null = null) {
  const lido = esquema.safeParse(corpo);
  if (!lido.success) {
    const e = lido.error.issues[0];
    throw new ErroAssinatura(e.message, 400, String(e.path[0] ?? ""));
  }
  const { emailCobranca, ...d } = lido.data;
  const [empresa, a] = await Promise.all([
    prisma.empresa.findUnique({ where: { id: empresaId }, select: CAMPOS_DE_FATURAMENTO }),
    prisma.assinaturaFrivo.findUnique({ where: { empresaId }, select: { id: true, asaasClienteId: true, emailCobranca: true } }),
  ]);
  if (!empresa || !a) throw new ErroAssinatura("A empresa ainda não tem assinatura.", 409);
  // O CNPJ de antes, mesmo antigo e inválido, continua salvando o resto (a regra de Dados da empresa)
  const mudouCnpj = digitos(d.cnpj) !== digitos(empresa.cnpj);
  if (mudouCnpj && !cnpjValido(d.cnpj)) throw new ErroAssinatura("CNPJ inválido.", 400, "cnpj");
  const cnpj = mudouCnpj ? formatarCnpj(d.cnpj) : empresa.cnpj;
  if (mudouCnpj && await prisma.empresa.count({ where: { cnpj, id: { not: empresaId } } })) throw new ErroAssinatura(MSG_CNPJ_EM_USO, 409, "cnpj");

  const nova = { ...empresa, ...d, cnpj };
  // Igual ao e-mail da empresa = sem e-mail próprio (acompanha o cadastro)
  const proprio = emailCobranca === empresa.email.trim().toLowerCase() ? null : emailCobranca;
  const gw = gatewayAsaas();
  if (gw && a.asaasClienteId) {
    try {
      await gw.atualizarCliente(a.asaasClienteId, clienteDoAsaas(empresaId, nova, proprio));
    } catch (e) {
      if (e instanceof ErroAsaas) throw new ErroAssinatura(e.message, e.status);
      throw e;
    }
  }
  const endereco = { cep: d.cep, endereco: d.endereco, numero: d.numero, complemento: d.complemento, bairro: d.bairro, cidade: d.cidade, estado: d.estado };
  const dados = await comCodigoIbge({ nome: d.nome, ...(mudouCnpj ? { cnpj } : {}), ...endereco }, empresa);
  try {
    await prisma.$transaction([
      prisma.empresa.update({ where: { id: empresaId }, data: dados }),
      prisma.assinaturaFrivo.update({ where: { id: a.id }, data: { emailCobranca: proprio } }),
    ]);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new ErroAssinatura(MSG_CNPJ_EM_USO, 409, "cnpj");
    throw e;
  }
  await registrarEvento(prisma, empresaId, "FATURAMENTO", "Dados de faturamento alterados.", autorNome);
}

/**
 * O cadastro da empresa mudou em Dados da empresa: leva ao Asaas (quem é cobrado e quem recebe). Sem assinatura no
 * Asaas, nada a fazer. Não derruba quem chamou: o cadastro da empresa não depende do Asaas.
 */
export async function sincronizarClienteDoAsaas(empresaId: string): Promise<void> {
  try {
    const gw = gatewayAsaas();
    if (!gw || gw.modo !== "real") return;
    const a = await prisma.assinaturaFrivo.findUnique({
      where: { empresaId }, select: { asaasClienteId: true, emailCobranca: true, empresa: { select: CAMPOS_DE_FATURAMENTO } },
    });
    if (a?.asaasClienteId) await gw.atualizarCliente(a.asaasClienteId, clienteDoAsaas(empresaId, a.empresa, a.emailCobranca));
  } catch (e) {
    console.error("[assinatura] cadastro no Asaas não atualizado", empresaId, e instanceof Error ? e.message : e);
  }
}

/** As notas fiscais autorizadas das faturas DESTA empresa: { [id da fatura]: link do PDF }. */
export async function notasDasFaturas(empresaId: string): Promise<Record<string, string>> {
  const gw = gatewayAsaas();
  const a = await prisma.assinaturaFrivo.findUnique({ where: { empresaId }, select: { id: true, asaasClienteId: true } });
  if (!gw || !a?.asaasClienteId) return {};
  let notas;
  try {
    notas = await gw.notasDoCliente(a.asaasClienteId);
  } catch (e) {
    if (e instanceof ErroAsaas) throw new ErroAssinatura(e.message, e.status);
    throw e;
  }
  if (!notas.length) return {};
  // Só faturas desta assinatura: o que o Asaas devolver a mais não sai daqui
  const minhas = await prisma.cobrancaFrivo.findMany({ where: { assinaturaId: a.id, asaasCobrancaId: { in: notas.map((n) => n.cobrancaId) } }, select: { id: true, asaasCobrancaId: true } });
  const url = new Map(notas.map((n) => [n.cobrancaId, n.url]));
  return Object.fromEntries(minhas.map((c) => [c.id, url.get(c.asaasCobrancaId)!]));
}
