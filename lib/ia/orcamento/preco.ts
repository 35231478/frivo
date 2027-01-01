/**
 * FRIVO IA, FASE 3 (Entrega C) — o preço pelo custo na lista dos documentos: as regras puras.
 *  - material: o CUSTO MÉDIO do estoque (o custo de referência do sistema, decisão de 07/12); sem entrada no estoque, o
 *    da última nota de compra; sem nenhum dos dois, o custo informado no cadastro do produto; sem os três, sem custo;
 *  - serviço: horas × o custo da hora informado pela empresa ou, sem ele, o médio da equipe (o do Custo de pessoal); as horas vêm do documento
 *    quando ele diz, senão a pessoa preenche (vazio = sem custo);
 *  - deslocamento: km × custo por km + visitas × custo por visita (Configurações › Orçamentos e propostas);
 *  - preço = custo ÷ (1 − margem − impostos). Sem custo, o preço fica em branco e marcado: nunca inventado.
 * Nada aqui grava nem lê o banco (preco-server.ts faz isso).
 */

export interface ConfigPreco {
  /** Margem padrão sobre o preço (%) */
  margemPct: number;
  /** Impostos sobre a venda (%) */
  impostosPct: number;
  /** Custo por km rodado (R$); null = não configurado */
  custoKm: number | null;
  /** Custo fixo por visita (R$); null = não configurado */
  custoVisita: number | null;
  /** Custo de uma hora de uma pessoa da equipe (R$), digitado; null = o médio do Custo de pessoal */
  custoHora: number | null;
  /** Km médio de uma visita, ida e volta; só entra na formação de preço do serviço */
  kmVisita: number | null;
}

export const CONFIG_PRECO_PADRAO: ConfigPreco = { margemPct: 0, impostosPct: 0, custoKm: null, custoVisita: null, custoHora: null, kmVisita: null };

export const MARGEM_MAX = 90;
export const IMPOSTOS_MAX = 60;
/** Margem + impostos acima disso deixa o divisor perto de zero (preço sem sentido) */
export const SOMA_MAX = 95;
export const CUSTO_KM_MAX = 1_000;
export const CUSTO_VISITA_MAX = 100_000;
export const CUSTO_HORA_MAX = 10_000;
export const KM_VISITA_MAX = 10_000;

export const MSG_SOMA_ALTA = `Margem e impostos somados ficam abaixo de ${SOMA_MAX}%.`;

/** Confere a configuração; devolve a mensagem do primeiro problema ou null */
export function conferirConfigPreco(c: ConfigPreco): string | null {
  const ok = (n: number, max: number) => Number.isFinite(n) && n >= 0 && n <= max;
  if (!ok(c.margemPct, MARGEM_MAX)) return `Margem entre 0 e ${MARGEM_MAX}%.`;
  if (!ok(c.impostosPct, IMPOSTOS_MAX)) return `Impostos entre 0 e ${IMPOSTOS_MAX}%.`;
  if (c.margemPct + c.impostosPct >= SOMA_MAX) return MSG_SOMA_ALTA;
  if (c.custoKm != null && !ok(c.custoKm, CUSTO_KM_MAX)) return "Custo por km inválido.";
  if (c.custoVisita != null && !ok(c.custoVisita, CUSTO_VISITA_MAX)) return "Custo por visita inválido.";
  // Zero não é custo: a hora sem custo é o campo em branco
  if (c.custoHora != null && !(ok(c.custoHora, CUSTO_HORA_MAX) && c.custoHora > 0)) return "Custo da hora inválido.";
  if (c.kmVisita != null && !ok(c.kmVisita, KM_VISITA_MAX)) return "Km por visita inválido.";
  return null;
}

const centavos = (n: number) => Math.round(n * 100) / 100;

/** Preço = custo ÷ (1 − margem − impostos), em centavos; null sem custo (ou com configuração fora da regra) */
export function precoPeloCusto(custo: number | null | undefined, c: Pick<ConfigPreco, "margemPct" | "impostosPct">): number | null {
  if (custo == null || !Number.isFinite(custo) || custo <= 0) return null;
  const divisor = 1 - (c.margemPct + c.impostosPct) / 100;
  if (!(divisor > 1 - SOMA_MAX / 100)) return null;
  return centavos(custo / divisor);
}

/** O custo-hora médio da equipe: a média de quem tem custo; null se ninguém tem */
export function custoHoraMedio(custos: readonly number[]): number | null {
  const validos = custos.filter((c) => Number.isFinite(c) && c > 0);
  if (!validos.length) return null;
  return centavos(validos.reduce((s, c) => s + c, 0) / validos.length);
}

/** De onde saiu o custo da linha */
export type FonteCusto = "ESTOQUE" | "NOTA" | "INFORMADO" | "HORAS" | "DESLOCAMENTO";

export const ROTULO_FONTE: Record<FonteCusto, string> = {
  ESTOQUE: "custo médio do estoque",
  NOTA: "última nota de compra",
  INFORMADO: "custo informado no cadastro",
  HORAS: "horas × custo-hora da equipe",
  DESLOCAMENTO: "km e visitas",
};

