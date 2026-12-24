/**
 * Leitura do XML da NF-e de compra (layout 4.00, modelo 55). Arquivo puro (sem banco): devolve a
 * nota pronta para importar ou um erro claro. Aceita o XML com protocolo (<nfeProc>, o que o
 * fornecedor manda) ou só a <NFe>.
 *
 * O que sai: chave de acesso (44 dígitos, dígito verificador conferido), número, série, emissão,
 * emitente (fornecedor), destinatário, itens (det/prod), totais e duplicatas (cobr/dup).
 * Valores numéricos da NF usam ponto decimal; nada é arredondado aqui além do que a NF já traz.
 *
 * Segurança: o leitor não resolve entidades externas (sem XXE) e o tamanho é limitado. A
 * assinatura digital NÃO é conferida nesta fase (a captura pela SEFAZ, futura, traz a nota oficial).
 */
import { XMLParser } from "fast-xml-parser";
import { chaveDiaBR } from "@/lib/fuso";
import { mesmaUnidade } from "@/lib/estoque/preco";

export const TAMANHO_MAX_XML = 2 * 1024 * 1024; // 2 MB

export class ErroNfe extends Error {}

export interface ItemNfe {
  numeroItem: number;
  codigo: string;
  descricao: string;
  ean: string | null;
  ncm: string | null;
  cfop: string | null;
  cest: string | null;
  /** origem da mercadoria (0 a 8) do grupo ICMS do item */
  origem: string | null;
  /** unidade tributável (uTrib) */
  unidadeTributavel: string | null;
  /** quantidade tributável (qTrib), na unidade tributável */
  quantidadeTributavel?: number | null;
  /** unidade comercial (uCom): a quantidade e o valor unitário estão nela */
  unidade: string;
  quantidade: number;
  valorUnitario: number;
  valorTotal: number;
  /** O que entra no custo além do produto: frete + seguro + outras despesas + IPI + ICMS-ST − desconto do item */
  acrescimo: number;
}
export interface DuplicataNfe { numero: string; vencimento: string; valor: number }
/** Forma de pagamento (pag/detPag): tPag da NF, o nome amigável e o valor pago nela */
/** enderEmit, como está no XML (Ler documento da Nova despesa leva para o cadastro do fornecedor) */
export interface EnderecoNfe { logradouro: string | null; numero: string | null; complemento: string | null; bairro: string | null; cidade: string | null; uf: string | null; cep: string | null }
export interface PagamentoNfe { tPag: string; descricao: string; valor: number; aPrazo: boolean | null }
export interface NotaNfe {
  chave: string;
  numero: string;
  serie: string;
  dataEmissao: Date;
  emitente: { cnpj: string; nome: string; fantasia: string | null; telefone: string | null; email: string | null; endereco: EnderecoNfe | null };
  /**
   * dest: na nota de compra é a própria empresa; na nota de VENDA é o cliente (importar clientes pelo XML lê o resto:
   * IE, e-mail, telefone e endereço)
   */
  destinatario: { documento: string | null; nome: string | null; ie?: string | null; email?: string | null; telefone?: string | null; endereco?: EnderecoNfe | null };
  itens: ItemNfe[];
  totais: { produtos: number; frete: number; desconto: number; seguro: number; outros: number; ipi: number; st: number; nota: number };
  duplicatas: DuplicataNfe[];
  /** pag/detPag (forma de pagamento informada pelo emitente) */
  pagamentos: PagamentoNfe[];
  /** cStat do protocolo (100/150 = autorizada); null quando o XML veio sem protocolo */
  status: { codigo: string; motivo: string } | null;
  informacoes: string | null;
}

const leitor = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  removeNSPrefix: true,
  parseTagValue: false, // tudo como texto: números são lidos aqui, sem perder zeros/casas
  parseAttributeValue: false,
  trimValues: true,
  processEntities: true,
  isArray: (nome) => nome === "det" || nome === "dup" || nome === "detPag",
});

