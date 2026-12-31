/**
 * Mudança de sistema por cima do que já está no Frivo (ensaio da virada, 2ª rodada): a linha que casa com um cadastro
 * que já existe é comparada com ele. Igual fica de fora (não grava nada); diferente diz o que muda; e o cadastro mexido
 * no Frivo depois da última importação avisa, porque a planilha trocaria a correção (o Desfazer só apaga o que a
 * importação criou: o que ela atualizou não volta).
 */
import { formatarData } from "@/lib/utils";
import { type Repeticao } from "@/lib/financeiro/contrato-previsao";

/** Quanto depois do lote a gravação ainda é da própria importação (as idas de uma planilha grande) */
export const MARGEM_DA_IMPORTACAO_MS = 10 * 60_000;

export const MSG_IGUAL = "Já está igual no Frivo: nada muda.";

const ROTULOS: Record<string, string> = {
  nome: "nome", cpfCnpj: "CNPJ/CPF", documento: "CNPJ/CPF", nomeFantasia: "nome fantasia", pais: "país", tipoPessoa: "tipo de pessoa",
  inscricaoEstadual: "inscrição estadual", email: "e-mail", telefone: "telefone", celular: "celular", contato: "contato", cep: "CEP",
  endereco: "endereço", numero: "número", complemento: "complemento", bairro: "bairro", cidade: "cidade", estado: "UF",
  segmento: "segmento", origem: "origem", tabelaPrecoId: "tabela de preço", observacoes: "observações", descricao: "descrição",
  unidade: "unidade", valorPadrao: "preço", estoqueMinimo: "estoque mínimo", uso: "uso", categoriaProdutoId: "categoria", localEstoque: "local do estoque",
  codigoOrigem: "código de origem", ncm: "NCM", cest: "CEST", origemMercadoria: "origem da mercadoria",
  unidadeTributavel: "unidade tributável", gtin: "EAN", codigo: "código",
};

export const rotuloCampo = (k: string) => ROTULOS[k] ?? k.replace(/([A-Z])/g, " $1").toLowerCase();

/** O valor como texto comparável: data pelo dia, número e Decimal pelo número, texto sem espaço nas pontas, vazio = null */
export function normalizar(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object" && typeof (v as { toNumber?: unknown }).toNumber === "function") return String((v as { toNumber: () => number }).toNumber());
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "sim" : "não";
  const s = String(v).trim();
  return s === "" ? null : s;
}

export interface Diferenca { campo: string; antes: string | null; depois: string | null }

/**
 * O que a linha muda no cadastro: só os campos que vieram preenchidos (vazio não muda) e que o cadastro tem. Lista e
 * objeto (campo estruturado) não entram.
 */
export function diferencas(atual: Record<string, unknown>, dados: Record<string, unknown>, ignorar: string[] = []): Diferenca[] {
  const out: Diferenca[] = [];
  for (const [k, v] of Object.entries(dados)) {
    if (v === undefined || ignorar.includes(k) || !(k in atual)) continue;
    if (Array.isArray(v) || (v !== null && typeof v === "object" && !(v instanceof Date))) continue;
    const antes = normalizar(atual[k]), depois = normalizar(v);
    if (antes !== depois) out.push({ campo: k, antes, depois });
  }
  return out;
}

const curto = (s: string | null) => (s === null ? "vazio" : s.length > 40 ? `${s.slice(0, 39)}…` : s);
/** Campos em reais: aparecem como 1.234,50 */
const EM_REAIS = new Set(["valorPadrao", "valor", "valorMensal", "preco", "custo", "ultimoCusto"]);
const mostrar = (campo: string, s: string | null) =>
  s !== null && EM_REAIS.has(campo) && /^-?\d+(\.\d+)?$/.test(s) ? Number(s).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : curto(s);

/** "Muda: e-mail (a@x → b@y), telefone (vazio → (47) 3333-4444)." — até 4 campos, depois "e mais N" */
export function textoDasDiferencas(ds: Diferenca[], max = 4): string {
  const partes = ds.slice(0, max).map((d) => `${rotuloCampo(d.campo)} (${mostrar(d.campo, d.antes)} → ${mostrar(d.campo, d.depois)})`);
  return `Muda: ${partes.join(", ")}${ds.length > max ? ` e mais ${ds.length - max}` : ""}.`;
}

