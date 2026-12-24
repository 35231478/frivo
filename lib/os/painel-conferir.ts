/**
 * FICHA DA OS, parte 5c — O PAINEL CONFERIR: regra pura (tela e testes).
 *
 * Numa lista só, o que hoje está em dois lugares (docs/os-redesenho/proposta.md, seção 3.9):
 *  - os ITENS DA OS: o serviço executado (como orçado: já vem aprovado); o não executado fica de fora da cobrança;
 *  - o MATERIAL DE CAMPO COBRADO À PARTE (PJ4.2): o item que o técnico lançou e espera a conferência do preço e da
 *    quantidade — "Aprovar" (confirma como está) ou "Corrigir" (quantidade e preço na própria linha);
 *  - os ADICIONAIS: o decidido "Cobrar" com preço já vem aprovado; o "A avaliar" espera a decisão no atendimento;
 *  - o MATERIAL LANÇADO em campo que não vira cobrança (A17): a quantidade, com o destaque da conferência
 *    (estoque negativo, fora do previsto) — "Corrigir" a quantidade na própria linha.
 *
 * O material lançado que virou item cobrado aparece UMA vez, na linha do item (com o destaque do lançado).
 * Embaixo, "A cobrar" soma o que vai para a fatura. "Aprovar a conferência" espera as linhas de cobrança a olhar:
 * o material de campo a conferir (o servidor já recusa faturar com ele) e o adicional a decidir.
 */
import { round2 } from "@/lib/orcamentos/calculo";
import type { Destaque, TipoDestaque } from "@/lib/materiais/regras";

export type OrigemLinha = "servico" | "produto" | "campo" | "adicional" | "lancado";
/** aprovado: já vem certo; olhar: precisa de um clique (Aprovar, Corrigir, Decidir); fora: não entra na cobrança */
export type EstadoLinha = "aprovado" | "olhar" | "fora";

export interface LinhaConferir {
  /** `item:<id>`, `adicional:<id>` ou `lancado:<id>` */
  chave: string;
  origem: OrigemLinha;
  /** id do registro: o item da OS, o adicional ou a linha lançada em campo */
  id: string;
  descricao: string;
  detalhe: string;
  quantidade: number | null;
  unidade: string | null;
  valorUnitario: number | null;
  total: number | null;
  estado: EstadoLinha;
  /** Os destaques da conferência que são desta linha (pelo produto) */
  destaques: Destaque[];
  /** O que a linha oferece: aprovar e corrigir (quantidade e preço) o item de campo; corrigir a quantidade lançada; decidir o adicional */
  acoes: { aprovar?: true; corrigirPreco?: true; corrigirQuantidade?: true; decidir?: true };
}

export interface ItemDaOs {
  id: string; descricao: string; tipo?: string | null; quantidade: unknown; valorUnitario: unknown; valorTotal: unknown;
  executado?: boolean | null; conferirCampo?: boolean | null; materialCampoId?: string | null; produtoId?: string | null;
}
export interface AdicionalDaOs { id: string; descricao: string; statusCobranca: string; valor?: unknown }
export interface LancadoDaOs { id: string; produtoId: string | null; descricao: string; unidade: string; quantidade: number; tecnico: string | null; corrigido: boolean }

export interface EntradaPainel {
  itens: readonly ItemDaOs[];
  adicionais: readonly AdicionalDaOs[];
  lancados: readonly LancadoDaOs[];
  /** Os destaques da OS na fila (lib/materiais/conferencia-server); os com produto marcam a linha dele */
  destaques: readonly Destaque[];
  /** O preço que a fatura usa, por item: o aprovado no orçamento de origem (lib/faturamento-os › itensFaturaveisDaOs) */
  precosAprovados?: Readonly<Record<string, PrecoAprovado>>;
  /** Quanto da OS já está em fatura (a gerada na aprovação do orçamento, ou uma parcial) */
  faturado?: number;
}
export interface PrecoAprovado { valorUnitario: number; valorTotal: number }

export interface ResumoPainel {
  linhas: LinhaConferir[];
  /** Quanto vai para a fatura: itens executados, material de campo (como está agora) e adicionais a cobrar com preço, menos o já faturado */
  aCobrar: number;
  /** Quantas linhas pedem um clique antes de aprovar */
  paraOlhar: number;
  /** Quantas já vêm aprovadas */
  aprovadas: number;
  /** Os destaques da OS que não são de uma linha (ex.: "Não usei material") */
  destaquesDaOs: Destaque[];
}