const txt = (v: unknown): string => (v == null ? "" : typeof v === "object" ? String((v as Record<string, unknown>)["#text"] ?? "") : String(v)).trim();
const opc = (v: unknown) => txt(v) || null;
const num = (v: unknown, campo: string, obrigatorio = true): number => {
  const t = txt(v);
  if (!t) { if (obrigatorio) throw new ErroNfe(`XML sem o campo ${campo}.`); return 0; }
  const n = Number(t);
  if (!Number.isFinite(n)) throw new ErroNfe(`Valor inválido em ${campo}: "${t}".`);
  return n;
};
const so = (s: string) => s.replace(/\D/g, "");
const cent = (n: number) => Math.round(n * 100) / 100;

/** Dígito verificador da chave de acesso (módulo 11, pesos 2..9 da direita para a esquerda). */
export function dvChave(chave43: string): string {
  let soma = 0;
  for (let i = 0; i < chave43.length; i++) soma += Number(chave43[chave43.length - 1 - i]) * (2 + (i % 8));
  const r = soma % 11;
  return r < 2 ? "0" : String(11 - r);
}
export const chaveValida = (chave: string) => /^\d{44}$/.test(chave) && dvChave(chave.slice(0, 43)) === chave[43];

/** Lê o XML. Erro (ErroNfe) com mensagem para o usuário quando não é uma NF-e 4.00 válida. */
export function lerNfe(xml: string): NotaNfe {
  if (!xml || !xml.trim()) throw new ErroNfe("Arquivo vazio. Envie outro.");
  if (Buffer.byteLength(xml, "utf8") > TAMANHO_MAX_XML) throw new ErroNfe("Arquivo grande demais para uma NF-e (máx. 2 MB).");
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new ErroNfe("XML com DOCTYPE/ENTITY não é aceito.");
  let raiz: Record<string, any>;
  try { raiz = leitor.parse(xml); } catch { throw new ErroNfe("O arquivo não é um XML válido."); }

  const proc = raiz.nfeProc;
  const nfe = proc?.NFe ?? raiz.NFe;
  const inf = nfe?.infNFe;
  if (!inf) throw new ErroNfe("Este XML não é uma NF-e (não tem <infNFe>). Envie o XML da nota de compra.");
  if (txt(inf["@versao"]) !== "4.00") throw new ErroNfe(`Layout ${txt(inf["@versao"]) || "desconhecido"} não suportado: só NF-e 4.00.`);
  const ide = inf.ide ?? {};
  if (txt(ide.mod) !== "55") throw new ErroNfe(`Modelo ${txt(ide.mod) || "?"} não suportado: só NF-e modelo 55 (NFC-e e outros ficam de fora).`);

  const chave = so(txt(inf["@Id"]));
  if (!chaveValida(chave)) throw new ErroNfe("Chave de acesso inválida (44 dígitos com dígito verificador).");
  const prot = proc?.protNFe?.infProt;
  if (prot && txt(prot.chNFe) && so(txt(prot.chNFe)) !== chave) throw new ErroNfe("O protocolo não é desta nota (chave diferente).");
  const status = prot ? { codigo: txt(prot.cStat), motivo: txt(prot.xMotivo) } : null;
  if (status && !["100", "150"].includes(status.codigo)) throw new ErroNfe(`NF-e não autorizada (${status.codigo} — ${status.motivo}).`);

  const emit = inf.emit ?? {};
  const cnpjEmit = so(txt(emit.CNPJ) || txt(emit.CPF));
  if (!cnpjEmit) throw new ErroNfe("XML sem o CNPJ/CPF do emitente.");
  const dataTxt = txt(ide.dhEmi) || txt(ide.dEmi);
  const dataEmissao = new Date(dataTxt);
  if (!dataTxt || Number.isNaN(dataEmissao.getTime())) throw new ErroNfe("XML sem data de emissão válida.");

  const dets: any[] = inf.det ?? [];
  if (!dets.length) throw new ErroNfe("A nota não tem itens.");
  const itens: ItemNfe[] = dets.map((d, i) => {
    const p = d.prod ?? {};
    const doItem = (v: unknown, campo: string) => num(v, `${campo} do item ${i + 1}`, false);
    const gtin = (v: unknown) => { const t = txt(v); return t && t.toUpperCase() !== "SEM GTIN" ? t : null; };
    // ICMS vem num subgrupo que muda com a tributação (ICMS00, ICMS20, ICMSSN102…): a origem é igual em todos
    const icms = Object.values((d.imposto?.ICMS ?? {}) as Record<string, unknown>).find((g) => g && typeof g === "object") as Record<string, unknown> | undefined;
    const origem = txt(icms?.orig);
    return {
      numeroItem: Number(txt(d["@nItem"])) || i + 1,
      codigo: txt(p.cProd) || `ITEM-${i + 1}`,
      descricao: txt(p.xProd),
      ean: gtin(p.cEAN) ?? gtin(p.cEANTrib),
      ncm: opc(p.NCM),
      cfop: opc(p.CFOP),
      cest: opc(p.CEST),
      origem: /^[0-8]$/.test(origem) ? origem : null,
      unidadeTributavel: opc(p.uTrib),
      ...(Number(txt(p.qTrib)) > 0 && { quantidadeTributavel: Number(txt(p.qTrib)) }),
      unidade: txt(p.uCom) || "UN",
      quantidade: num(p.qCom, `qCom do item ${i + 1}`),
      valorUnitario: num(p.vUnCom, `vUnCom do item ${i + 1}`),
      valorTotal: num(p.vProd, `vProd do item ${i + 1}`),
      acrescimo: cent(doItem(p.vFrete, "vFrete") + doItem(p.vSeg, "vSeg") + doItem(p.vOutro, "vOutro") - doItem(p.vDesc, "vDesc")
        + doItem(d.imposto?.IPI?.IPITrib?.vIPI, "vIPI") + doItem(icms?.vICMSST, "vICMSST") + doItem(icms?.vFCPST, "vFCPST")),
    };
  });
  if (itens.some((it) => !it.descricao)) throw new ErroNfe("Há item sem descrição (xProd).");
  if (itens.some((it) => it.quantidade <= 0)) throw new ErroNfe("Há item com quantidade zero ou negativa.");

  const tot = inf.total?.ICMSTot ?? {};
  const duplicatas: DuplicataNfe[] = (inf.cobr?.dup ?? []).map((d: any, i: number) => {
    const venc = txt(d.dVenc);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(venc)) throw new ErroNfe(`Duplicata ${i + 1} sem vencimento válido.`);
    return { numero: txt(d.nDup) || String(i + 1).padStart(3, "0"), vencimento: venc, valor: num(d.vDup, `vDup da duplicata ${i + 1}`) };
  });

  const pagamentos: PagamentoNfe[] = (inf.pag?.detPag ?? []).flatMap((p: any) => {
    const tPag = txt(p.tPag).padStart(2, "0");
    if (!/^\d{2}$/.test(tPag)) return [];
    const ind = txt(p.indPag);
    return [{ tPag, descricao: descricaoTPag(tPag), valor: num(p.vPag, "vPag", false), aPrazo: ind === "1" ? true : ind === "0" ? false : null }];
  });

  return {
    chave,
    numero: txt(ide.nNF),
    serie: txt(ide.serie) || "0",
    dataEmissao,
    emitente: {
      cnpj: cnpjEmit,
      nome: txt(emit.xNome),
      fantasia: opc(emit.xFant),
      telefone: opc(emit.enderEmit?.fone),
      email: opc(emit.email),
      endereco: emit.enderEmit ? {
        logradouro: opc(emit.enderEmit.xLgr), numero: opc(emit.enderEmit.nro), complemento: opc(emit.enderEmit.xCpl),
        bairro: opc(emit.enderEmit.xBairro), cidade: opc(emit.enderEmit.xMun), uf: opc(emit.enderEmit.UF), cep: opc(emit.enderEmit.CEP),
      } : null,
    },
    destinatario: {
      documento: so(txt(inf.dest?.CNPJ) || txt(inf.dest?.CPF)) || null, nome: opc(inf.dest?.xNome),
      ie: opc(inf.dest?.IE), email: opc(inf.dest?.email), telefone: opc(inf.dest?.enderDest?.fone),
      endereco: inf.dest?.enderDest ? {
        logradouro: opc(inf.dest.enderDest.xLgr), numero: opc(inf.dest.enderDest.nro), complemento: opc(inf.dest.enderDest.xCpl),
        bairro: opc(inf.dest.enderDest.xBairro), cidade: opc(inf.dest.enderDest.xMun), uf: opc(inf.dest.enderDest.UF), cep: opc(inf.dest.enderDest.CEP),
      } : null,
    },
    itens,
    totais: {
      produtos: num(tot.vProd, "vProd (total)", false),
      frete: num(tot.vFrete, "vFrete", false),
      desconto: num(tot.vDesc, "vDesc", false),
      outros: num(tot.vOutro, "vOutro", false),
      seguro: num(tot.vSeg, "vSeg", false),
      ipi: num(tot.vIPI, "vIPI", false),
      st: cent(num(tot.vST, "vST", false) + num(tot.vFCPST, "vFCPST", false)),
      nota: num(tot.vNF, "vNF (valor da nota)"),
    },
    duplicatas,
    pagamentos,
    status,
    informacoes: opc(inf.infAdic?.infCpl),
  };
}