/** Por que a linha ficou sem custo (o que a pessoa faz para ter) */
export type FaltaCusto = "FORA_DO_CADASTRO" | "SEM_COMPRA" | "SEM_HORAS" | "SEM_CUSTO_HORA" | "SEM_KM" | "SEM_CUSTO_DESLOCAMENTO";

export const ROTULO_FALTA: Record<FaltaCusto, string> = {
  FORA_DO_CADASTRO: "Fora do cadastro, sem custo",
  SEM_COMPRA: "Sem compra e sem custo informado no produto",
  SEM_HORAS: "Preencha as horas para ter o custo",
  SEM_CUSTO_HORA: "Custo da hora não configurado",
  SEM_KM: "Preencha o km e as visitas",
  SEM_CUSTO_DESLOCAMENTO: "Configure o custo por km e por visita",
};

/** A linha como a regra lê */
export interface LinhaParaCusto {
  tipo: "MATERIAL" | "SERVICO" | "DESLOCAMENTO";
  /** O produto (material) ou serviço do cadastro; null = fora do cadastro */
  cadastroId: string | null;
  quantidade: number | null;
  horas: number | null;
  km: number | null;
}

/** O que a regra precisa além da linha */
export interface InsumosDeCusto {
  config: ConfigPreco;
  /** produtoId → custo médio do estoque (por unidade do produto) */
  custosMedios: ReadonlyMap<string, number>;
  /** produtoId → custo da última nota de compra (por unidade do produto) */
  custosDeNota: ReadonlyMap<string, number>;
  /** produtoId → custo informado no cadastro (por unidade do produto) */
  custosInformados?: ReadonlyMap<string, number>;
  /** O custo da hora de uma pessoa (informado ou o médio da equipe); null = sem custo */
  custoHora: number | null;
}

/** O custo e o preço de uma linha, por unidade */
export interface PrecoDaLinha {
  /** Custo por unidade da linha; null = sem custo */
  custoUnit: number | null;
  fonte: FonteCusto | null;
  /** Preço por unidade pelo custo; null = em branco (sem custo) */
  preco: number | null;
  falta: FaltaCusto | null;
}

const semCusto = (falta: FaltaCusto): PrecoDaLinha => ({ custoUnit: null, fonte: null, preco: null, falta });

/** A quantidade que divide o custo total da linha (vazia ou zero conta como 1, como no editor) */
const qtd = (q: number | null) => (q != null && q > 0 ? q : 1);

export function precoDaLinha(l: LinhaParaCusto, ins: InsumosDeCusto): PrecoDaLinha {
  let custoUnit: number | null = null;
  let fonte: FonteCusto | null = null;
  if (l.tipo === "MATERIAL") {
    if (!l.cadastroId) return semCusto("FORA_DO_CADASTRO");
    const medio = ins.custosMedios.get(l.cadastroId);
    const nota = ins.custosDeNota.get(l.cadastroId);
    const informado = ins.custosInformados?.get(l.cadastroId);
    if (medio != null && medio > 0) { custoUnit = medio; fonte = "ESTOQUE"; }
    else if (nota != null && nota > 0) { custoUnit = nota; fonte = "NOTA"; }
    else if (informado != null && informado > 0) { custoUnit = informado; fonte = "INFORMADO"; }
    else return semCusto("SEM_COMPRA");
  } else if (l.tipo === "SERVICO") {
    if (l.horas == null || !(l.horas > 0)) return semCusto("SEM_HORAS");
    if (ins.custoHora == null || !(ins.custoHora > 0)) return semCusto("SEM_CUSTO_HORA");
    custoUnit = (l.horas * ins.custoHora) / qtd(l.quantidade);
    fonte = "HORAS";
  } else {
    const visitas = qtd(l.quantidade);
    const km = l.km != null && l.km > 0 ? l.km : 0;
    const { custoKm, custoVisita } = ins.config;
    if (custoKm == null && custoVisita == null) return semCusto("SEM_CUSTO_DESLOCAMENTO");
    if (km > 0 && custoKm == null) return semCusto("SEM_CUSTO_DESLOCAMENTO");
    const total = km * (custoKm ?? 0) + visitas * (custoVisita ?? 0);
    if (!(total > 0)) return semCusto(km > 0 || custoKm == null ? "SEM_CUSTO_DESLOCAMENTO" : "SEM_KM");
    custoUnit = total / visitas;
    fonte = "DESLOCAMENTO";
  }
  const unit = Math.round(custoUnit * 10_000) / 10_000;
  return { custoUnit: unit, fonte, preco: precoPeloCusto(unit, ins.config), falta: null };
}

/** "Deslocamento: 120 km, 3 visitas" — a descrição da linha no orçamento */
export function descricaoDeslocamento(km: number | null, visitas: number | null): string {
  const v = qtd(visitas);
  const partes = [km != null && km > 0 ? `${km.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} km` : null, `${v} ${v === 1 ? "visita" : "visitas"}`];
  return `Deslocamento: ${partes.filter(Boolean).join(", ")}`;
}
