/**
 * O histórico do orçamento por campo (Field: quem mudou o quê, com o antes e o depois). Regras puras.
 *
 * Cada edição vira UM evento "CAMPOS" em orcamento_eventos, com uma linha por campo no detalhe: campo, antes e depois
 * separados por tabulação. O retrato (lib/orcamentos/historico-campos-server) nunca leva custo.
 */
export const TIPO_CAMPOS = "CAMPOS";

export interface MudancaDeCampo { campo: string; antes: string; depois: string }

/** Uma linha de item como o histórico a conta: "2 × R$ 980,00" */
export interface ItemDoRetrato { grupo: "Produto" | "Serviço" | "Despesa"; descricao: string; valor: string; observacao?: string | null; materiais?: string | null; /** "Térreo · Recepção" */ pavimento?: string | null; equipamentos?: string | null }
export interface RetratoDoOrcamento {
  campos: [rotulo: string, valor: string | null | undefined][];
  itens: ItemDoRetrato[];
  /** O nome na tela do campo que muda de nome (o valor da cobrança leva a frequência): a chave do campo e o nome dele */
  nomes?: Record<string, string>;
}

const MAX_LINHAS = 60;
const MAX_VALOR = 160;
/** Quanto do texto igual fica antes do pedaço que mudou, num texto longo */
const CONTEXTO = 30;
const limpo = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const curto = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);
const cortado = (s: string) => curto(s, MAX_VALOR);

/** Texto longo: só o pedaço que mudou, para o antes e o depois não saírem iguais no corte */
export function trechoQueMudou(antes: string, depois: string): [string, string] {
  if (antes.length <= MAX_VALOR && depois.length <= MAX_VALOR) return [antes, depois];
  let i = 0;
  while (i < antes.length && i < depois.length && antes[i] === depois[i]) i++;
  let inicio = Math.max(0, i - CONTEXTO);
  // Não corta palavra ao meio
  if (inicio > 0) { const espaco = antes.lastIndexOf(" ", inicio); inicio = espaco > 0 ? espaco + 1 : inicio; }
  const pedaco = (s: string) => (s.length > inicio ? cortado(`${inicio > 0 ? "…" : ""}${s.slice(inicio)}`) : inicio > 0 && s ? "…" : s);
  return [pedaco(antes), pedaco(depois)];
}

const mudanca = (campo: string, a: string | null | undefined, d: string | null | undefined): MudancaDeCampo[] => {
  const x = limpo(a), y = limpo(d);
  if (x === y) return [];
  const [antes, depois] = trechoQueMudou(x, y);
  return [{ campo: limpo(campo).slice(0, 120), antes, depois }];
};

const mesmoLugar = (a: ItemDoRetrato, d: ItemDoRetrato) => limpo(a.pavimento) === limpo(d.pavimento);
const iguais = (a: ItemDoRetrato, d: ItemDoRetrato) => a.valor === d.valor && limpo(a.observacao) === limpo(d.observacao) && limpo(a.materiais) === limpo(d.materiais);

/**
 * Do par mais certo para o menos: a linha idêntica no mesmo pavimento, a do mesmo pavimento (o item repetido em vários
 * andares: a que mudou de preço não troca de andar com a vizinha), a idêntica que mudou de pavimento, a da mesma
 * observação, a do mesmo valor, a que sobrou
 */
const PARES: ((a: ItemDoRetrato, d: ItemDoRetrato) => boolean)[] = [
  (a, d) => mesmoLugar(a, d) && iguais(a, d),
  (a, d) => !!limpo(d.pavimento) && mesmoLugar(a, d) && limpo(a.observacao) === limpo(d.observacao),
  iguais,
  (a, d) => !!limpo(d.pavimento) && mesmoLugar(a, d),
  (a, d) => !!limpo(d.observacao) && limpo(a.observacao) === limpo(d.observacao),
  (a, d) => a.valor === d.valor,
  () => true,
];

/**
 * Os itens: o de mesma descrição é o mesmo item (quantidade, preço, observação e materiais comparados); o que sobra na
 * mesma posição do grupo foi trocado; o resto entrou ou saiu. O mesmo item em vários ambientes (a proposta de um prédio)
 * leva o pavimento ou a observação no nome, para o histórico dizer qual das linhas mudou.
 */
