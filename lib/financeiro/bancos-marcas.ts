/**
 * A marca de cada banco (a coluna Banco, o topo da conta, os seletores de conta e os cartões de Integrações bancárias),
 * ao lado da lista de bancos (lib/financeiro/bancos.ts). O logo é o SVG oficial que o próprio banco publica no
 * diretório de participantes do Open Finance Brasil, guardado em public/bancos/<código COMPE>.svg (origem de cada
 * arquivo em docs/financeiro/logos-bancos.md; uso só para identificar o banco). Banco sem logo: as iniciais num
 * círculo neutro; conta sem banco (Caixinha, dinheiro): o ícone de carteira (components/financeiro/logo-banco.tsx).
 */
import { bancoDoCodigo } from "@/lib/financeiro/bancos";

export interface MarcaBanco {
  /** O código COMPE, que é também o nome do arquivo do logo */
  codigo: string;
  /** O nome curto, quando o da lista do Banco Central é a razão social ("PAGSEGURO INTERNET ...") */
  nome?: string;
  /** Nomes que a conta antiga (sem código, banco digitado) pode ter, sem acento e em minúsculas */
  apelidos?: readonly string[];
}

type SemCodigo = Omit<MarcaBanco, "codigo">;
const TABELA: Readonly<Record<string, SemCodigo>> = {
  "001": { apelidos: ["banco do brasil", "bb"] },
  "004": { nome: "Banco do Nordeste", apelidos: ["banco do nordeste", "bnb"] },
  "033": { apelidos: ["santander"] },
  "041": { nome: "Banrisul", apelidos: ["banrisul"] },
  "070": { nome: "BRB", apelidos: ["brb", "banco de brasilia"] },
  "077": { apelidos: ["inter", "banco inter"] },
  "104": { nome: "Caixa", apelidos: ["caixa", "caixa economica", "caixa economica federal", "cef"] },
  "197": { nome: "Stone", apelidos: ["stone"] },
  "208": { nome: "BTG Pactual", apelidos: ["btg", "btg pactual"] },
  "237": { apelidos: ["bradesco"] },
  "260": { apelidos: ["nubank", "nu pagamentos"] },
  "290": { nome: "PagBank", apelidos: ["pagbank", "pagseguro"] },
  "323": { nome: "Mercado Pago", apelidos: ["mercado pago", "mercadopago"] },
  "336": { apelidos: ["c6", "c6 bank"] },
  "341": { apelidos: ["itau", "itau unibanco"] },
  "364": { nome: "Efí", apelidos: ["efi", "gerencianet"] },
  "380": { nome: "PicPay", apelidos: ["picpay"] },
  "403": { nome: "Cora", apelidos: ["cora"] },
  "422": { nome: "Safra", apelidos: ["safra"] },
  "461": { nome: "Asaas", apelidos: ["asaas"] },
  "536": { nome: "Neon", apelidos: ["neon"] },
  "623": { nome: "Banco Pan", apelidos: ["banco pan", "pan"] },
  "655": { nome: "Banco BV", apelidos: ["banco bv", "bv", "votorantim"] },
  "745": { nome: "Citibank", apelidos: ["citi", "citibank"] },
  "748": { apelidos: ["sicredi"] },
  "756": { apelidos: ["sicoob"] },
};

/** Os bancos com logo, pelo código COMPE (cada um tem public/bancos/<código>.svg) */
export const MARCAS_BANCO: Readonly<Record<string, MarcaBanco>> = Object.fromEntries(
  Object.entries(TABELA).map(([codigo, m]) => [codigo, { codigo, ...m }]),
);

/** O endereço do logo de uma marca */
export const logoDaMarca = (m: MarcaBanco) => `/bancos/${m.codigo}.svg`;

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
// Palavras que não identificam o banco (fora das iniciais do selo neutro)
const GENERICAS = new Set(["banco", "bank", "de", "do", "da", "dos", "das", "e", "sa", "s/a", "s.a.", "s.a", "ltda", "ltda.", "-", "instituicao", "pagamento", "pagamentos", "financeira"]);

/** A marca pelo código COMPE; conta antiga sem código, pelo nome digitado no cadastro (o nome inteiro, sem acento) */
export function marcaDoBanco(codigo: string | null | undefined, nome?: string | null): MarcaBanco | null {
  if (codigo) return MARCAS_BANCO[codigo] ?? null;
  const n = semAcento(nome ?? "");
  if (!n) return null;
  return Object.values(MARCAS_BANCO).find((m) => m.apelidos?.includes(n)) ?? null;
}

/** As iniciais do círculo neutro: as duas primeiras palavras que dizem o banco ("Banco Daycoval S.A." → "D") */
export function iniciaisDoBanco(nome: string | null | undefined): string {
  const palavras = (nome ?? "").split(/\s+/).filter((p) => p && !GENERICAS.has(semAcento(p)));
  return palavras.slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
}

/** O nome que a tela mostra: o curto da marca quando a lista traz a razão social; senão, o nome que veio */
export function nomeCurtoBanco(codigo: string | null | undefined, nome: string | null | undefined): string {
  return (codigo ? MARCAS_BANCO[codigo]?.nome : undefined) ?? nome ?? bancoDoCodigo(codigo)?.nome ?? "";
}
