/**
 * A marca de cada banco (o selo da coluna Banco, do topo da conta e do seletor de banco), ao lado da lista de bancos
 * (lib/financeiro/bancos.ts). O Frivo não guarda logotipos de terceiros: o selo é a sigla curta do banco na cor da
 * marca dele, desenhado na tela (components/financeiro/logo-banco.tsx). Pelo código COMPE da conta; banco fora da
 * tabela ganha um selo neutro com as iniciais; conta sem banco (Caixinha, dinheiro), o ícone de carteira.
 */
import { bancoDoCodigo } from "@/lib/financeiro/bancos";

export interface MarcaBanco {
  /** A sigla do selo ("BB", "itaú", "inter") */
  sigla: string;
  /** Cor de fundo e do texto do selo */
  fundo: string;
  texto: string;
  /** O nome curto, quando o da lista do Banco Central é a razão social ("PAGSEGURO INTERNET ...") */
  nome?: string;
  /** Nomes que a conta antiga (sem código, banco digitado) pode ter, sem acento e em minúsculas */
  apelidos?: readonly string[];
}

/** Os bancos mais comuns no Brasil, pelo código COMPE */
export const MARCAS_BANCO: Readonly<Record<string, MarcaBanco>> = {
  "001": { sigla: "BB", fundo: "#FCE300", texto: "#0038A8", apelidos: ["banco do brasil", "bb"] },
  "004": { sigla: "BNB", fundo: "#A6192E", texto: "#FFFFFF", nome: "Banco do Nordeste", apelidos: ["banco do nordeste", "bnb"] },
  "033": { sigla: "S", fundo: "#EC0000", texto: "#FFFFFF", apelidos: ["santander"] },
  "041": { sigla: "BRS", fundo: "#0062A8", texto: "#FFFFFF", nome: "Banrisul", apelidos: ["banrisul"] },
  "070": { sigla: "BRB", fundo: "#00478C", texto: "#FFFFFF", nome: "BRB", apelidos: ["brb", "banco de brasilia"] },
  "077": { sigla: "inter", fundo: "#FF7A00", texto: "#FFFFFF", apelidos: ["inter", "banco inter"] },
  "104": { sigla: "CAIXA", fundo: "#005CA9", texto: "#FFFFFF", nome: "Caixa", apelidos: ["caixa", "caixa economica", "caixa economica federal", "cef"] },
  "197": { sigla: "stone", fundo: "#00A868", texto: "#FFFFFF", nome: "Stone", apelidos: ["stone"] },
  "208": { sigla: "BTG", fundo: "#0B1C3D", texto: "#FFFFFF", nome: "BTG Pactual", apelidos: ["btg", "btg pactual"] },
  "237": { sigla: "B", fundo: "#CC092F", texto: "#FFFFFF", apelidos: ["bradesco"] },
  "260": { sigla: "nu", fundo: "#820AD1", texto: "#FFFFFF", apelidos: ["nubank", "nu pagamentos"] },
  "290": { sigla: "pag", fundo: "#1E9E5A", texto: "#FFFFFF", nome: "PagBank", apelidos: ["pagbank", "pagseguro"] },
  "323": { sigla: "MP", fundo: "#00B1EA", texto: "#FFFFFF", nome: "Mercado Pago", apelidos: ["mercado pago", "mercadopago"] },
  "336": { sigla: "C6", fundo: "#242424", texto: "#FFFFFF", apelidos: ["c6", "c6 bank"] },
  "341": { sigla: "itaú", fundo: "#EC7000", texto: "#003399", apelidos: ["itau", "itau unibanco"] },
  "364": { sigla: "efí", fundo: "#F37021", texto: "#FFFFFF", nome: "Efí", apelidos: ["efi", "gerencianet"] },
  "380": { sigla: "pic", fundo: "#21C25E", texto: "#FFFFFF", nome: "PicPay", apelidos: ["picpay"] },
  "403": { sigla: "cora", fundo: "#FE3E6D", texto: "#FFFFFF", nome: "Cora", apelidos: ["cora"] },
  "422": { sigla: "safra", fundo: "#0D2340", texto: "#C9A55B", nome: "Safra", apelidos: ["safra"] },
  "461": { sigla: "asaas", fundo: "#0030B9", texto: "#FFFFFF", nome: "Asaas", apelidos: ["asaas"] },
  "536": { sigla: "neon", fundo: "#00A5E6", texto: "#FFFFFF", nome: "Neon", apelidos: ["neon"] },
  "623": { sigla: "pan", fundo: "#00AEEF", texto: "#FFFFFF", nome: "Banco Pan", apelidos: ["banco pan", "pan"] },
  "655": { sigla: "BV", fundo: "#1C3C70", texto: "#FFFFFF", nome: "Banco BV", apelidos: ["banco bv", "bv", "votorantim"] },
  "745": { sigla: "citi", fundo: "#056DAE", texto: "#FFFFFF", nome: "Citibank", apelidos: ["citi", "citibank"] },
  "748": { sigla: "sicredi", fundo: "#3FA110", texto: "#FFFFFF", apelidos: ["sicredi"] },
  "756": { sigla: "sicoob", fundo: "#003641", texto: "#7DB61C", apelidos: ["sicoob"] },
};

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

/** As iniciais do selo neutro: as duas primeiras palavras que dizem o banco ("Banco Daycoval S.A." → "D") */
export function iniciaisDoBanco(nome: string | null | undefined): string {
  const palavras = (nome ?? "").split(/\s+/).filter((p) => p && !GENERICAS.has(semAcento(p)));
  return palavras.slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
}

/** O nome que a tela mostra: o curto da marca quando a lista traz a razão social; senão, o nome que veio */
export function nomeCurtoBanco(codigo: string | null | undefined, nome: string | null | undefined): string {
  return (codigo ? MARCAS_BANCO[codigo]?.nome : undefined) ?? nome ?? bancoDoCodigo(codigo)?.nome ?? "";
}
