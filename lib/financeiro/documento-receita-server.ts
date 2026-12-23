/**
 * NOVA RECEITA › PREENCHER COM A AJUDA DA IA: o que a leitura (documento-receita.ts) precisa do banco, sempre dentro da
 * empresa da sessão. O cliente pelo CPF/CNPJ (com ou sem pontuação no cadastro), os avisos e as contas já lançadas.
 */
import { prisma } from "@/lib/prisma";
import { mesmaRaizCnpj } from "@/lib/compras/nfe";
import { clienteComMesmoDocumento } from "@/lib/clientes/documento-server";
import { formatarCpfCnpj, formatarMoeda } from "@/lib/utils";
import { chaveDiaCivil } from "@/lib/fuso";
import { nomeLegivel } from "@/lib/financeiro/documento-despesa";
import { camposDaLeituraReceita, nomeDoDocumentoReceita, type CampoReceita, type LeituraReceita } from "@/lib/financeiro/documento-receita";
import { nomeExibido } from "@/lib/clientes/nome-exibido";

export interface ContaJaLancada {
  id: string;
  numero: string;
  descricao: string;
  valor: number;
  vencimento: string | null;
  /** "nota": a nota lida está ligada a esta conta; "numero": a conta tem o mesmo número de documento e cliente */
  motivo: "nota" | "numero";
}

export interface LeituraReceitaCompleta {
  leitura: LeituraReceita;
  lidos: CampoReceita[];
  naoLidos: CampoReceita[];
  conferir: CampoReceita[];
  cliente: { id: string; nome: string; ativo: boolean } | null;
  duplicadas: ContaJaLancada[];
  avisos: string[];
}

/** Valor e vencimento: sempre conferidos pela pessoa */
const CONFERIR: CampoReceita[] = ["valor", "vencimento"];

export async function completarLeituraReceita(empresaId: string, leitura: LeituraReceita): Promise<LeituraReceitaCompleta> {
  const doc = leitura.clienteDocumento;
  const [achado, empresa] = await Promise.all([
    doc ? clienteComMesmoDocumento(empresaId, doc) : null,
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { cnpj: true } }),
  ]);
  const cliente = achado
    ? await prisma.cliente.findFirst({ where: { id: achado.id, empresaId }, select: { id: true, nome: true, nomeFantasia: true, ativo: true } })
    : null;
  const nomeDoc = nomeDoDocumentoReceita(leitura);
  const avisos: string[] = [];
  if (leitura.emitenteDocumento && empresa?.cnpj && !mesmaRaizCnpj(leitura.emitenteDocumento, empresa.cnpj)) {
    avisos.push(`A ${nomeDoc} foi emitida pelo CNPJ ${formatarCpfCnpj(leitura.emitenteDocumento)}, não pela empresa. Confira antes de salvar.`);
  }
  if (leitura.homologacao) avisos.push(`A ${nomeDoc} é de homologação (teste), sem valor fiscal.`);
  if (doc && !cliente) {
    const nome = nomeLegivel(leitura.clienteNome);
    avisos.push(`Cliente ${nome ? `${nome} ` : ""}(${formatarCpfCnpj(doc)}) fora do cadastro: cadastre e escolha no campo Cliente.`);
  }
  if (cliente && !cliente.ativo) avisos.push(`O cliente ${nomeExibido(cliente)} está inativo no cadastro.`);
  if (leitura.valor != null && leitura.valorLiquido != null && leitura.valorLiquido < leitura.valor - 0.009) {
    avisos.push(`Valor líquido da nota: ${formatarMoeda(leitura.valorLiquido)} (com retenções). Informe as retenções na conta.`);
  }
  const duplicadas = await contasJaLancadas(empresaId, leitura, cliente?.id ?? null);
  const { lidos, naoLidos } = camposDaLeituraReceita(leitura);
  const conferir = [...new Set([...CONFERIR, ...leitura.duvidosos])].filter((c) => lidos.includes(c));
  return {
    leitura, lidos, naoLidos, conferir, duplicadas, avisos,
    cliente: cliente ? { id: cliente.id, nome: nomeExibido(cliente), ativo: cliente.ativo } : null,
  };
}

/**
 * A conta a receber que já existe para este documento: a NFS-e emitida pelo Frivo fica ligada à conta (notas_fiscais),
 * e a receita lançada à mão leva o número em "Código de referência". Só avisa; quem decide é a pessoa, no Salvar.
 */
async function contasJaLancadas(empresaId: string, l: LeituraReceita, clienteId: string | null): Promise<ContaJaLancada[]> {
  const numero = l.numeroDocumento?.trim();
  if (!numero) return [];
  const [porNota, porNumero] = await Promise.all([
    l.tipo === "NFSE" || l.tipo === "NFE"
      ? prisma.notaFiscal.findMany({
          where: { empresaId, numero, contaReceberId: { not: null }, ...(clienteId && { contaReceber: { clienteId } }) },
          select: { contaReceber: { select: { id: true, numero: true, descricao: true, valor: true, dataVencimento: true } } },
          take: 5,
        })
      : [],
    clienteId
      ? prisma.contaReceber.findMany({
          where: { empresaId, clienteId, codigoReferencia: numero, status: { notIn: ["CANCELADO", "PARCELADO"] } },
          select: { id: true, numero: true, descricao: true, valor: true, dataVencimento: true },
          take: 5,
        })
      : [],
  ]);
  const vistas = new Set<string>();
  const lista: ContaJaLancada[] = [];
  const somar = (c: { id: string; numero: string; descricao: string; valor: unknown; dataVencimento: Date | null } | null, motivo: ContaJaLancada["motivo"]) => {
    if (!c || vistas.has(c.id)) return;
    vistas.add(c.id);
    lista.push({ id: c.id, numero: c.numero, descricao: c.descricao, valor: Number(c.valor), vencimento: c.dataVencimento ? chaveDiaCivil(c.dataVencimento) : null, motivo });
  };
  porNota.forEach((n) => somar(n.contaReceber, "nota"));
  porNumero.forEach((c) => somar(c, "numero"));
  return lista;
}
