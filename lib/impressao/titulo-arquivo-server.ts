/**
 * O título das rotas de impressão é o nome sugerido ao salvar em PDF. Antes saía "Imprimir Relatório da OS | Frivo";
 * agora "Relatório REL-901 - OS-1180 - Clínica Vitta", sem a marca do produto (title.absolute). O orçamento já fazia
 * assim (lib/orcamentos/documento-server).
 */
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { limparNomeArquivo } from "@/lib/orcamentos/proposta";
import { rotuloDocumentoMedicao } from "@/lib/faturamento/fatura";
import { medicaoCancelada, osCancelada, TITULO_CANCELADO } from "@/lib/publico/cancelado";
import { textoLinkVencido } from "@/lib/publico/textos-do-link";
import { medicaoVencidaNoLink, relatorioVencidoNoLink } from "@/lib/publico/validade-server";

const SEM_INDICE = { index: false, follow: false } as const;

/** As partes não vazias, com " - " entre elas; sem nenhuma, o nome genérico */
export function tituloDeArquivo(partes: (string | null | undefined)[], padrao: string): Metadata {
  const nome = partes.map((p) => (p ?? "").trim()).filter(Boolean).join(" - ");
  return { title: { absolute: nome ? limparNomeArquivo(nome) : padrao }, robots: SEM_INDICE };
}

/** "Relatório REL-901 - OS-1180 - Cliente" (o mesmo nome no link do relatório e no da OS) */
export async function metadataImpressaoRelatorio(token: string): Promise<Metadata> {
  const r = await prisma.relatorioOs.findUnique({
    where: { tokenPublico: token },
    select: { numero: true, ordemServico: { select: { numero: true, status: true, cliente: { select: { nome: true } } } } },
  });
  // SEG-12: OS cancelada, nem o título leva o nome do cliente
  if (r && osCancelada(r.ordemServico.status)) return tituloDeArquivo([], TITULO_CANCELADO);
  // Relatório único (d): o número é o da OS ("Relatório OS-1287 - Cliente"); o REL-n fica só no banco
  if (r && await relatorioVencidoNoLink(token)) return tituloDeArquivo([], textoLinkVencido().titulo);
  return tituloDeArquivo(r ? [`Relatório ${r.ordemServico.numero}`, r.ordemServico.cliente?.nome] : [], "Relatório");
}

/** O mesmo nome, na tela de quem tem login; só da empresa da sessão */
export async function metadataImpressaoRelatorioDaOs(id: string, empresaId: string | undefined): Promise<Metadata> {
  const os = empresaId
    ? await prisma.ordemServico.findFirst({ where: { id, empresaId }, select: { numero: true, cliente: { select: { nome: true } } } })
    : null;
  return tituloDeArquivo(os ? [`Relatório ${os.numero}`, os.cliente?.nome] : [], "Relatório");
}

/** "Fatura 0001 - Cliente" */
export async function metadataImpressaoMedicao(token: string, comoFatura = false): Promise<Metadata> {
  const m = await prisma.medicao.findUnique({
    where: { tokenPublico: token },
    select: { numero: true, avulsa: true, status: true, empresaId: true, clienteId: true, criadoEm: true, dataEnvio: true, linkEnviadoEm: true, cliente: { select: { nome: true } } },
  });
  if (m && medicaoCancelada(m.status)) return tituloDeArquivo([], TITULO_CANCELADO);
  if (m && await medicaoVencidaNoLink(m)) return tituloDeArquivo([], textoLinkVencido().titulo);
  // PC2-12: impressa pelo portal, a medição é a "Fatura 9001"
  return tituloDeArquivo(m ? [rotuloDocumentoMedicao(m), m.cliente.nome] : [], "Fatura");
}

/** "Recibo CR-900 - Pagador", só da empresa de quem está logado */
/** O recibo do pagamento (Contas a pagar): "Recibo CP-12 - Fornecedor" */
export async function metadataImpressaoReciboPagar(id: string, empresaId: string | undefined): Promise<Metadata> {
  const c = empresaId
    ? await prisma.contaPagar.findFirst({ where: { id, empresaId }, select: { numero: true, fornecedor: true, fornecedorCadastro: { select: { nome: true } } } })
    : null;
  return tituloDeArquivo(c ? [`Recibo ${c.numero}`, c.fornecedorCadastro?.nome ?? c.fornecedor] : [], "Recibo");
}

export async function metadataImpressaoRecibo(id: string, empresaId: string | undefined): Promise<Metadata> {
  const c = empresaId
    ? await prisma.contaReceber.findFirst({ where: { id, empresaId }, select: { numero: true, cliente: { select: { nome: true } } } })
    : null;
  return tituloDeArquivo(c ? [`Recibo ${c.numero}`, ...(c.cliente ? [c.cliente.nome] : [])] : [], "Recibo");
}