/* ───────── Custo do item ───────── */
/**
 * O custo de cada item da nota (número do item → valor em reais), como o Conta Azul calcula: produto + frete + seguro +
 * outras despesas + IPI + ICMS-ST − desconto. O ICMS normal já está dentro do preço. O que a nota informa só no total,
 * sem abrir por item, é dividido pelo valor dos produtos; os centavos que sobram ficam no item de maior valor. A soma
 * dos itens fecha com o total da nota.
 */
export function custosDosItens(n: Pick<NotaNfe, "itens" | "totais">): Map<number, number> {
  const t = n.totais;
  const c = (v: number) => Math.round(v * 100);
  const sobra = c(t.frete) + c(t.seguro) + c(t.outros) + c(t.ipi) + c(t.st) - c(t.desconto) - n.itens.reduce((s, i) => s + c(i.acrescimo), 0);
  const produtos = n.itens.reduce((s, i) => s + i.valorTotal, 0);
  const partes = n.itens.map((i) => (produtos > 0 ? Math.round((sobra * i.valorTotal) / produtos) : 0));
  const resto = sobra - partes.reduce((s, v) => s + v, 0);
  const maior = n.itens.reduce((m, i, k) => (i.valorTotal > n.itens[m].valorTotal ? k : m), 0);
  if (produtos > 0) partes[maior] += resto;
  return new Map(n.itens.map((i, k) => [i.numeroItem, Math.max(0, c(i.valorTotal) + c(i.acrescimo) + partes[k]) / 100]));
}

