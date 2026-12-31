/**
 * FORMAÇÃO DE PREÇO do serviço, com a conta aberta. Regras puras, para uma unidade do serviço:
 *  - hora da equipe: tempo previsto × pessoas × custo da hora (o informado pela empresa ou o médio do Custo de pessoal);
 *  - materiais: custo × quantidade dos materiais inclusos. A peça cobrada à parte tem preço próprio e fica fora;
 *  - deslocamento: visitas × (custo fixo por visita + km por visita × custo por km). Visitas em branco = 1; zero = fora;
 *  - preço = custo ÷ (1 − margem − impostos), a mesma fórmula do preço pelo custo do orçamento.
 * Custo que falta deixa o preço EM BRANCO e diz o que falta: nunca vira zero nem preço de mercado. Nada aqui grava: o
 * preço cadastrado só muda quando a pessoa usa o sugerido e salva.
 */
import type { MaterialEfetivo } from "@/lib/estoque/composicao";
import { round2 } from "@/lib/arredondar";
import { precoPeloCusto, type ConfigPreco } from "@/lib/ia/orcamento/preco";

export interface EntradaDoPreco {
  horas: number | null;
  /** Em branco conta 1 */
  pessoas: number | null;
  /** Visitas para uma unidade do serviço. Em branco conta 1; zero deixa o deslocamento fora */
  visitas: number | null;
  materiais: readonly MaterialEfetivo[];
  custos: ReadonlyMap<string, number>;
  config: ConfigPreco;
  /** O custo da hora que vale: o informado ou o médio da equipe; null = nenhum */
  custoHora: number | null;
}

export type ChaveDaLinha = "HORA" | "MATERIAIS" | "DESLOCAMENTO";
export interface LinhaDoPreco {
  chave: ChaveDaLinha;
  rotulo: string;
  /** A conta escrita: "3 h × 2 pessoas × R$ 38,00" */
  conta: string;
  /** null = falta custo */
  valor: number | null;
}
/** Onde se resolve o que falta */
export type OndeFalta = "SERVICO" | "PRODUTO" | "EMPRESA";
export interface FaltaDoPreco { onde: OndeFalta; texto: string }
const FALTA = "Falta custo";

export interface FormacaoDoPreco {
  linhas: LinhaDoPreco[];
  faltas: FaltaDoPreco[];
  custo: number | null;
  impostos: number | null;
  margem: number | null;
  preco: number | null;
  /** Os produtos inclusos que ainda não têm custo nenhum */
  semCusto: { id: string; nome: string; unidade: string }[];
  /** Peças do serviço que ficam fora, por serem cobradas à parte */
  aParte: number;
}

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const conta = (n: number, um: string, varios: string) => `${num(n)} ${n === 1 ? um : varios}`;

/** O deslocamento de uma visita; null = a empresa ainda não configurou */
export function custoDaVisita(c: ConfigPreco): number | null {
  if (c.custoVisita == null && c.custoKm == null) return null;
  if (c.custoKm != null && c.custoKm > 0 && c.kmVisita == null) return null;
  return round2((c.custoVisita ?? 0) + (c.custoKm ?? 0) * (c.kmVisita ?? 0));
}

export function formarPreco(e: EntradaDoPreco): FormacaoDoPreco {
  const faltas: FaltaDoPreco[] = [];
  const linhas: LinhaDoPreco[] = [];

  // Hora da equipe
  const pessoas = e.pessoas ?? 1;
  let hora: number | null = null, contaHora = e.horas == null ? "Falta o tempo previsto" : FALTA;
  if (e.horas == null) faltas.push({ onde: "SERVICO", texto: "Tempo previsto" });
  if (e.custoHora == null && e.horas !== 0) faltas.push({ onde: "EMPRESA", texto: "Custo da hora por pessoa" });
  if (e.horas != null && (e.custoHora != null || e.horas === 0)) {
    hora = round2(e.horas * pessoas * (e.custoHora ?? 0));
    contaHora = e.horas === 0 ? "0 h" : `${num(e.horas)} h × ${conta(pessoas, "pessoa", "pessoas")} × ${brl(e.custoHora!)}`;
  }
  linhas.push({ chave: "HORA", rotulo: "Hora da equipe", conta: contaHora, valor: hora });

  // Materiais inclusos
  const inclusos = e.materiais.filter((m) => m.comportamento !== "VENDA_A_PARTE");
  const semCusto = [...new Map(inclusos.filter((m) => !((e.custos.get(m.produtoId) ?? 0) > 0)).map((m) => [m.produtoId, { id: m.produtoId, nome: m.nome, unidade: m.unidade }])).values()];
  for (const p of semCusto) faltas.push({ onde: "PRODUTO", texto: p.nome });
  const materiais = semCusto.length ? null : round2(inclusos.reduce((s, m) => s + m.quantidade * e.custos.get(m.produtoId)!, 0));
  linhas.push({
    chave: "MATERIAIS", rotulo: "Materiais inclusos", valor: materiais,
    conta: !inclusos.length ? "Nenhum material incluso" : semCusto.length ? `${semCusto.length} de ${conta(inclusos.length, "material", "materiais")} sem custo` : conta(inclusos.length, "material", "materiais"),
  });

  // Deslocamento
  const visitas = e.visitas ?? 1;
  const porVisita = custoDaVisita(e.config);
  let desloc: number | null = null, contaDesloc = FALTA;
  if (visitas === 0) { desloc = 0; contaDesloc = "Fora do preço"; }
  else if (porVisita == null) faltas.push({ onde: "EMPRESA", texto: e.config.custoKm == null ? "Custo por visita ou por km" : "Km por visita" });
  else {
    const { custoKm, kmVisita, custoVisita } = e.config;
    const km = custoKm ? `${num(kmVisita ?? 0)} km × ${brl(custoKm)}` : null;
    desloc = round2(visitas * porVisita);
    contaDesloc = `${conta(visitas, "visita", "visitas")} × ${km && custoVisita ? `(${brl(custoVisita)} + ${km})` : km ?? brl(custoVisita ?? 0)}`;
  }
  linhas.push({ chave: "DESLOCAMENTO", rotulo: "Deslocamento", conta: contaDesloc, valor: desloc });

  // Margem zero é margem que ninguém informou: o preço sairia igual ao custo
  if (!(e.config.margemPct > 0)) faltas.push({ onde: "EMPRESA", texto: "Margem padrão" });

  const custo = hora == null || materiais == null || desloc == null ? null : round2(hora + materiais + desloc);
  const preco = faltas.length ? null : precoPeloCusto(custo, e.config);
  const impostos = preco == null ? null : round2(preco * e.config.impostosPct / 100);
  return {
    linhas, faltas, custo, impostos, preco, semCusto,
    // A margem é o que sobra: a soma das linhas fecha com o preço no centavo
    margem: preco == null ? null : round2(preco - custo! - impostos!),
    aParte: new Set(e.materiais.filter((m) => m.comportamento === "VENDA_A_PARTE").map((m) => m.produtoId)).size,
  };
}

/** A margem (%) que um preço já cadastrado deixa, com o custo e os impostos de hoje; null sem preço ou sem custo */
export function margemDoPreco(preco: number | null, custo: number | null, impostosPct: number): number | null {
  if (preco == null || !(preco > 0) || custo == null) return null;
  return Math.round(((preco - custo) / preco * 100 - impostosPct) * 10) / 10;
}
