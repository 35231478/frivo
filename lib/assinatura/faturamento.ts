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
import { notaEmAndamento, notaValendo } from "@/lib/assinatura/nota-regras";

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
  if (mudouCnpj && !cnpjValido(d.cnpj)) throw new ErroAssinatura("CNPJ inválido: confira os dígitos.", 400, "cnpj");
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

export interface NotasDaEmpresa {
  /** { [id da fatura]: link do PDF }, só as emitidas. */
  notas: Record<string, string>;
  /** { [id da fatura]: número da nota }. */
  numeros: Record<string, string>;
  /** As faturas pagas cuja nota está sendo emitida. */
  emEmissao: string[];
}

/**
 * As notas fiscais das faturas DESTA empresa. As da emissão automática estão gravadas aqui (aviso e conferência diária);
 * o Asaas só é consultado pelas faturas pagas que ainda não têm nota gravada (ex.: emitida à mão no painel do Asaas).
 * A recusa não aparece para a empresa: para ela, a nota ainda não foi emitida.
 */
export async function notasDasFaturas(empresaId: string): Promise<NotasDaEmpresa> {
  const r: NotasDaEmpresa = { notas: {}, numeros: {}, emEmissao: [] };
  const gw = gatewayAsaas();
  const a = await prisma.assinaturaFrivo.findUnique({ where: { empresaId }, select: { id: true, asaasClienteId: true } });
  if (!gw || !a) return r;
  const [faturas, gravadas] = await Promise.all([
    prisma.cobrancaFrivo.findMany({ where: { assinaturaId: a.id }, select: { id: true, asaasCobrancaId: true, situacao: true } }),
    notasGravadas(empresaId),
  ]);
  const juntar = (id: string, url: string, numero: string | null) => { r.notas[id] = url; if (numero) r.numeros[id] = numero; };
  const situacaoDa = new Map(faturas.map((f) => [f.id, f.situacao]));
  for (const n of gravadas) {
    if (!situacaoDa.has(n.cobrancaId)) continue;
    if (notaValendo(n.situacao) && n.pdfUrl) juntar(n.cobrancaId, n.pdfUrl, n.numero);
    else if (situacaoDa.get(n.cobrancaId) === "PAGA" && (notaEmAndamento(n.situacao) || notaValendo(n.situacao))) r.emEmissao.push(n.cobrancaId);
  }
  const faltam = new Map(faturas.filter((f) => f.situacao === "PAGA" && !r.notas[f.id]).map((f) => [f.asaasCobrancaId, f.id]));
  if (!a.asaasClienteId || !faltam.size) return r;
  let noAsaas;
  try {
    noAsaas = await gw.notasDoCliente(a.asaasClienteId);
  } catch (e) {
    // Com notas para mostrar, o Asaas fora do ar não esconde as que já estão aqui
    if (Object.keys(r.notas).length) return r;
    if (e instanceof ErroAsaas) throw new ErroAssinatura(e.message, e.status);
    throw e;
  }
  // Só faturas desta assinatura: o que o Asaas devolver a mais não sai daqui
  for (const n of noAsaas) {
    const id = faltam.get(n.cobrancaId);
    if (id && !r.notas[id]) { juntar(id, n.url, n.numero); r.emEmissao = r.emEmissao.filter((x) => x !== id); }
  }
  return r;
}

/** As notas gravadas da empresa; antes de o SQL da nota ser aplicado, nenhuma. */
async function notasGravadas(empresaId: string) {
  try {
    return await prisma.notaFrivo.findMany({ where: { empresaId }, select: { cobrancaId: true, situacao: true, pdfUrl: true, numero: true } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && (e.code === "P2021" || e.code === "P2022")) return [];
    throw e;
  }
}