/** O custo completo de cada item da nota (número do item → reais), do XML. Nota sem XML legível: vazio (vale o valor do item) */
export function custosDaNota(xml: string): Map<number, number> {
  try { return custosDosItens(lerNfe(xml)); } catch { return new Map(); }
}

/**
 * O custo por unidade da NOTA de cada item (o que `converterItem` divide pelo fator). Item sem acréscimo nem desconto: o
 * valor unitário como veio, com as casas dele. Nota sem XML legível: vazio (quem chama usa o valor unitário).
 */
export function custosUnitariosDaNota(xml: string): Map<number, number> {
  let n: NotaNfe;
  try { n = lerNfe(xml); } catch { return new Map(); }
  const custos = custosDosItens(n);
  return new Map(n.itens.map((i) => {
    const custo = custos.get(i.numeroItem)!;
    return [i.numeroItem, Math.abs(custo - i.valorTotal) < 0.005 || !i.quantidade ? i.valorUnitario : custo / i.quantidade];
  }));
}

/* ───────── Conversão de unidade ───────── */
export interface FatorDoXml { unidade: string; fator: number }
/**
 * A conversão que a própria nota traz em cada item vendido numa unidade e tributado em outra: 2 CX comerciais e 24 UN
 * tributáveis = 1 CX tem 12 UN. Só SUGERE na conferência da nota (a pessoa confere e lança); nada grava sozinho.
 */
export function fatoresDoXml(xml: string): Map<number, FatorDoXml> {
  let n: NotaNfe;
  try { n = lerNfe(xml); } catch { return new Map(); }
  return new Map(n.itens.flatMap((i) => {
    if (!i.unidadeTributavel || !i.quantidadeTributavel || mesmaUnidade(i.unidadeTributavel, i.unidade)) return [];
    const fator = Math.round((i.quantidadeTributavel / i.quantidade) * 1e6) / 1e6;
    return fator > 0 ? [[i.numeroItem, { unidade: i.unidadeTributavel, fator }] as const] : [];
  }));
}

