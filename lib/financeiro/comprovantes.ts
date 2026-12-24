/**
 * COMPROVANTES DE PAGAMENTO — o PDF que o banco devolve depois de pagar várias contas, com um comprovante por página. O que
 * cada página diz é lido do texto do próprio arquivo, sem IA e sem custo: o código de barras, o valor pago e a data. Puro
 * (tela, rota e testes). Quem separa as páginas e grava é lib/financeiro/comprovantes-server.
 *
 * Nada é inventado: o valor e a data que a página não diz ficam vazios para a pessoa preencher, e a conta que não dá para
 * saber qual é fica para ela escolher. Comprovante de AGENDAMENTO não é pagamento: não dá baixa.
 */
import { semAcento } from "@/lib/listagem";

/** O corpo de um envio na hospedagem para em ~4,5 MB */
export const TAMANHO_MAX_COMPROVANTES = 4 * 1024 * 1024;
export const MAX_PAGINAS_COMPROVANTES = 60;

export interface PaginaLida { pagina: number; valor: number | null; /** "AAAA-MM-DD" */ data: string | null; agendado: boolean; /** Só os dígitos da página, para achar o código de barras */ digitos: string; texto: string }

const VALOR = ["valor pago", "valor total pago", "total pago", "valor cobrado", "valor do pagamento", "valor debitado", "valor da transferencia", "valor do pix", "valor da transacao", "valor total", "valor"];
const DATA = [
  "data do pagamento", "data de pagamento", "data da transacao", "data da transferencia", "data do debito", "data de debito", "data da operacao", "data do pix",
  "pagamento realizado em", "pagamento efetuado em", "realizado em", "efetuado em", "debitado em", "pago em",
];

