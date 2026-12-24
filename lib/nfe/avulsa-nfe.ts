/**
 * NF-e avulsa de COMPRA (entrada) e de REMESSA (saída), sem venda por trás: o que é PURO.
 *
 * O CFOP, o CSOSN e os CST de PIS e COFINS são SEMPRE escolhidos por quem emite, item a item: a tela começa vazia e
 * nada vem das regras fiscais nem de uma sugestão. Daqui saem só as conferências de formato e o que falta preencher.
 *
 * Só homologação (sandbox do PlugNotas) e apagada para as empresas: ver `nfeAvulsaLiberada`.
 */
import { CODIGOS_CSOSN, CSTS_PIS_COFINS, csosnPedeCredito } from "@/lib/nfe/fiscal-produto";
import { ambienteNfeLiberado, AMBIENTE_NFE_LIBERADO } from "@/lib/nfe/serie-nfe";
import { digitos } from "@/lib/documento";

export const TIPOS_AVULSA = ["COMPRA", "REMESSA"] as const;
/** Também é a `origem` da nota gravada */
export type TipoAvulsa = (typeof TIPOS_AVULSA)[number];
export const ehAvulsa = (origem: string | null | undefined): origem is TipoAvulsa => TIPOS_AVULSA.includes(origem as TipoAvulsa);
export const ROTULO_AVULSA: Record<TipoAvulsa, string> = { COMPRA: "compra", REMESSA: "remessa" };
/** A compra é nota de entrada da própria empresa; a remessa, de saída */
export const entradaAvulsa = (t: TipoAvulsa) => t === "COMPRA";

/**
 * A empresa pode usar a nota avulsa? Só a que está em NFE_AVULSA_EMPRESAS (CNPJ, separados por vírgula) e só enquanto
 * a NF-e de produto está em homologação: no dia em que a produção abrir, a avulsa continua apagada até ser revista.
 */
export function nfeAvulsaLiberada(cnpj: string | null | undefined, lista: string | null | undefined, ambiente: string = AMBIENTE_NFE_LIBERADO): boolean {
  const c = digitos(cnpj ?? "");
  return c.length === 14 && ambienteNfeLiberado(ambiente) && (lista ?? "").split(",").some((v) => digitos(v) === c);
}

/* ───────── As tabelas da Receita para escolher ───────── */

/** CST de PIS e COFINS na entrada (tabelas 4.3.3 e 4.3.4 do SPED), só os sem crédito: o Simples não se credita */
export const CSTS_ENTRADA = [
  { codigo: "70", nome: "Aquisição sem direito a crédito" },
  { codigo: "71", nome: "Aquisição com isenção" },
  { codigo: "72", nome: "Aquisição com suspensão" },
  { codigo: "73", nome: "Aquisição a alíquota zero" },
  { codigo: "74", nome: "Aquisição sem incidência" },
  { codigo: "75", nome: "Aquisição por substituição tributária" },
  { codigo: "98", nome: "Outras operações de entrada" },
  { codigo: "99", nome: "Outras operações" },
] as const;
export const cstsDaAvulsa = (t: TipoAvulsa): readonly { codigo: string; nome: string }[] =>
  (entradaAvulsa(t) ? CSTS_ENTRADA : [...CSTS_PIS_COFINS, { codigo: "09", nome: "Com suspensão" }]);

/** O começo do CFOP: entrada 1 e 2, saída 5 e 6 (dentro e fora do estado). Sem as UF, valem os dois */
export function comecosDoCfop(t: TipoAvulsa, ufEmitente: string | null | undefined, ufPessoa: string | null | undefined): string[] {
  const [dentro, fora] = entradaAvulsa(t) ? ["1", "2"] : ["5", "6"];
  const [a, b] = [ufEmitente, ufPessoa].map((u) => (u ?? "").trim().toUpperCase());
  return a && b ? [a === b ? dentro : fora] : [dentro, fora];
}

/* ───────── O pedido da tela ───────── */

export interface ItemAvulsa {
  produtoId: string; quantidade: number; valorUnitario: number;
  cfop: string; csosn: string; aliquotaCreditoSn?: number | null; cstPis: string; cstCofins: string;
}
export interface PedidoAvulsa {
  tipo: TipoAvulsa;
  pessoa: { tipo: "CLIENTE" | "FORNECEDOR"; id: string };
  naturezaNome: string;
  /** Escolhido por quem emite; null = ainda não escolheu */
  consumidorFinal: boolean | null;
  itens: ItemAvulsa[];
  /** Classificação do IBS/CBS: só a empresa no regime regular leva */
  ibscbsClassTrib?: string | null;
}
export interface ContextoAvulsa { ufEmitente?: string | null; ufPessoa?: string | null; pedeIbsCbs: boolean; naoContribuinte?: boolean }

/** O que falta escolher ou está fora do formato, em frases para a tela. Vazio = pode emitir */
export function errosAvulsa(p: PedidoAvulsa, c: ContextoAvulsa): string[] {
  const e: string[] = [];
  if (!p.pessoa.id) e.push(p.tipo === "COMPRA" ? "Escolha o fornecedor." : "Escolha o destinatário.");
  // A nota de compra é a que a empresa emite para quem vendeu a ela: o cadastro é o de fornecedor
  else if (p.tipo === "COMPRA" && p.pessoa.tipo !== "FORNECEDOR") e.push("A nota de compra é de um fornecedor.");
  if (!p.naturezaNome.trim()) e.push("Informe a natureza da operação.");
  else if (p.naturezaNome.trim().length > 60) e.push("Natureza da operação: até 60 letras.");
  if (p.consumidorFinal == null) e.push("Escolha se é consumidor final.");
  else if (!p.consumidorFinal && c.naoContribuinte && !entradaAvulsa(p.tipo)) e.push("O destinatário não é contribuinte do ICMS: consumidor final precisa ser Sim.");
  if (c.pedeIbsCbs && !/^\d{6}$/.test(p.ibscbsClassTrib ?? "")) e.push("Classificação do IBS/CBS: 6 números.");
  if (!p.itens.length) e.push("Adicione um produto.");
  const comecos = comecosDoCfop(p.tipo, c.ufEmitente, c.ufPessoa);
  const csts = cstsDaAvulsa(p.tipo).map((x) => x.codigo);
  p.itens.forEach((i, k) => {
    const falta: string[] = [];
    if (!i.produtoId) falta.push("escolha o produto");
    if (!(i.quantidade > 0)) falta.push("informe a quantidade");
    if (!(i.valorUnitario > 0)) falta.push("informe o preço");
    if (!i.cfop.trim()) falta.push("informe o CFOP");
    else if (!/^\d{4}$/.test(i.cfop.trim()) || !comecos.includes(i.cfop.trim()[0])) falta.push(`o CFOP tem 4 números e começa com ${comecos.join(" ou ")}`);
    if (!CODIGOS_CSOSN.includes(i.csosn)) falta.push("escolha o CSOSN");
    else if (csosnPedeCredito(i.csosn) && !((i.aliquotaCreditoSn ?? 0) > 0 && (i.aliquotaCreditoSn ?? 0) <= 100)) falta.push("informe a alíquota do crédito do ICMS");
    if (!csts.includes(i.cstPis)) falta.push("escolha o CST do PIS");
    if (!csts.includes(i.cstCofins)) falta.push("escolha o CST da COFINS");
    if (falta.length) e.push(`Item ${k + 1}: ${falta.join(", ")}.`);
  });
  return e;
}
