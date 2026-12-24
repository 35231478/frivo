/**
 * Comprovantes de pagamento em PDF (lib/financeiro/comprovantes): acha a conta de cada página, separa as páginas e grava.
 * A conta em aberto recebe a baixa com o valor e a data do comprovante (o que passa do saldo entra como juros ou multa,
 * como no Informar pagamento); a já paga sem comprovante só recebe a página. O arquivo não fica guardado: volta da tela no
 * confirmar, e cada página vira o comprovante do pagamento dela.
 */
import { PDFDocument } from "pdf-lib";
import { prisma } from "@/lib/prisma";
import { textosDoPdf } from "@/lib/importacoes/pagina-lancamento";
import { fornecedorDaConta } from "@/lib/financeiro/fornecedor";
import { condicoesDaFolha } from "@/lib/financeiro/sigilo-folha-server";
import { registrarPagamentoPagar } from "@/lib/financeiro/pagamento-pagar-server";
import { ErroConta } from "@/lib/financeiro/parcelas-server";
import { baixaFutura, msgBaixaFutura } from "@/lib/financeiro/baixa-futura";
import { jurosMultaDoPagamento } from "@/lib/financeiro/pagamento-pagar";
import { SEM_CONTA_NO_LOTE } from "@/lib/financeiro/conta-obrigatoria";
import {
  MAX_PAGINAS_COMPROVANTES, casarComprovantes, lerPagina, type ComprovanteDaPagina, type ContaParaComprovante, type ItemComprovante, type ResultadoComprovantes,
} from "@/lib/financeiro/comprovantes";

/** Pagamentos sem comprovante até aqui atrás: o arquivo do banco é de poucos dias */
const DIAS_PAGAS = 60;
const TETO_CONTAS = 2000;
const chave = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;

export class ErroComprovantes extends Error {}

const SELECT = {
  id: true, numero: true, descricao: true, saldoRestante: true, dataVencimento: true, linhaDigitavel: true, codigoBarrasBoleto: true, contaBancariaId: true,
  fornecedor: true, fornecedorCnpj: true, fornecedorCadastro: { select: { id: true, nome: true, documento: true, ativo: true } },
} as const;

async function contasParaComprovante(empresaId: string, semFolha: boolean): Promise<ContaParaComprovante[]> {
  const folha = semFolha ? [(await condicoesDaFolha(empresaId)).semFolha] : [];
  const desde = new Date(Date.now() - DIAS_PAGAS * 86_400_000);
  const semComprovante = { estornadoEm: null, comprovante: null, dataPagamento: { gte: desde } };
  const [abertas, pagas] = await Promise.all([
    prisma.contaPagar.findMany({ where: { empresaId, status: { in: ["PENDENTE", "VENCIDO", "PAGO_PARCIAL"] }, AND: folha }, select: SELECT, orderBy: { dataVencimento: "asc" }, take: TETO_CONTAS }),
    prisma.contaPagar.findMany({
      where: { empresaId, status: "PAGO_TOTAL", pagamentos: { some: semComprovante }, AND: folha },
      select: { ...SELECT, pagamentos: { where: semComprovante, orderBy: { dataPagamento: "desc" }, take: 1, select: { id: true, valor: true, dataPagamento: true } } },
      orderBy: { dataPagamento: "desc" }, take: TETO_CONTAS,
    }),
  ]);
  const linha = (c: (typeof abertas)[number], pg: ContaParaComprovante["pagamento"]): ContaParaComprovante => {
    const f = fornecedorDaConta(c);
    return {
      id: c.id, numero: c.numero, fornecedor: f.nome, documento: f.documento, descricao: c.descricao, saldo: Number(c.saldoRestante), vencimento: chave(c.dataVencimento),
      linhaDigitavel: c.linhaDigitavel, codigoBarras: c.codigoBarrasBoleto, contaBancariaId: c.contaBancariaId, pagamento: pg,
    };
  };
  return [
    ...abertas.map((c) => linha(c, null)),
    ...pagas.map((c) => linha(c, { id: c.pagamentos[0].id, valor: Number(c.pagamentos[0].valor), data: chave(c.pagamentos[0].dataPagamento)! })),
  ];
}