const num = (v: unknown) => { const n = Number(v ?? 0); return Number.isFinite(n) ? n : 0; };
/** Os destaques que apontam um produto (estoque negativo e fora do previsto) */
const TIPOS_DA_LINHA = new Set<TipoDestaque>(["BAIXA_REPETIDA", "ESTOQUE_NEGATIVO", "FORA_DO_PREVISTO"]);

export function painelConferir(e: EntradaPainel): ResumoPainel {
  const destaquesDoProduto = (produtoId: string | null | undefined) =>
    produtoId ? e.destaques.filter((d) => TIPOS_DA_LINHA.has(d.tipo) && d.produtoId === produtoId) : [];
  const lancadoPorId = new Map(e.lancados.map((l) => [l.id, l]));
  const usados = new Set<string>();
  const linhas: LinhaConferir[] = [];

  for (const i of e.itens) {
    const quantidade = num(i.quantidade);
    // O material de campo a conferir segue pelo preço lançado: é ele que a linha corrige
    const aprovado = i.executado && !i.conferirCampo ? e.precosAprovados?.[i.id] : undefined;
    const valorUnitario = aprovado?.valorUnitario ?? num(i.valorUnitario);
    const valorTotal = aprovado?.valorTotal ?? num(i.valorTotal);
    const lancado = i.materialCampoId ? lancadoPorId.get(i.materialCampoId) ?? null : null;
    if (lancado) usados.add(lancado.id);
    const base = {
      chave: `item:${i.id}`, id: i.id, descricao: i.descricao, quantidade, unidade: lancado?.unidade ?? null, valorUnitario,
      destaques: destaquesDoProduto(lancado?.produtoId ?? i.produtoId),
    };
    if (i.materialCampoId || i.conferirCampo) {
      const quem = lancado?.tecnico ? ` · lançado por ${lancado.tecnico}` : "";
      linhas.push(i.conferirCampo
        ? { ...base, origem: "campo", detalhe: `Material de campo${quem} · confira o preço e a quantidade`, total: round2(quantidade * valorUnitario), estado: "olhar", acoes: { aprovar: true, corrigirPreco: true } }
        : { ...base, origem: "campo", detalhe: `Material de campo${quem} · conferido`, total: valorTotal, estado: "aprovado", acoes: {} });
      continue;
    }
    const origem: OrigemLinha = i.tipo === "PRODUTO" ? "produto" : "servico";
    const nome = origem === "produto" ? "Peça da OS" : "Serviço da OS";
    linhas.push(i.executado
      ? { ...base, origem, detalhe: `${nome} · executado`, total: valorTotal, estado: "aprovado", acoes: {} }
      : { ...base, origem, detalhe: `${nome} · não marcado como executado: fica fora da cobrança`, total: num(i.valorTotal), estado: "fora", acoes: {} });
  }

  for (const a of e.adicionais) {
    const valor = a.valor == null ? null : num(a.valor);
    const base = { chave: `adicional:${a.id}`, origem: "adicional" as const, id: a.id, descricao: a.descricao, quantidade: 1, unidade: null, destaques: [] };
    if (a.statusCobranca === "A_AVALIAR") {
      linhas.push({ ...base, detalhe: "Adicional pedido em campo · falta decidir a cobrança", valorUnitario: null, total: null, estado: "olhar", acoes: { decidir: true } });
    } else if (a.statusCobranca === "COBRAR" && valor != null && valor > 0) {
      linhas.push({ ...base, detalhe: "Adicional pedido em campo · decidido cobrar", valorUnitario: valor, total: valor, estado: "aprovado", acoes: {} });
    } else if (a.statusCobranca === "COBRAR") {
      linhas.push({ ...base, detalhe: "Adicional a cobrar sem preço · informe o preço no atendimento", valorUnitario: null, total: null, estado: "olhar", acoes: { decidir: true } });
    } else {
      linhas.push({ ...base, detalhe: "Adicional pedido em campo · decidido não cobrar", valorUnitario: null, total: null, estado: "fora", acoes: {} });
    }
  }

  // O lançado em campo que não virou item cobrado: só a quantidade (o preço já está no serviço)
  for (const l of e.lancados) {
    if (usados.has(l.id)) continue;
    const destaques = destaquesDoProduto(l.produtoId);
    linhas.push({
      chave: `lancado:${l.id}`, origem: "lancado", id: l.id, descricao: l.descricao,
      detalhe: ["Material lançado em campo", l.tecnico && `por ${l.tecnico}`, l.corrigido && "corrigido pelo escritório", "incluso no serviço"].filter(Boolean).join(" · "),
      quantidade: l.quantidade, unidade: l.unidade, valorUnitario: null, total: null,
      estado: destaques.length ? "olhar" : "aprovado", destaques, acoes: { corrigirQuantidade: true },
    });
  }

  // O adicional a decidir não tem total; o item fora da cobrança (não executado, não cobrar) não soma
  const aCobrar = Math.max(0, round2(linhas.reduce((s, l) => s + (l.estado !== "fora" && l.total != null ? l.total : 0), 0) - num(e.faturado)));
  return {
    linhas,
    aCobrar,
    paraOlhar: linhas.filter((l) => l.estado === "olhar").length,
    aprovadas: linhas.filter((l) => l.estado === "aprovado").length,
    destaquesDaOs: e.destaques.filter((d) => !TIPOS_DA_LINHA.has(d.tipo) || !d.produtoId),
  };
}

