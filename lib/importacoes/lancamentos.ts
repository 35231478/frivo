/**
 * IMPORTAÇÕES como no Conta Azul (auditoria de 23/12, linhas 252 a 259) — as regras puras dos lançamentos de um arquivo:
 *  - o documento da própria empresa (ela emitiu a nota) entra como receita; "Transformar em" troca uma pela outra;
 *  - a leitura guardada é sempre a mesma (LeituraDocumento): quem emitiu e quem recebeu. Na receita, o cliente é quem
 *    recebeu (`leituraReceitaDe`);
 *  - as regras próprias de Importações (nome, até 10 condições e ordem) antes das da conciliação.
 */
import { ErroXmlRecebido, lerNfseNacional } from "@/lib/notas-recebidas/regras";
import { TAMANHO_MAX_XML, mesmaRaizCnpj } from "@/lib/compras/nfe";
import { centavos, leituraVazia, lerDocumentoSemIa, tipoDoArquivo, type LeituraDocumento, type ResultadoSemIa, type TipoDocumento } from "@/lib/financeiro/documento-despesa";
import { leituraReceitaVazia, type CampoReceita, type LeituraReceita, type TipoDocumentoReceita } from "@/lib/financeiro/documento-receita";
import { condicaoVale } from "@/lib/financeiro/conciliacao-regras";
import { automacoesEmOrdem, type Automacao } from "@/lib/financeiro/conciliacao";
import { chaveDiaBR } from "@/lib/fuso";
import { formatarCpfCnpj } from "@/lib/utils";
import { contraparteDaLeitura, type TipoLancamentoFila } from "@/lib/importacoes/tipos-lancamento";

export * from "@/lib/importacoes/tipos-lancamento";

/* ───────── Ler ───────── */

/** O XML da NFS-e (padrão nacional): quem emitiu e quem tomou o serviço. Vale para despesa e para receita */
function lerXmlNfse(xml: string): LeituraDocumento {
  const n = lerNfseNacional(xml);
  return {
    ...leituraVazia("xml_nfse", "NFSE"),
    fornecedorDocumento: n.emitente.documento || null, fornecedorNome: n.emitente.nome || null,
    numeroDocumento: n.numero || null, dataEmissao: n.competencia ?? chaveDiaBR(n.dataEmissao),
    valor: n.valor > 0 ? centavos(n.valor) : null,
    destinatarioDocumento: n.tomadorDocumento, destinatarioNome: n.tomadorNome,
    descricao: (n.descricao ?? "").replace(/\s+/g, " ").trim().slice(0, 300) || null,
  };
}

/** A leitura exata, sem custo: a NF-e e, também, a NFS-e do padrão nacional. Foto e PDF voltam com `precisaIa` */
export function lerArquivoDaFila(bytes: Uint8Array): ResultadoSemIa {
  if (tipoDoArquivo(bytes) === "xml" && bytes.length <= TAMANHO_MAX_XML) {
    const xml = new TextDecoder("utf-8").decode(bytes);
    if (/<(?:\w+:)?infNFSe\b/.test(xml)) {
      try { return { ok: true, leitura: lerXmlNfse(xml) }; } catch (e) {
        return { ok: false, precisaIa: false, erro: e instanceof ErroXmlRecebido ? e.message : "Não foi possível ler o XML da NFS-e. Confira o arquivo." };
      }
    }
  }
  return lerDocumentoSemIa({ bytes });
}

/** A nota que a própria empresa emitiu (o CNPJ dela ou de uma filial) é receita, mesmo com um dígito mal lido; o resto, despesa */
export function tipoSugerido(l: Pick<LeituraDocumento, "fornecedorDocumento" | "emitenteLido">, cnpjEmpresa: string | null | undefined): TipoLancamentoFila {
  const doc = (l.fornecedorDocumento ?? l.emitenteLido ?? "").replace(/\D/g, "");
  return doc.length === 14 && !!cnpjEmpresa && mesmaRaizCnpj(doc, cnpjEmpresa) ? "RECEITA" : "DESPESA";
}

const TIPO_RECEITA: Record<TipoDocumento, TipoDocumentoReceita> = { NFE: "NFE", NFSE: "NFSE", BOLETO: "OUTRO", RECIBO: "RECIBO", OUTRO: "OUTRO" };

/** A mesma leitura, do lado de quem recebe: o cliente é o destinatário e quem emitiu é a empresa */
export function leituraReceitaDe(l: LeituraDocumento): LeituraReceita {
  const duvidosos = l.duvidosos.filter((c): c is Extract<CampoReceita, typeof c> => ["numeroDocumento", "dataEmissao", "valor", "vencimento"].includes(c));
  return {
    ...leituraReceitaVazia(l.origem === "boleto" ? "ia" : l.origem, TIPO_RECEITA[l.tipo]),
    clienteDocumento: l.destinatarioDocumento, clienteNome: l.destinatarioNome ?? null, numeroDocumento: l.numeroDocumento,
    dataEmissao: l.dataEmissao, valor: l.valor, vencimento: l.vencimento, parcelas: l.parcelas, descricao: l.descricao ?? null,
    chave: l.chaveNfe, emitenteDocumento: l.fornecedorDocumento, duvidosos,
  };
}

/* ───────── Automações de Importações ───────── */

/**
 * A regra de Importações que vale para o lançamento: ligada, do mesmo tipo, com todas as condições valendo; a primeira na
 * ordem. "Fornecedor ou cliente" olha o nome e o CNPJ/CPF, com e sem pontuação. Sem valor lido, condição de valor não vale.
 */
export function automacaoDoDocumento(regras: readonly Automacao[], l: LeituraDocumento | null, tipo: TipoLancamentoFila, descricao: string): Automacao | null {
  if (!l) return null;
  const quem = contraparteDaLeitura(l, tipo);
  const linha = {
    valor: l.valor ?? 0, documento: l.numeroDocumento, descricao: [descricao, l.descricao].filter(Boolean).join(" "),
    contraparte: [quem.nome, quem.documento, quem.documento ? formatarCpfCnpj(quem.documento) : null].filter(Boolean).join(" "),
  };
  return automacoesEmOrdem(regras).find((r) => r.ativo && r.tipo === tipo && r.condicoes.length > 0
    && r.condicoes.every((c) => (c.campo !== "VALOR" || l.valor != null) && condicaoVale(c, linha))) ?? null;
}

/** Por que a regra não grava sozinha este lançamento (null = grava): só o que está inteiro, sem dúvida e sem parecido */
export function motivoNaoGravarSozinha(d: { bloqueio: string | null; duplicadas: number; avisos: number; duvidosos: number }): string | null {
  if (d.bloqueio) return d.bloqueio;
  if (d.duplicadas) return "Já existe um lançamento parecido.";
  if (d.avisos) return "O documento tem um aviso para conferir.";
  if (d.duvidosos) return "Há campo lido com dúvida.";
  return null;
}
