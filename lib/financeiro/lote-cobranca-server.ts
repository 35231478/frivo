import { PDFDocument } from "pdf-lib";
import { prisma } from "@/lib/prisma";
import { adaptadorDoBoleto } from "@/lib/bancos";
import { SEM_BOLETO, motivoSemCobranca, resumoLote, type ItemLote } from "@/lib/financeiro/acoes-lote";
import type { ItemFeito } from "@/lib/financeiro/lote-server";

/**
 * "Download de cobrança" das ações em lote (Contas a Receber, PR 7): os boletos das marcadas num PDF só. Cada boleto vem
 * do banco pelo MESMO caminho do "Download do boleto" da linha (o adaptador do banco do boleto) e as páginas são juntadas aqui, com
 * o pdf-lib que o Frivo já usa. A conta sem boleto emitido fica de fora, com o motivo (lib/financeiro/acoes-lote); a que o
 * banco não devolveu também, com o motivo dele. Nada é gravado: baixar o boleto não muda a conta.
 */
export interface ResultadoCobranca {
  /** O PDF com os boletos, na ordem dos ids; null quando nenhum veio */
  pdf: Uint8Array | null;
  feitas: ItemFeito[];
  ignoradas: { id: string; numero: string; motivo: string }[];
}

const NAO_ENCONTRADA = "Conta não encontrada. Atualize a página.";
/** Quantos boletos pedir ao banco ao mesmo tempo (o banco limita as chamadas por minuto) */
const EM_PARALELO = 4;

export async function cobrancasDoLote(p: { empresaId: string; ids: string[] }): Promise<ResultadoCobranca> {
  const ids = [...new Set(p.ids)];
  const linhas = await prisma.contaReceber.findMany({
    where: { id: { in: ids }, empresaId: p.empresaId, excluidaEm: null },
    select: { id: true, numero: true, status: true, boletoStatus: true, boletoId: true, boletoBanco: true, excluidaEm: true, valor: true },
  });
  const porId = new Map(linhas.map((l) => [l.id, l]));
  const itens: ItemLote[] = ids.map((id) => {
    const l = porId.get(id);
    if (!l) return { id, numero: id, motivo: NAO_ENCONTRADA, saldo: 0 };
    // Emitido sem o código do banco não tem o que baixar: conta como sem boleto
    return { id, numero: l.numero, motivo: motivoSemCobranca(l) ?? (l.boletoId ? null : SEM_BOLETO), saldo: 0 };
  });
  const resumo = resumoLote(itens);

  // Baixa do banco em levas pequenas; cada resposta guarda o lugar da conta (a ordem do PDF é a da seleção)
  const pdfs: (Uint8Array | null)[] = new Array(resumo.elegiveis.length).fill(null);
  const recusas = new Map<string, string>();
  for (let i = 0; i < resumo.elegiveis.length; i += EM_PARALELO) {
    await Promise.all(resumo.elegiveis.slice(i, i + EM_PARALELO).map(async (item, k) => {
      try {
        const conta = porId.get(item.id)!;
        const dataUrl = await adaptadorDoBoleto(conta.boletoBanco).pdf(p.empresaId, conta.boletoId!);
        pdfs[i + k] = Buffer.from(dataUrl.replace(/^data:application\/pdf;base64,/, ""), "base64");
      } catch (e) {
        recusas.set(item.id, `O banco não devolveu o boleto: ${(e as Error)?.message ?? "tente de novo"}`);
      }
    }));
  }

  const doc = await PDFDocument.create();
  const feitas: ItemFeito[] = [];
  for (const [k, item] of resumo.elegiveis.entries()) {
    const bytes = pdfs[k];
    if (!bytes) continue;
    try {
      const boleto = await PDFDocument.load(bytes);
      for (const pagina of await doc.copyPages(boleto, boleto.getPageIndices())) doc.addPage(pagina);
      feitas.push({ id: item.id, numero: item.numero, detalhe: "Boleto no PDF" });
    } catch {
      recusas.set(item.id, "O PDF do boleto veio ilegível do banco.");
    }
  }
  const ignoradas = [
    ...resumo.ignoradas.map((i) => ({ id: i.id, numero: i.numero, motivo: i.motivo! })),
    ...resumo.elegiveis.filter((i) => recusas.has(i.id)).map((i) => ({ id: i.id, numero: i.numero, motivo: recusas.get(i.id)! })),
  ];
  return { pdf: feitas.length ? await doc.save() : null, feitas, ignoradas };
}