function mudancasDosItens(antes: ItemDoRetrato[], depois: ItemDoRetrato[]): MudancaDeCampo[] {
  const saida: MudancaDeCampo[] = [];
  for (const grupo of ["Produto", "Serviço", "Despesa"] as const) {
    const a = antes.filter((x) => x.grupo === grupo), d = depois.filter((x) => x.grupo === grupo);
    const vezes = (l: ItemDoRetrato[]) => l.reduce((m, x) => m.set(limpo(x.descricao), (m.get(limpo(x.descricao)) ?? 0) + 1), new Map<string, number>());
    const [emA, emD] = [vezes(a), vezes(d)];
    const nomeDe = (x: ItemDoRetrato) => {
      const nome = limpo(x.descricao), onde = limpo(x.pavimento) || limpo(x.observacao);
      const repetido = (emA.get(nome) ?? 0) > 1 || (emD.get(nome) ?? 0) > 1;
      return repetido && onde ? `${curto(nome, 60)} (${curto(onde, 40)})` : nome;
    };
    const parDe = new Map<number, number>(), usados = new Set<number>();
    for (const combina of PARES) d.forEach((item, i) => {
      if (parDe.has(i)) return;
      const k = a.findIndex((x, n) => !usados.has(n) && limpo(x.descricao) === limpo(item.descricao) && combina(x, item));
      if (k >= 0) { parDe.set(i, k); usados.add(k); }
    });
    const novos = new Map<number, ItemDoRetrato>();
    d.forEach((item, i) => {
      const k = parDe.get(i);
      if (k === undefined) { novos.set(i, item); return; }
      const nome = cortado(nomeDe(a[k]));
      saida.push(
        ...mudanca(`${grupo}: ${nome}`, a[k].valor, item.valor),
        ...mudanca(`Observação: ${nome}`, a[k].observacao, item.observacao),
        ...mudanca(`Materiais: ${nome}`, a[k].materiais, item.materiais),
        ...mudanca(`Pavimento: ${nome}`, a[k].pavimento, item.pavimento),
        ...mudanca(`Equipamentos: ${nome}`, a[k].equipamentos, item.equipamentos),
      );
    });
    const inteiro = (x: ItemDoRetrato) => `${nomeDe(x)} · ${x.valor}`;
    a.forEach((x, k) => {
      if (usados.has(k)) return;
      const trocado = novos.get(k);
      novos.delete(k);
      saida.push(...mudanca(grupo, inteiro(x), trocado ? inteiro(trocado) : ""));
    });
    for (const x of novos.values()) saida.push(...mudanca(grupo, "", inteiro(x)));
  }
  return saida;
}

export function mudancasDoOrcamento(antes: RetratoDoOrcamento, depois: RetratoDoOrcamento): MudancaDeCampo[] {
  const era = new Map(antes.campos.map(([rotulo, v]) => [rotulo, v]));
  const agora = new Map(depois.campos.map(([rotulo, v]) => [rotulo, v]));
  const rotulos = [...new Set([...agora.keys(), ...era.keys()])];
  return [...rotulos.flatMap((r) => mudanca(depois.nomes?.[r] ?? antes.nomes?.[r] ?? r, era.get(r), agora.get(r))), ...mudancasDosItens(antes.itens, depois.itens)];
}

/** O detalhe gravado; null = nada mudou */
export function detalheDasMudancas(m: MudancaDeCampo[]): string | null {
  if (!m.length) return null;
  const linhas = m.slice(0, MAX_LINHAS).map((x) => [x.campo, x.antes, x.depois].join("\t"));
  const resto = m.length - MAX_LINHAS;
  return [...linhas, ...(resto > 0 ? [[`Mais ${resto} alterações`, "", ""].join("\t")] : [])].join("\n");
}

/** Os eventos que já guardavam "antes → depois" numa frase, e o nome do campo de cada um */
const CAMPO_DO_EVENTO: Record<string, string> = { VALOR: "Total", STATUS: "Situação", VENDEDOR: "Vendedor", MARCADORES: "Marcadores", CONTRATANTE: "Contratante" };

/** O evento em mudanças de campo, para as linhas do histórico; [] = o evento não é de campo (envio, OS gerada, aprovação…) */
export function mudancasDoEvento(tipo: string, detalhe: string | null): MudancaDeCampo[] {
  if (!detalhe) return [];
  if (tipo === TIPO_CAMPOS) {
    return detalhe.split("\n").map((l) => { const [campo, antes = "", depois = ""] = l.split("\t"); return { campo, antes, depois }; });
  }
  const campo = CAMPO_DO_EVENTO[tipo];
  const m = campo ? /^(?:(Total|Vendedor|Validade): )?([\s\S]*?) → ([\s\S]*?)(?:\. Motivo: [\s\S]*)?$/.exec(detalhe) : null;
  return m ? [{ campo: m[1] ?? campo, antes: m[2], depois: m[3] }] : [];
}

/** O motivo que alguns eventos guardam depois do antes e depois (troca de vendedor) */
export const motivoDoEvento = (tipo: string, detalhe: string | null): string | null =>
  (tipo === "VENDEDOR" && /\. Motivo: ([\s\S]*)$/.exec(detalhe ?? "")?.[1]) || null;
