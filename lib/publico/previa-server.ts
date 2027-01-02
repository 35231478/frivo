import { createHmac, timingSafeEqual } from "node:crypto";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { origemDe } from "@/lib/relatorio-envio/metadata";
import { juntar, metadataPublica, METADATA_NEUTRA } from "@/lib/publico/previa";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { servicoDaOs } from "@/lib/os/aceite";
import { formatarData } from "@/lib/utils";
import { tituloArquivoOrcamento } from "@/lib/orcamentos/proposta";
import { orcamentoCancelado, osCancelada, TITULO_CANCELADO } from "@/lib/publico/cancelado";
import { textoEmRevisao, textoLinkVencido } from "@/lib/publico/textos-do-link";
import { orcamentoVencidoNoLink, relatorioVencidoNoLink, SELECT_VALIDADE_ORCAMENTO } from "@/lib/publico/validade-server";
import { travaDoDesconto } from "@/lib/orcamentos/aprovacao-desconto";
import { tituloDoLimite } from "@/lib/publico/limite-do-link-server";
import { contaDoToken, conferirTokenDoBoleto } from "@/lib/financeiro/boleto-link";

/**
 * G5: a prévia (Open Graph) e o título das páginas públicas com o nome e o LOGO da empresa do documento. O logo fica
 * guardado como data URL no cadastro; a prévia precisa de um endereço próprio, então o endereço leva a empresa e uma
 * assinatura (HMAC com o segredo do Auth): só quem recebeu um link de documento da empresa chega ao logo, e o
 * endereço não deixa listar as empresas. Sem segredo configurado, a prévia sai sem a imagem.
 */
const ROTA_LOGO = "/api/publico/logo";

function segredo(): string | null {
  return process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? null;
}

const assinar = (chave: string, empresaId: string) =>
  createHmac("sha256", chave).update(`logo-publico:${empresaId}`).digest("base64url").slice(0, 32);

/** O endereço do logo da empresa para a prévia (relativo); null sem segredo */
export function caminhoDoLogo(empresaId: string): string | null {
  const chave = segredo();
  return chave ? `${ROTA_LOGO}?e=${encodeURIComponent(empresaId)}&s=${assinar(chave, empresaId)}` : null;
}