/** O cadastro foi mexido no Frivo depois da importação que o trouxe? A planilha trocaria a correção. */
export function avisoMexidoNoFrivo(atualizadoEm: Date, importadoEm: Date): string | null {
  if (atualizadoEm.getTime() <= importadoEm.getTime() + MARGEM_DA_IMPORTACAO_MS) return null;
  return `Alterado no Frivo em ${formatarData(atualizadoEm)}, depois da importação de ${formatarData(importadoEm)}: a planilha desfaz essa correção. Se a do Frivo é a certa, deixe a célula vazia.`;
}

/* ───────── Contratos: a planilha só cadastra, mas o que já está é comparado ───────── */

export interface ContratoNoFrivo {
  clienteId: string; tipo: string; status: string; periodicidade: string; intervaloMeses?: number | null;
  valorMensal: number | null; dataInicio: string; dataFim: string | null; diaVencimento: number | null;
  formaPagamento?: string | null; servicoId?: string | null; unidadeIds?: string[];
}

export interface ContratoDaPlanilha {
  clienteId?: string; tipo?: string; situacao?: string; repeticao?: Repeticao;
  valorMensal?: number; dataInicio?: string; dataFim?: string; diaVencimento?: number;
}

const brl = (n: number | null) => (n === null ? "vazio" : n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const dataBr = (s: string | null | undefined) => (s ? s.split("-").reverse().join("/") : "vazio");

/**
 * O que mudou entre o contrato do Frivo e a linha. "Ativo" na planilha é o mesmo que Ativo ou Suspenso no Frivo (o
 * contrato importado entra suspenso). Vazio na planilha não compara.
 */
export function diferencasDoContrato(
  f: ContratoNoFrivo, p: ContratoDaPlanilha,
  rotulo: { tipo: (v: string) => string; periodicidade: (v: Repeticao) => string; situacao: (v: string) => string },
): string[] {
  const out: string[] = [];
  const no = (o: string, a: string, b: string) => `${o}: ${a} no Frivo, ${b} na planilha`;
  if (p.clienteId && p.clienteId !== f.clienteId) out.push("cliente: é outro CNPJ/CPF na planilha");
  if (p.tipo && p.tipo !== f.tipo) out.push(no("tipo", rotulo.tipo(f.tipo), rotulo.tipo(p.tipo)));
  if (p.situacao) {
    // A planilha tem três situações: Vencido sai como Encerrado e as demais em vigor, como Ativo
    const mesmo = p.situacao === f.status || (p.situacao === "ENCERRADO" && f.status === "VENCIDO")
      || (p.situacao === "ATIVO" && !["ENCERRADO", "VENCIDO", "CANCELADO"].includes(f.status));
    if (!mesmo) out.push(no("situação", rotulo.situacao(f.status), rotulo.situacao(p.situacao)));
  }
  if (p.valorMensal !== undefined && (f.valorMensal === null || Math.abs(p.valorMensal - f.valorMensal) >= 0.005))
    out.push(no("valor mensal", brl(f.valorMensal), brl(p.valorMensal)));
  const [aqui, la] = [rotulo.periodicidade(f), p.repeticao ? rotulo.periodicidade(p.repeticao) : null];
  if (la && la !== aqui) out.push(no("periodicidade", aqui, la));
  if (p.diaVencimento !== undefined && p.diaVencimento !== f.diaVencimento) out.push(no("dia de vencimento", String(f.diaVencimento ?? "vazio"), String(p.diaVencimento)));
  if (p.dataInicio && p.dataInicio !== f.dataInicio) out.push(no("início", dataBr(f.dataInicio), dataBr(p.dataInicio)));
  if (p.dataFim && p.dataFim !== f.dataFim) out.push(no("fim", dataBr(f.dataFim), dataBr(p.dataFim)));
  return out;
}

/** A linha exportada que voltou editada, na planilha que só cadastra: as colunas mudadas e onde ajustar */
export const msgMudouNaPlanilha = (quem: string, colunas: string[], tela: string) =>
  `${quem} já está no Frivo e mudou na planilha: ${colunas.join(", ")}. A planilha não altera o que já existe: ajuste na tela ${tela} e retire a linha.`;

export const msgContratoIgual = (numero: string) => `Já está no Frivo, igual (${numero}): nada a fazer.`;

export const msgContratoMudou = (numero: string, ds: string[]) =>
  `numero: o ${numero} já está no Frivo e mudou: ${ds.join("; ")}. A planilha não altera contrato: ajuste na tela do contrato antes de ativar.`;
