/**
 * FRIVO IA, FASE 2 — o que a leitura do documento ganha no servidor, sempre dentro da empresa da sessão:
 *  - o fornecedor cadastrado com aquele CNPJ (gravado só com dígitos; cadastros antigos podem estar com máscara,
 *    como em Notas de compra);
 *  - o aviso quando a NF-e foi emitida para outro CNPJ (mesma raiz = a própria empresa ou uma filial).
 * Nada é gravado aqui: a conta só nasce no Salvar da Nova despesa.
 */
import { prisma } from "@/lib/prisma";
import { formatarCpfCnpj } from "@/lib/utils";
import { mesmaRaizCnpj } from "@/lib/compras/nfe";
import { camposDaLeitura, CAMPOS_CONFERIR, type CampoDocumento, type LeituraDocumento } from "@/lib/financeiro/documento-despesa";

export interface LeituraCompleta {
  leitura: LeituraDocumento;
  lidos: CampoDocumento[];
  naoLidos: CampoDocumento[];
  conferir: readonly CampoDocumento[];
  /** O fornecedor da empresa com o CNPJ lido; null = não cadastrado (ou o documento não trouxe o CNPJ) */
  fornecedor: { id: string; nome: string; ativo: boolean } | null;
  avisos: string[];
}

export async function completarLeitura(empresaId: string, leitura: LeituraDocumento): Promise<LeituraCompleta> {
  const doc = leitura.fornecedorDocumento;
  const [fornecedor, empresa] = await Promise.all([
    doc ? prisma.fornecedor.findFirst({
      where: { empresaId, documento: { in: [...new Set([doc, formatarCpfCnpj(doc)])] } },
      select: { id: true, nome: true, ativo: true },
    }) : null,
    leitura.tipo === "NFE" ? prisma.empresa.findUnique({ where: { id: empresaId }, select: { cnpj: true } }) : null,
  ]);
  const avisos: string[] = [];
  // No XML o destinatário sempre vem; na leitura por IA, só avisa quando ela leu o destinatário (sem ler, não acusa)
  if (empresa && (leitura.origem === "xml_nfe" || leitura.destinatarioDocumento) && !mesmaRaizCnpj(leitura.destinatarioDocumento, empresa.cnpj)) {
    avisos.push(`Esta NF-e foi emitida para ${leitura.destinatarioDocumento ? `o CNPJ/CPF ${formatarCpfCnpj(leitura.destinatarioDocumento)}` : "outro destinatário"}, não para a sua empresa. Confira antes de salvar.`);
  }
  if (fornecedor && !fornecedor.ativo) avisos.push(`O fornecedor ${fornecedor.nome} está inativo no cadastro.`);
  const { lidos, naoLidos } = camposDaLeitura(leitura);
  // Valor e vencimento sempre; o que a IA leu com dúvida, também
  const conferir = [...new Set([...CAMPOS_CONFERIR, ...(leitura.duvidosos ?? []).filter((c) => lidos.includes(c))])];
  return { leitura, lidos, naoLidos, conferir, fornecedor, avisos };
}