/** A assinatura do endereço do logo confere */
export function logoAssinado(empresaId: string | null, s: string | null): boolean {
  const chave = segredo();
  if (!chave || !empresaId || !s || empresaId.length > 64) return false;
  const a = Buffer.from(assinar(chave, empresaId));
  const b = Buffer.from(s);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** A origem da requisição (fora de uma requisição, como nos testes: null, e a prévia sai sem endereços absolutos) */
async function origemAtual(): Promise<string | null> {
  try { return origemDe(await headers()); } catch { return null; }
}

export const nomeDaEmpresa = (e: { nome: string; nomeFantasia: string | null }) => e.nomeFantasia?.trim() || e.nome;

/**
 * A metadata da página pública do documento da empresa `empresaId` (null = documento não achado: só o título).
 * `caminho`: o endereço da página, para o og:url.
 */
export async function metadataDaEmpresa(empresaId: string | null | undefined, p: { titulo: string; detalhe?: string | null; caminho?: string | null }): Promise<Metadata> {
  const limite = await tituloDoLimite();
  if (limite) return limite;
  const e = empresaId
    ? await prisma.empresa.findUnique({ where: { id: empresaId }, select: { id: true, nome: true, nomeFantasia: true, logo: true } })
    : null;
  if (!e) return metadataPublica({ titulo: p.titulo, empresa: null });
  const origem = await origemAtual();
  const logo = e.logo && origem ? caminhoDoLogo(e.id) : null;
  return metadataPublica({
    titulo: p.titulo, empresa: nomeDaEmpresa(e), detalhe: p.detalhe,
    logo: logo ? `${origem}${logo}` : null,
    url: origem && p.caminho ? `${origem}${p.caminho}` : null,
  });
}

export { METADATA_NEUTRA };

/** O link que não abre mais: o título da aba e a prévia dizem o mesmo que a página, com a empresa e nada do documento */
export const metadataLinkVencido = (empresaId: string | null | undefined, caminho?: string | null) => metadataDaEmpresa(empresaId, { titulo: textoLinkVencido().titulo, caminho });
export const metadataCancelado = (empresaId: string | null | undefined, caminho?: string | null) => metadataDaEmpresa(empresaId, { titulo: TITULO_CANCELADO, caminho });

/**
 * A prévia de um documento da OS (o aceite, o relatório): "Relatório de serviço - OS-4479", e na descrição a empresa,
 * o serviço, o local e a data da conclusão. `osId` null = documento não achado.
 */
export async function metadataDaOs(osId: string | null | undefined, p: { titulo?: (numero: string) => string; caminho?: string | null } = {}): Promise<Metadata> {
  const limite = await tituloDoLimite();
  if (limite) return limite;
  const os = osId
    ? await prisma.ordemServico.findUnique({
      where: { id: osId },
      select: {
        empresaId: true, numero: true, dataConclusao: true, unidade: { select: { nome: true } },
        atividades: { where: { status: { not: "CANCELADA" } }, select: { tipoOs: { select: { nome: true } } }, orderBy: { criadoEm: "asc" } },
      },
    })
    : null;
  const titulo = (p.titulo ?? tituloRelatorioDeServico)(os ? rotuloDaOs(os.numero) : "");
  if (!os) return metadataPublica({ titulo: titulo.replace(/\s+-\s*$/, ""), empresa: null });
  return metadataDaEmpresa(os.empresaId, {
    titulo, caminho: p.caminho,
    detalhe: juntar(servicoDaOs(os.atividades.map((a) => a.tipoOs?.nome), null) || null, os.unidade?.nome, os.dataConclusao ? formatarData(os.dataConclusao) : null),
  });
}

export const tituloRelatorioDeServico = (os: string) => `Relatório de serviço - ${os}`;

/** A prévia do link do relatório da OS pelo token público (/relatorio/<token>, /relatorio/os/<token>) */
export async function metadataDoRelatorioPorToken(token: string, caminho: string): Promise<Metadata> {
  const rel = token && token.length <= 200
    ? await prisma.relatorioOs.findUnique({ where: { tokenPublico: token }, select: { ordemServicoId: true, empresaId: true, ordemServico: { select: { status: true } } } })
    : null;
  if (rel && osCancelada(rel.ordemServico.status)) return metadataCancelado(rel.empresaId, caminho);
  if (rel && await relatorioVencidoNoLink(token)) return metadataLinkVencido(rel.empresaId, caminho);
  return metadataDaOs(rel?.ordemServicoId, { caminho });
}

/** A prévia do link do orçamento: "Orçamento 2026-0042" com a empresa (sem o cliente); cancelado, só "Documento cancelado" */
export async function metadataDoOrcamento(token: string): Promise<Metadata> {
  const o = token && token.length <= 200
    ? await prisma.orcamento.findUnique({ where: { tokenPublico: token }, select: { ...SELECT_VALIDADE_ORCAMENTO, codigo: true, status: true, nome: true, descontoAprovacao: true } })
    : null;
  const caminho = `/orcamento/${encodeURIComponent(token)}`;
  if (!o) return metadataPublica({ titulo: "Orçamento", empresa: null });
  if (orcamentoCancelado(o.status)) return metadataCancelado(o.empresaId, caminho);
  if (travaDoDesconto(o)) return metadataDaEmpresa(o.empresaId, { titulo: textoEmRevisao().titulo, caminho });
  if (await orcamentoVencidoNoLink(o)) return metadataLinkVencido(o.empresaId, caminho);
  return metadataDaEmpresa(o.empresaId, { titulo: tituloArquivoOrcamento(o.codigo), detalhe: o.nome, caminho });
}

/** A prévia do link do boleto: "Boleto - cobrança 123" com a empresa e o vencimento (sem valor) */
export async function metadataDoBoleto(token: string): Promise<Metadata> {
  const id = contaDoToken(token);
  const c = id
    ? await prisma.contaReceber.findFirst({ where: { id, excluidaEm: null, boletoId: { not: null } }, select: { numero: true, empresaId: true, boletoId: true, boletoVencimento: true, dataVencimento: true } })
    : null;
  if (!c?.boletoId || !conferirTokenDoBoleto(token, c.boletoId)) return metadataPublica({ titulo: "Boleto", empresa: null });
  const venc = c.boletoVencimento ?? c.dataVencimento;
  return metadataDaEmpresa(c.empresaId, { titulo: `Boleto - cobrança ${c.numero}`, detalhe: venc ? `Vencimento ${formatarData(venc)}` : null, caminho: `/boleto/${token}` });
}