/** Lê o PDF e diz a conta de cada página. As contas vão só as citadas (achadas e opções) */
export async function lerComprovantes(empresaId: string, bytes: Uint8Array, semFolha: boolean): Promise<{ paginas: ComprovanteDaPagina[]; contas: ContaParaComprovante[] }> {
  const { textos, total } = await textosDoPdf(bytes);
  if (!total) throw new ErroComprovantes("Não foi possível abrir este PDF. Confira se ele não tem senha.");
  if (total > MAX_PAGINAS_COMPROVANTES) throw new ErroComprovantes(`O PDF tem ${total} páginas. Envie até ${MAX_PAGINAS_COMPROVANTES} por vez.`);
  const contas = await contasParaComprovante(empresaId, semFolha);
  // A página em branco (o verso) não entra
  const lidas = textos.map((t, i) => lerPagina(t, i + 1));
  const comTexto = lidas.filter((p) => p.texto.trim());
  const paginas = casarComprovantes(comTexto.length ? comTexto : lidas, contas);
  const citadas = new Set(paginas.flatMap((p) => [p.contaId, ...p.opcoes]));
  return { paginas, contas: contas.filter((c) => citadas.has(c.id)) };
}

/** Uma página do PDF, sozinha, como o comprovante é gravado (arquivo embutido) */
async function paginaSozinha(origem: PDFDocument, pagina: number): Promise<string> {
  const doc = await PDFDocument.create();
  const [p] = await doc.copyPages(origem, [pagina - 1]);
  doc.addPage(p);
  return `data:application/pdf;base64,${Buffer.from(await doc.save()).toString("base64")}`;
}

/** Grava as páginas confirmadas, uma transação por conta: a que não puder volta com o motivo, e as outras seguem */
export async function gravarComprovantes(p: { empresaId: string; usuarioId: string | null; bytes: Uint8Array; itens: ItemComprovante[]; contaBancariaId: string | null }): Promise<ResultadoComprovantes> {
  const origem = await PDFDocument.load(p.bytes).catch(() => { throw new ErroComprovantes("Não foi possível abrir este PDF. Confira se ele não tem senha."); });
  const r: ResultadoComprovantes = { feitas: [], ignoradas: [] };
  const vistas = new Set<string>();
  for (const it of p.itens) {
    const fora = (motivo: string) => r.ignoradas.push({ pagina: it.pagina, motivo });
    if (it.pagina > origem.getPageCount()) { fora("Página não encontrada no arquivo."); continue; }
    if (vistas.has(it.contaId)) { fora("Outra página já foi para esta conta."); continue; }
    vistas.add(it.contaId);
    if (baixaFutura(it.data)) { fora(msgBaixaFutura("Data do pagamento")); continue; }
    try {
      const comprovante = await paginaSozinha(origem, it.pagina);
      r.feitas.push(await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM contas_pagar WHERE id = ${it.contaId} AND empresa_id = ${p.empresaId} FOR UPDATE`;
        const c = await tx.contaPagar.findFirst({ where: { id: it.contaId, empresaId: p.empresaId }, select: { id: true, numero: true, status: true, saldoRestante: true, contaBancariaId: true } });
        if (!c) throw new ErroConta(404, "Conta não encontrada. Atualize a página.");
        const feita = { pagina: it.pagina, contaId: c.id, numero: c.numero };
        // Já registrado: na paga, o último sem comprovante; na paga em parte, o de mesmo valor e dia. Não baixa outra vez
        const dataPagamento = new Date(`${it.data}T00:00:00Z`), paga = c.status === "PAGO_TOTAL";
        const pg = await tx.pagamentoContaPagar.findFirst({
          where: { contaPagarId: c.id, estornadoEm: null, comprovante: null, ...(!paga && { valor: it.valor, dataPagamento }) }, orderBy: { dataPagamento: "desc" }, select: { id: true },
        });
        if (paga || pg) {
          if (!pg) throw new ErroConta(409, "Esta conta já está paga e com comprovante.");
          await tx.pagamentoContaPagar.update({ where: { id: pg.id }, data: { comprovante } });
          return { ...feita, baixada: false, juros: 0 };
        }
        const saida = p.contaBancariaId ?? c.contaBancariaId;
        if (!saida) throw new ErroConta(400, SEM_CONTA_NO_LOTE.pagar);
        const banco = (await tx.contaBancaria.findFirst({ where: { id: saida, empresaId: p.empresaId }, select: { nome: true } }))?.nome ?? null;
        const juros = jurosMultaDoPagamento(it.valor, Number(c.saldoRestante));
        await registrarPagamentoPagar(tx, {
          empresaId: p.empresaId, contaId: c.id,
          pagamento: {
            valor: it.valor, dataPagamento, contaBancariaId: saida, banco, comprovante, jurosMulta: juros,
            observacao: "Baixa pelo comprovante", usuarioId: p.usuarioId, conferirRepetida: true,
          },
        });
        return { ...feita, baixada: true, juros };
      }, { timeout: 20_000 }));
    } catch (e) {
      if (!(e instanceof ErroConta)) throw e; // o mês fechado é um ErroConta também
      fora(e.message);
    }
  }
  return r;
}