/**
 * As linhas que impedem "Aprovar a conferência": o material de campo a conferir (o Faturar recusa a OS com ele) e o
 * adicional sem decisão ou sem preço. O lançado com destaque só pede atenção: aprovar a conferência é o "visto" dele.
 */
export const bloqueiamAprovacao = (r: ResumoPainel) => r.linhas.filter((l) => l.estado === "olhar" && (l.origem === "campo" || l.origem === "adicional"));

/** O texto do botão quando falta algo antes de aprovar */
export function faltaAntesDeAprovar(r: ResumoPainel): string | null {
  const n = bloqueiamAprovacao(r).length;
  return n ? `Falta ${n === 1 ? "1 linha" : `${n} linhas`} antes de aprovar` : null;
}

/**
 * A frase do alto do painel: quem lançou as linhas (sem nome nas linhas, os técnicos da OS). "Ana lançou",
 * "Ana e Beto lançaram", "Ana, Beto e Caio lançaram"; ninguém: só o convite.
 */
export function quemLancou(lancados: readonly Pick<LancadoDaOs, "tecnico">[], tecnicosDaOs: readonly string[]): string {
  const nomes = [...new Set(lancados.map((l) => l.tecnico?.trim()).filter((n): n is string => !!n))];
  const quem = nomes.length ? nomes : [...new Set(tecnicosDaOs.map((n) => n.trim()).filter(Boolean))];
  const convite = "Aprove ou corrija aqui: nada precisa ser digitado de novo.";
  if (!quem.length) return convite;
  const lista = quem.length === 1 ? quem[0] : `${quem.slice(0, -1).join(", ")} e ${quem[quem.length - 1]}`;
  return `${lista} ${quem.length === 1 ? "lançou" : "lançaram"} em campo. ${convite}`;
}

/** "2 para olhar" no alto do painel (nada a olhar: "Tudo como lançado") */
export const rotuloParaOlhar = (n: number) => (n === 0 ? "Tudo como lançado" : n === 1 ? "1 para olhar" : `${n} para olhar`);

/**
 * A mesma pessoa confere, fatura e opera a OS (a empresa pequena; o administrador): o botão do topo vira "Conferir e
 * faturar" e o painel termina em "Aprovar e faturar". Quem só confere e fatura (o perfil Administrativo) confere aqui e
 * fatura no botão do topo, depois. A OS de contrato fatura pela medição: o painel só aprova. Com o valor já faturado (o
 * orçamento aprovado gerou a fatura), também só aprova: "Aprovar e faturar R$ 250,00" parecia cobrar de novo.
 */
export function conferirEFaturar(c: { conferir?: boolean; faturar: boolean; concluir: boolean }, os: { contrato: boolean; nadaACobrar: boolean; jaFaturada?: boolean }): boolean {
  return !!c.conferir && c.faturar && c.concluir && !os.contrato && !os.nadaACobrar && !os.jaFaturada;
}

/** A OS avulsa já está em fatura por inteiro (a faturada em parte ainda tem saldo) */
export const faturadaPorInteiro = (os: { fatura?: unknown; faturamento?: { saldo?: number | null } | null }): boolean =>
  !!os.fatura && !(Number(os.faturamento?.saldo ?? 0) > 0);

export const ROTULO_CONFERIR_E_FATURAR = "Conferir e faturar";
export const ROTULO_CONFERIR = "Conferir materiais";
/** O link que abre a OS com o painel aberto ("Aprovar e abrir a próxima", Pendências com uma OS só) */
export const urlConferirOs = (id: string) => `/ordens/${id}?conferir=1`;
