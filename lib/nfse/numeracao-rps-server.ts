/**
 * Série e numeração do RPS/DPS no emissor: lê o cadastro da empresa da sessão (GET /empresa/{cnpj}) e muda só a numeração
 * (PATCH só com nfse.config.rps.numeracao, como a documentação do PlugNotas ensina). Nada é gravado no Frivo.
 */
import { prisma } from "@/lib/prisma";
import { ErroFiscal } from "@/lib/nfse/emitente-server";
import { consultarEmpresa, emiteNoPadraoNacional, gravarNumeracaoRps } from "@/lib/nfse/plugnotas";
import { erroNumeracaoRps, lerNumeracaoRps, type NumeracaoRps } from "@/lib/nfse/numeracao-rps";
import type { Ambiente } from "@/lib/nfse/regras";

export interface NumeracaoTela extends NumeracaoRps { ambiente: Ambiente; nacional: boolean }

async function emitente(empresaId: string) {
  const f = await prisma.empresaFiscal.findUnique({ where: { empresaId }, select: { emitenteCnpj: true, emitenteAmbiente: true } });
  if (!f?.emitenteCnpj || !f.emitenteAmbiente) throw new ErroFiscal("A série aparece depois de salvar os dados fiscais e o certificado.", 409);
  return { cnpj: f.emitenteCnpj, ambiente: f.emitenteAmbiente as Ambiente };
}

async function ler(cnpj: string, ambiente: Ambiente): Promise<NumeracaoTela> {
  const e = await consultarEmpresa(ambiente, cnpj);
  if (!e) throw new ErroFiscal("A empresa não está cadastrada no emissor de NFS-e. Salve os dados fiscais de novo.", 409);
  return { ...lerNumeracaoRps(e), ambiente, nacional: emiteNoPadraoNacional(e) };
}

export async function carregarNumeracaoRps(empresaId: string): Promise<NumeracaoTela> {
  const { cnpj, ambiente } = await emitente(empresaId);
  return ler(cnpj, ambiente);
}

export async function salvarNumeracaoRps(empresaId: string, p: { serie: string; numero: number }): Promise<NumeracaoTela | { erro: string; campo: string }> {
  const { cnpj, ambiente } = await emitente(empresaId);
  const atual = await ler(cnpj, ambiente);
  const e = erroNumeracaoRps(p, atual.nacional);
  if (e) return e;
  await gravarNumeracaoRps(ambiente, cnpj, { serie: p.serie.trim(), numero: p.numero });
  return ler(cnpj, ambiente);
}