/* ───────── Forma de pagamento (pag/detPag/tPag) ───────── */
/** As formas da conta a pagar (o enum FormaPagamento do banco). */
export type FormaPagamentoConta = "BOLETO" | "PIX" | "TRANSFERENCIA" | "DINHEIRO" | "CARTAO" | "CHEQUE";

/** tPag da NF-e → nome amigável e a forma da conta a pagar (null = não há uma equivalente). */
export const TPAG: Record<string, { descricao: string; forma: FormaPagamentoConta | null }> = {
  "01": { descricao: "Dinheiro", forma: "DINHEIRO" },
  "02": { descricao: "Cheque", forma: "CHEQUE" },
  "03": { descricao: "Cartão de crédito", forma: "CARTAO" },
  "04": { descricao: "Cartão de débito", forma: "CARTAO" },
  "05": { descricao: "Crédito na loja", forma: null },
  "10": { descricao: "Vale-alimentação", forma: null },
  "11": { descricao: "Vale-refeição", forma: null },
  "12": { descricao: "Vale-presente", forma: null },
  "13": { descricao: "Vale-combustível", forma: null },
  "15": { descricao: "Boleto bancário", forma: "BOLETO" },
  "16": { descricao: "Depósito bancário", forma: "TRANSFERENCIA" },
  "17": { descricao: "PIX", forma: "PIX" },
  "18": { descricao: "Transferência bancária / carteira digital", forma: "TRANSFERENCIA" },
  "19": { descricao: "Programa de fidelidade / cashback", forma: null },
  "20": { descricao: "PIX (QR estático)", forma: "PIX" },
  "90": { descricao: "Sem pagamento", forma: null },
  "99": { descricao: "Outros", forma: null },
};
export const descricaoTPag = (tPag: string) => TPAG[tPag]?.descricao ?? `Outra forma (código ${tPag})`;

/**
 * Forma da conta a pagar pelo que a NF informa: a do maior pagamento que tem equivalente (uma nota
 * paga parte em PIX e parte em boleto fica com a de maior valor). Nada equivalente: null (a pessoa escolhe).
 */
export function formaDaNota(pagamentos: PagamentoNfe[]): FormaPagamentoConta | null {
  const comForma = pagamentos.filter((p) => TPAG[p.tPag]?.forma);
  if (!comForma.length) return null;
  return TPAG[comForma.reduce((a, b) => (b.valor > a.valor ? b : a)).tPag].forma;
}

/**
 * Parcelas da conta a pagar: as duplicatas da nota; sem duplicata, uma parcela única no valor da
 * nota com vencimento na emissão (à vista). Vencimento gravado ao meio-dia UTC (mesmo dia no Brasil).
 */
export function parcelasDaNota(n: { duplicatas: DuplicataNfe[]; valorTotal: number; dataEmissao: Date }): { numero: string; vencimento: Date; valor: number }[] {
  const dia = (d: string) => new Date(`${d}T12:00:00.000Z`);
  if (n.duplicatas.length) return n.duplicatas.map((d) => ({ numero: d.numero, vencimento: dia(d.vencimento), valor: d.valor }));
  return [{ numero: "001", vencimento: dia(diaNoBrasil(n.dataEmissao)), valor: n.valorTotal }];
}

/** "AAAA-MM-DD" da data no fuso de Brasília (emissão às 23h30 continua sendo o mesmo dia) */
/** "AAAA-MM-DD" do dia em Brasília (helper único de fuso). */
export const diaNoBrasil = (d: Date) => chaveDiaBR(d);

/** CNPJ da nota é desta empresa? (mesma raiz de 8 dígitos = matriz ou filial) */
export const mesmaRaizCnpj = (a: string | null | undefined, b: string | null | undefined) => {
  const x = so(a ?? ""), y = so(b ?? "");
  return x.length === 14 && y.length === 14 && x.slice(0, 8) === y.slice(0, 8);
};

/** Chave do de-para para um item: o código do fornecedor (cProd), sem espaços nas pontas. */
export const chaveDePara = (codigo: string) => codigo.trim().toUpperCase();
