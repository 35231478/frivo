/**
 * O que falta desfazer para cancelar a venda, tudo de uma vez e na ordem em que se desfaz: o dinheiro, a nota, a fatura,
 * a conta solta e a OS. Quem decide se cancela continua sendo impactoOrcamento (lib/inativacao-server); isto é só a lista
 * que a janela mostra, para a pessoa não descobrir um impedimento por tentativa. Com contrato gerado a lista vem vazia:
 * nada ali libera o cancelamento, e a janela mostra o motivo no lugar.
 */
import { prisma } from "@/lib/prisma";
import { medicoesDaOrigem } from "@/lib/faturamento-os";
import { rotuloMedicao } from "@/lib/faturamento/fatura";
import { hrefContaReceber, hrefFatura, hrefObra, hrefOs } from "@/lib/financeiro/conta-receber-gestao";
import { rotuloSerieNf } from "@/lib/nfe/nota-nfe";
import { hrefNota } from "@/lib/nfse/central";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { obrasQueCobram } from "@/lib/projetos/obra-que-cobra-server";

export interface Obstaculo { texto: string; acao: string; href: string; modulo: "financeiro" | "ordens" | "projetos" }

const VALEM = ["ENVIANDO", "PROCESSANDO", "CONCLUIDO"] as const;

export async function obstaculosDoCancelamento(empresaId: string, id: string): Promise<Obstaculo[]> {
  const orc = await prisma.orcamento.findFirst({
    where: { id, empresaId },
    select: { status: true, contratoGerado: { select: { id: true } }, ordensServico: { select: { ordemServico: { select: { id: true, numero: true, chamadoNumero: true, status: true, emGarantia: true } } } } },
  });
  if (!orc || orc.contratoGerado || orc.status === "CONVERTIDA") return [];
  const faturas = await medicoesDaOrigem(prisma, { orcamentoId: id });
  const ids = faturas.map((f) => f.id);
  const daVenda = [{ orcamentoId: id }, { medicaoId: { in: ids } }];
  const contas = await prisma.contaReceber.findMany({
    where: { empresaId, excluidaEm: null, status: { notIn: ["CANCELADO", "PARCELADO"] }, OR: [...daVenda, { lancamento: { is: { OR: daVenda } } }] },
    select: { id: true, numero: true, status: true, valorRecebido: true, boletoStatus: true, medicaoId: true, lancamentoId: true },
    orderBy: { numero: "asc" },
  });
  const [nfse, nfe] = await Promise.all([
    prisma.notaFiscal.findMany({
      where: { empresaId, status: { in: [...VALEM] }, OR: [{ medicaoId: { in: ids } }, { contaReceberId: { in: contas.map((c) => c.id) } }] },
      select: { id: true, numero: true }, orderBy: { criadoEm: "asc" },
    }),
    prisma.notaFiscalProduto.findMany({
      where: { empresaId, entrada: false, status: { in: [...VALEM] }, OR: [{ orcamentoId: id }, { contaReceber: { is: { OR: daVenda } } }] },
      select: { serie: true, numero: true, status: true, valorTotal: true, devolucoes: { where: { status: "CONCLUIDO" }, select: { valorTotal: true } } }, orderBy: { numero: "asc" },
    }),
  ]);

  const lista: Obstaculo[] = [];
  const daConta = (c: (typeof contas)[number], texto: string) => lista.push({ texto: `${texto} ${c.numero}`, acao: "Abrir a conta", href: hrefContaReceber(c.id), modulo: "financeiro" });
  for (const c of contas) {
    if (c.status === "RECEBIDO" || Number(c.valorRecebido) > 0) daConta(c, "Recebimento na conta");
    if (c.boletoStatus === "EMITIDO") daConta(c, "Boleto emitido na conta");
  }
  for (const n of nfse) lista.push({ texto: n.numero ? `NFS-e ${n.numero} emitida` : "NFS-e em transmissão", acao: "Abrir a nota", href: hrefNota(n.id), modulo: "financeiro" });
  for (const n of nfe) {
    // Devolvida por inteiro: a mercadoria já voltou
    if (n.status === "CONCLUIDO" && Math.round((Number(n.valorTotal) - n.devolucoes.reduce((s, d) => s + Number(d.valorTotal), 0)) * 100) <= 0) continue;
    lista.push({ texto: `NF-e ${rotuloSerieNf(n.serie, n.numero)} ${n.status === "CONCLUIDO" ? "emitida" : "em transmissão"}`, acao: "Abrir as notas", href: "/financeiro/notas-fiscais?tipo=nfe", modulo: "financeiro" });
  }
  for (const f of faturas) lista.push({ texto: `${rotuloMedicao(f)} em aberto`, acao: "Abrir a fatura", href: hrefFatura(f.id), modulo: "financeiro" });
  // Conta que não é de fatura nenhuma: a prevista sai junto com a venda; as outras se cancelam antes
  for (const c of contas) {
    if (!c.medicaoId && !c.lancamentoId && c.status !== "PREVISTO" && c.status !== "RECEBIDO") daConta(c, "Conta a receber");
  }
  const obra = (await obrasQueCobram(empresaId, [id])).get(id);
  if (obra) lista.push({ texto: `Obra ${obra.numero} cobra este orçamento`, acao: "Abrir a obra", href: hrefObra(obra.id), modulo: "projetos" });
  if (orc.status === "APROVADO") for (const { ordemServico: os } of orc.ordensServico) {
    if (os.status !== "CANCELADA" && !os.emGarantia) lista.push({ texto: `${rotuloDaOs(os.chamadoNumero ?? os.numero)} vinculada`, acao: "Abrir a OS", href: hrefOs(os.id), modulo: "ordens" });
  }
  return lista;
}
