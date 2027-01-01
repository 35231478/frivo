/**
 * O cartão do chat contra o gabarito, nas quatro tarefas do dia a dia: o que veio diferente, em palavras (vazio = certo).
 * Lê só as linhas que a pessoa vê.
 */
import type { PropostaIA } from "@/lib/ia/proposta";
import { cru, linhaDe } from "./banco-de-frases";

type Certo = Record<string, any>;
const espaco = (s: string) => s.replace(/\s/g, " ");
const reais = (s?: string) => (s ? Number(/R\$\s*([\d.]+,\d{2})/.exec(espaco(s))?.[1].replace(/\./g, "").replace(",", ".")) : undefined);
const iso = (s?: string) => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(s ?? ""); return m ? `${m[3]}-${m[2]}-${m[1]}` : undefined; };
const semNota = (s?: string) => s?.replace(/ \(.*\)$/, "");
const FORMA: Record<string, string> = { PIX: "Pix", BOLETO: "Boleto", TRANSFERENCIA: "Transferência", DINHEIRO: "Dinheiro", CARTAO: "Cartão", CHEQUE: "Cheque" };

/** Junta as diferenças de um cartão */
function diferencas() {
  const e: string[] = [];
  return { e, igual: (campo: string, veio: unknown, certo: unknown) => { if (cru(String(veio ?? "")) !== cru(String(certo ?? ""))) e.push(`${campo}: ${veio} x ${certo}`); } };
}

function despesa(p: PropostaIA, c: Certo) {
  const { e, igual } = diferencas(), linha = (k: string) => linhaDe(p, k), f = linha("Fornecedor"), paga = /já paga/.test(p.titulo);
  igual("fornecedor", !f || /não informado|fora do cadastro/.test(f) ? null : f, c.fornecedor);
  igual("valor", reais(linha("Valor")), c.valor);
  igual("paga", paga, !!c.paga);
  if (c.vencimento && !paga) igual("vencimento", iso(linha("Vencimento") ?? linha("Parcelas")?.replace(/^.*? em /, "").replace(/^.*?, de .*?, de /, "") ?? linha("Repete")), c.vencimento);
  if (c.conta) igual("conta", linha("Conta de pagamento") ?? linha("Conta"), c.conta);
  if (c.categoria) igual("categoria", semNota(linha("Categoria")), c.categoria);
  if (c.centroCusto) igual("centro de custo", semNota(linha("Centro de custo")), c.centroCusto);
  if (c.competencia) igual("competência", iso(linha("Competência"))?.slice(0, c.competencia.length), c.competencia);
  if (c.forma) igual("forma", linha("Forma") ?? linha("Forma de pagamento"), FORMA[c.forma]);
  if (c.parcelas > 1) igual("parcelas", /^(\d+)/.exec(linha("Parcelas") ?? "")?.[1], c.parcelas);
  if (c.vezes > 1) igual("vezes", /^(\d+)/.exec(linha("Repete") ?? "")?.[1], c.vezes);
  return e;
}

function baixa(p: PropostaIA, c: Certo) {
  const { e, igual } = diferencas(), linha = (k: string) => linhaDe(p, k);
  igual("contas", [...new Set(p.linhas.join(" ").match(/C[PR]-\d+/g) ?? [])].sort().join(), [...c.contas].sort().join());
  igual("valor", reais(linha("Total pago") ?? linha("Total recebido") ?? linha("Total") ?? linha("Valor")), c.valor);
  for (const [k, r] of [["juros", "Juros"], ["multa", "Multa"], ["desconto", "Desconto"]]) igual(k, reais(linha(r)) ?? 0, c[k] ?? 0);
  igual("data", iso(linha("Data")), c.data);
  igual("conta bancária", linha("Conta de pagamento") ?? linha("Conta de recebimento"), c.contaBancaria);
  igual("resta", reais(linha("Em aberto")) ?? 0, c.resta ?? 0);
  return e;
}

function cobranca(p: PropostaIA, c: Certo) {
  const { e, igual } = diferencas(), um = linhaDe(p, "Cliente");
  const canal = (s = "") => (/e-mail/i.test(s) ? "email" : /whatsapp/i.test(s) ? "whatsapp" : "nenhum");
  const veio = um ? [{ nome: um, valor: reais(linhaDe(p, "Valor")), canal: canal(linhaDe(p, "Canal")) }]
    : p.linhas.filter((l) => !/^(Total|Para outro)/.test(l)).map((l) => ({ nome: l.split(":")[0], valor: reais(l), canal: canal(l) }));
  const chave = (l: { nome: string; valor?: number; canal: string }[]) => l.map((x) => `${x.nome.replace(/^Hospital /, "")}|${x.valor}|${x.canal}`).sort().join(" ; ");
  igual("clientes", chave(veio), chave(c.clientes));
  if (um && !p.linhas.some((l) => l.startsWith("Para: ") && /@|\(\d\d\)/.test(l))) e.push("sem destinatário");
  for (const f of c.fora ?? []) if (!cru(p.avisos.join(" ")).includes(cru(f))) e.push(`não disse que ${f} ficou de fora`);
  return e;
}

function compra(p: PropostaIA, c: Certo) {
  const { e, igual } = diferencas(), linha = (k: string) => linhaDe(p, k), os = linha("OS");
  const solto = (s: string) => cru(s).replace(/[^a-z0-9]/g, "").replace(/440v/, "");
  if (c.os ? !os?.startsWith(`${c.os},`) : !linha("Motivo")) e.push(`OS: ${os} x ${c.os}`);
  igual("itens", p.linhas.filter((l) => /^Item( \d+)?: /.test(l)).map((l) => {
    const m = /^Item(?: \d+)?: (.+), ([\d.]+(?:,\d+)?) [^ ,]+(?:, R\$.*)?$/.exec(espaco(l));
    return m ? `${solto(m[1])}=${Number(m[2].replace(/\./g, "").replace(",", "."))}` : `?${l}`;
  }).sort().join("|"), c.itens.map((i: Certo) => `${solto(i.produto ?? i.descricao)}=${i.quantidade}`).sort().join("|"));
  igual("fornecedor", linha("Fornecedor"), c.fornecedor ?? "a definir");
  igual("prazo", linha("Prazo necessário"), c.prazo ? c.prazo.split("-").reverse().join("/") : "não informado");
  return e;
}

/** `verbo`: uma frase sem número que a regra por palavras aceita. Com ela, sobram as outras travas (valor dito, dúvida) */
export const TAREFAS = {
  despesa: { ferramenta: "preparar_despesa", verbo: "lança a despesa", confere: despesa },
  baixa: { ferramenta: "preparar_baixa", verbo: "dá baixa", confere: baixa },
  cobranca: { ferramenta: "preparar_lembrete", verbo: "cobra os atrasados", confere: cobranca },
  compra: { ferramenta: "preparar_compra", verbo: "compra a peça", confere: compra },
} as const;
export type Tarefa = keyof typeof TAREFAS;
