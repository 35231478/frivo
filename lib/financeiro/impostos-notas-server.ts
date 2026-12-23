/**
 * Impostos por nota no servidor (regras em impostos-notas.ts): as NFS-e autorizadas da empresa no período (pela data
 * da autorização), com a fatura de cada uma lida como a emissão a lê (os itens na ordem, o desconto e as alíquotas das
 * retenções). Sem período na URL, o mês de hoje (as guias são mensais). Permissão Financeiro › Fiscal.
 */
import { prisma } from "@/lib/prisma";
import { lerPeriodo, periodoTela } from "@/lib/periodo";
import { chaveDiaBR } from "@/lib/fuso";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { rotuloMedicao } from "@/lib/faturamento/fatura";
import { faixaDaColuna, type Db } from "@/lib/financeiro/movimentos-server";
import { RETENCOES } from "@/lib/financeiro/retencoes";
import {
  federaisDaNota, federaisPorItem, filtroIssDaUrl, montarImpostosNotas, type Federais, type NotaImpostosEntrada,
} from "@/lib/financeiro/impostos-notas";

type Sp = Record<string, string | undefined>;
const ALIQUOTAS = Object.fromEntries(RETENCOES.map((r) => [r.campo, true])) as Record<(typeof RETENCOES)[number]["campo"], true>;

export async function impostosNotasDaEmpresa(empresaId: string, sp: Sp, agora: Date = new Date(), db: Db = prisma) {
  const periodo = lerPeriodo(sp, agora, { permitirTodos: true });
  const faixa = faixaDaColuna(periodo);
  // Todo o período: sem condição de data (um OR com o filtro vazio não acha nada)
  const datas = periodo.dias ? { OR: [faixa("autorizadaEm"), { AND: [{ autorizadaEm: null }, faixa("criadoEm")] }] } : {};
  const notas = await db.notaFiscal.findMany({
    where: { empresaId, status: "CONCLUIDO", ...datas },
    orderBy: [{ autorizadaEm: "asc" }, { id: "asc" }],
    select: {
      id: true, numero: true, autorizadaEm: true, criadoEm: true, valorServicos: true, valorDesconto: true, aliquotaIss: true, issRetido: true,
      clienteId: true, tomadorNome: true, cliente: { select: { nome: true, nomeFantasia: true } },
      itens: { select: { medicaoItemId: true } },
      medicao: {
        select: {
          id: true, numero: true, avulsa: true, empresaId: true, valorTotal: true, valorLiquido: true, ...ALIQUOTAS,
          itens: { orderBy: { ordem: "asc" }, select: { id: true, tipo: true, valorTotal: true } },
        },
      },
    },
  });
  // As federais de cada item, uma vez por fatura
  const porFatura = new Map<string, Map<string, Federais>>();
  const entradas: NotaImpostosEntrada[] = notas.map((n) => {
    const m = n.medicao && n.medicao.empresaId === empresaId ? n.medicao : null;
    let federais: Federais = { pis: 0, cofins: 0, ir: 0, csll: 0, inss: 0 };
    if (m) {
      if (!porFatura.has(m.id)) {
        porFatura.set(m.id, federaisPorItem({
          valorTotal: Number(m.valorTotal), valorLiquido: Number(m.valorLiquido),
          itens: m.itens.map((i) => ({ id: i.id, tipo: i.tipo, valorTotal: Number(i.valorTotal) })),
          retencoes: Object.fromEntries(RETENCOES.map((r) => [r.campo, m[r.campo] == null ? null : Number(m[r.campo])])),
        }));
      }
      federais = federaisDaNota(n.itens.map((i) => i.medicaoItemId), porFatura.get(m.id)!);
    }
    return {
      id: n.id, numero: n.numero, dia: chaveDiaBR(n.autorizadaEm ?? n.criadoEm), clienteId: n.clienteId,
      cliente: nomeExibido(n.cliente),
      fatura: m ? { id: m.id, rotulo: rotuloMedicao(m) } : null,
      valorServicos: Number(n.valorServicos), valorDesconto: Number(n.valorDesconto), aliquotaIss: n.aliquotaIss == null ? null : Number(n.aliquotaIss),
      issRetido: n.issRetido, federais,
    };
  });
  const filtro = filtroIssDaUrl(sp.iss);
  return { periodo: periodoTela(periodo), filtro, ...montarImpostosNotas(entradas, filtro) };
}