/** "2026-02-31" não existe: null */
const diaQueExiste = (chave: string) => { const d = new Date(`${chave}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === chave ? chave : null; };

function depois<T>(texto: string, rotulos: readonly string[], padrao: string, ler: (m: RegExpExecArray) => T | null): T | null {
  for (const r of rotulos) {
    const m = new RegExp(`\\b${r}\\b[^\\d]{0,40}?${padrao}`).exec(texto);
    const v = m && ler(m);
    if (v != null) return v;
  }
  return null;
}

/** O que a página de um comprovante diz */
export function lerPagina(textoDaPagina: string, pagina: number): PaginaLida {
  const texto = semAcento(textoDaPagina).replace(/\s+/g, " ");
  return {
    pagina, texto, digitos: texto.replace(/\D/g, ""),
    valor: depois(texto, VALOR, "(\\d{1,3}(?:\\.\\d{3})*,\\d{2})(?!\\d)", (m) => Number(m[1].replace(/\./g, "").replace(",", ".")) || null),
    data: depois(texto, DATA, "(\\d{2})/(\\d{2})/(\\d{4})(?!\\d)", (m) => diaQueExiste(`${m[3]}-${m[2]}-${m[1]}`)),
    // "Comprovante de agendamento", "Pagamento agendado para": o dinheiro ainda não saiu
    agendado: /\bagendamento\b|\bagendad[oa]\b/.test(texto) && !/\b(efetivad[oa]|realizad[oa] com sucesso|pagamento realizado|pagamento efetuado|ja debitado)\b/.test(texto),
  };
}

/** Uma conta que pode ser a do comprovante: em aberto ou já paga sem comprovante */
export interface ContaParaComprovante {
  id: string; numero: string; fornecedor: string; documento: string | null; descricao: string; saldo: number; vencimento: string | null;
  linhaDigitavel: string | null; codigoBarras: string | null; contaBancariaId: string | null;
  /** O pagamento já registrado e sem comprovante: a página vai para ele, sem outra baixa */
  pagamento: { id: string; valor: number; data: string } | null;
}

export type SituacaoComprovante = "achada" | "escolher" | "agendado";
export interface ComprovanteDaPagina {
  pagina: number; valor: number | null; data: string | null; situacao: SituacaoComprovante;
  /** A conta certa ("achada") ou null */
  contaId: string | null;
  /** As contas para escolher, as mais prováveis primeiro */
  opcoes: string[];
}

const igual = (a: number | null, b: number) => a != null && Math.abs(a - b) < 0.005;
const valorDaConta = (c: ContaParaComprovante) => c.pagamento?.valor ?? c.saldo;
const dias = (a: string | null, b: string | null) => (a && b ? Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000 : 9999);

const FORA_DO_NOME = new Set(["dos", "das", "ltda", "eireli", "epp"]);

/** O nome na página: as duas primeiras palavras longas do nome do fornecedor, ou o CNPJ dele */
function citaFornecedor(p: PaginaLida, c: ContaParaComprovante): boolean {
  const doc = c.documento?.replace(/\D/g, "");
  if (doc && doc.length >= 11 && p.digitos.includes(doc)) return true;
  const nome = semAcento(c.fornecedor).split(/[^a-z0-9]+/).filter((x) => x.length > 2 && !FORA_DO_NOME.has(x)).slice(0, 2);
  // "Tubos do Sul" e "TUBOS SUL" são o mesmo: entre as duas palavras cabem de, do, da, dos, e, &
  return nome.length > 0 && new RegExp(`\\b${nome.join("\\W+(?:\\w{1,3}\\W+)?")}\\b`).test(p.texto);
}

/**
 * Cada página e a conta dela. O código de barras decide sozinho; sem ele (Pix, conta sem boleto), só quando UMA conta do
 * fornecedor citado na página tem o mesmo valor. Fora disso a pessoa escolhe. Uma conta não fica com duas páginas.
 */
export function casarComprovantes(paginas: readonly PaginaLida[], contas: readonly ContaParaComprovante[]): ComprovanteDaPagina[] {
  const usadas = new Set<string>();
  const achar = (p: PaginaLida): string | null => {
    const livres = contas.filter((c) => !usadas.has(c.id));
    const peloCodigo = livres.filter((c) => [c.linhaDigitavel, c.codigoBarras].some((x) => x && x.length >= 44 && p.digitos.includes(x)));
    if (peloCodigo.length) return peloCodigo.length === 1 ? peloCodigo[0].id : null;
    const mesmas = livres.filter((c) => igual(p.valor, valorDaConta(c)) && citaFornecedor(p, c));
    return mesmas.length === 1 ? mesmas[0].id : null;
  };
  // Primeiro as que o código de barras decide: a página de Pix não toma a conta de um boleto
  const comCodigo = (p: PaginaLida) => contas.some((c) => [c.linhaDigitavel, c.codigoBarras].some((x) => x && x.length >= 44 && p.digitos.includes(x)));
  const achadas = new Map<number, string>();
  for (const p of [...paginas].sort((a, b) => Number(comCodigo(b)) - Number(comCodigo(a)) || a.pagina - b.pagina)) {
    const id = p.agendado ? null : achar(p);
    if (id) { usadas.add(id); achadas.set(p.pagina, id); }
  }
  return paginas.map((p) => {
    const contaId = achadas.get(p.pagina) ?? null;
    const peso = (c: ContaParaComprovante) => (igual(p.valor, valorDaConta(c)) ? 0 : 2) + (citaFornecedor(p, c) ? 0 : 1);
    const opcoes = p.agendado || contaId ? [] : contas.filter((c) => !usadas.has(c.id))
      .sort((a, b) => peso(a) - peso(b) || dias(p.data, a.pagamento?.data ?? a.vencimento) - dias(p.data, b.pagamento?.data ?? b.vencimento)).slice(0, 30).map((c) => c.id);
    return { pagina: p.pagina, valor: p.valor, data: p.data, situacao: p.agendado ? "agendado" : contaId ? "achada" : "escolher", contaId, opcoes };
  });
}

/** Uma página que a pessoa confirmou */
export interface ItemComprovante { pagina: number; contaId: string; valor: number; data: string }
export interface ResultadoComprovantes {
  feitas: { pagina: number; contaId: string; numero: string; baixada: boolean; juros: number }[];
  ignoradas: { pagina: number; motivo: string }[];
}
