/**
 * Pedido de Compra (PCI) — regras puras (servidor, tela e testes usam as mesmas):
 * ciclo de status automático, quando dá para editar, número, histórico das edições, origem
 * (OS/orçamento/avulso), quem pode ver/editar e o texto da última compra do produto.
 *
 *   Solicitado → Em cotação (ao enviar o PC por e-mail ou WhatsApp) → Parcial / Concluído (a NF casou parte /
 *   todos os itens) | Cancelado. "Comprado" e "Entregue" são legados (o SQL migra).
 */
import { round2, totalDaConta } from "@/lib/arredondar";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { pode, type Permissoes } from "@/lib/permissoes";

import { saudacao } from "@/lib/mensagens/saudacao";
import { SEM_CUSTOS, type CustosCompra, type MovimentoTela, type TipoCompra } from "@/lib/compras/movimento";
import type { MedidaCompra } from "@/lib/compras/item-medida";
import type { ParcelaPlano } from "@/lib/financeiro/parcelas";
import { numeroDigitado } from "@/lib/forms/erros";
export type StatusPedido = "SOLICITADO" | "COTANDO" | "PARCIAL" | "CONCLUIDO" | "CANCELADO" | "COMPRADO" | "ENTREGUE";

/** O ciclo, na ordem (filtro da lista e trilha da tela) */
export const CICLO_PEDIDO: StatusPedido[] = ["SOLICITADO", "COTANDO", "PARCIAL", "CONCLUIDO", "CANCELADO"];

export const LABEL_STATUS_PEDIDO: Record<StatusPedido, string> = {
  SOLICITADO: "Solicitado",
  COTANDO: "Em cotação",
  PARCIAL: "Parcial",
  CONCLUIDO: "Concluído",
  CANCELADO: "Cancelado",
  COMPRADO: "Comprado",
  ENTREGUE: "Entregue",
};

export const CLASSE_STATUS_PEDIDO: Record<StatusPedido, string> = {
  SOLICITADO: "badge-base bg-primary-50 text-primary-700",
  COTANDO: "badge-base bg-atencao-claro text-atencao-texto",
  PARCIAL: "badge-base bg-acento-claro text-acento",
  CONCLUIDO: "badge-base bg-success-50 text-success-700",
  CANCELADO: "badge-base bg-surface-linha text-ink-muted",
  COMPRADO: "badge-base bg-acento-claro text-acento-hover",
  ENTREGUE: "badge-base bg-success-50 text-success-700",
};

/** Encerrado: não edita, não envia, não cancela */
export const STATUS_ENCERRADOS = ["CONCLUIDO", "CANCELADO", "ENTREGUE"] as const satisfies readonly StatusPedido[];
export const pedidoEncerrado = (status: string) => (STATUS_ENCERRADOS as readonly string[]).includes(status);

/** Editar itens, prazo, comprador, fornecedor e observação: até concluir ou cancelar */
export const pedidoEditavel = (status: string) => !pedidoEncerrado(status);

/**
 * Enviar o PC ao fornecedor (e-mail ou WhatsApp): o pedido solicitado passa a "Em cotação"; os outros ficam.
 * Baixar o PDF não muda a situação (varredura 16/12, CO-07: quem baixa pode só querer ver o pedido).
 */
export const statusAposEnvio = (status: string, canal: CanalEnvioPedido, movimento?: string | null): string =>
  // O Pedido de compra escolhido na tela da compra já está combinado: enviar não faz dele uma cotação
  (canal !== "BAIXAR" && status === "SOLICITADO" && movimento !== "PEDIDO" ? "COTANDO" : status);


/** PC avulso (sem OS/orçamento): o motivo padrão */
export const MOTIVO_AVULSO_PADRAO = "Reposição de estoque";

// ───────────────────────── Origem ─────────────────────────

export interface OrigemEntrada {
  ordemServico?: { id: string; numero: string } | null;
  orcamento?: { id: string; codigo: string; ordensServico?: { id: string; numero: string }[] | null } | null;
  /** Projetos O-3: a obra que pediu (aba Materiais) */
  projeto?: { id: string; numero: string } | null;
}
export interface Origem {
  tipo: "OS" | "ORCAMENTO" | "OBRA" | "AVULSO";
  os: { id: string; numero: string } | null;
  orcamento: { id: string; codigo: string } | null;
  obra?: { id: string; numero: string } | null;
}

/**
 * De onde veio o pedido: direto de uma OS → a OS; de um orçamento que está dentro de uma OS → a OS
 * (e o orçamento); de um orçamento solto → o orçamento; nada → avulso.
 */
export function origemDoPedido(p: OrigemEntrada): Origem {
  const orc = p.orcamento ? { id: p.orcamento.id, codigo: p.orcamento.codigo } : null;
  const os = p.ordemServico ?? p.orcamento?.ordensServico?.[0] ?? null;
  if (os) return { tipo: "OS", os: { id: os.id, numero: os.numero }, orcamento: orc };
  if (orc) return { tipo: "ORCAMENTO", os: null, orcamento: orc };
  if (p.projeto) return { tipo: "OBRA", os: null, orcamento: null, obra: { id: p.projeto.id, numero: p.projeto.numero } };
  return { tipo: "AVULSO", os: null, orcamento: null };
}

// ───────────────────────── Permissões ─────────────────────────

export interface UsuarioPedido { id: string; role?: string; permissoes?: unknown }
export interface PedidoAcesso {
  ordemServicoId: string | null;
  orcamentoId: string | null;
  projetoId?: string | null;
  compradorId: string | null;
  solicitanteId?: string | null;
}

/**
 * Ver: Compras, o comprador designado, quem pediu (recebe o aviso quando a NF chega) ou quem vê a
 * OS/orçamento de origem
 */
export function podeVerPedido(user: UsuarioPedido, pedido: PedidoAcesso): boolean {
  const p = user.permissoes as Permissoes;
  return pode(p, "compras", "visualizar", user.role)
    || pedido.compradorId === user.id
    || (!!pedido.solicitanteId && pedido.solicitanteId === user.id)
    || (!!pedido.ordemServicoId && pode(p, "ordens", "visualizar", user.role))
    || (!!pedido.orcamentoId && pode(p, "orcamentos", "visualizar", user.role))
    || (!!pedido.projetoId && pode(p, "projetos", "visualizar", user.role));
}

/** Baixar/enviar o PC ao fornecedor: quem tem Compras ou o comprador designado (recebeu o aviso) */
export function podeEnviarPedido(user: UsuarioPedido, pedido: PedidoAcesso): boolean {
  return pode(user.permissoes as Permissoes, "compras", "visualizar", user.role) || pedido.compradorId === user.id;
}

/**
 * Editar/cancelar: Compras › Gerenciar, o comprador designado, quem pediu, ou quem edita a
 * OS/orçamento de origem. O status (encerrado) é conferido à parte.
 */
export function podeEditarPedido(user: UsuarioPedido, pedido: PedidoAcesso): boolean {
  const p = user.permissoes as Permissoes;
  return pode(p, "compras", "gerenciar", user.role)
    || pedido.compradorId === user.id
    || (!!pedido.solicitanteId && pedido.solicitanteId === user.id)
    || (!!pedido.ordemServicoId && pode(p, "ordens", "editar", user.role))
    || (!!pedido.orcamentoId && pode(p, "orcamentos", "editar", user.role))
    || (!!pedido.projetoId && pode(p, "projetos", "editar", user.role));
}

/**
 * Valores do pedido (estimado, real, cotações, recebimentos, parcelas e anexos): Compras, Financeiro, o comprador designado,
 * quem edita o orçamento ou a obra de origem, ou quem vê o custo de compra (lib/estoque/custo-acesso). Quem chega pela OS,
 * mesmo editando a OS ou o pedido, vê itens, situação e previsão, sem preço (decisão da coordenação, 01/01/2027).
 */
export function veValoresDoPedido(user: UsuarioPedido, pedido: PedidoAcesso): boolean {
  const p = user.permissoes as Permissoes;
  return pode(p, "compras", "visualizar", user.role) || pode(p, "financeiro", "visualizar", user.role)
    || pode(p, "compras", "gerenciar", user.role) || pedido.compradorId === user.id
    || (!!pedido.orcamentoId && pode(p, "orcamentos", "editar", user.role)) || (!!pedido.projetoId && pode(p, "projetos", "editar", user.role))
    || usuarioVeCustoDeCompra(user);
}

/** O pedido para quem não vê os valores: itens, quantidades, situação e datas; nada de preço */
export function pedidoSemValores(t: PedidoTela): PedidoTela {
  return {
    ...t, veValores: false,
    itens: t.itens.map((i) => ({ ...i, valorEstimado: null, valorReal: null, valorCompra: null, valorPago: null, medida: i.medida && { ...i.medida, valor: null } })),
    recebimentos: [],
    ...(t.compra && { compra: {
      ...t.compra, custos: SEM_CUSTOS, parcelas: [], totalItens: 0, total: 0, conta: null, formaPagamento: null,
      resumo: undefined, faltaCustos: undefined, previstas: [], anexos: [],
      // A tela da compra é de preço: quem não o vê edita itens e prazo no próprio painel
      podeAlterar: false,
    } }),
    eventos: t.eventos.map((e) => (e.detalhe?.includes("R$") ? { ...e, detalhe: null } : e)),
  };
}

/** Comprador responsável: só quem tem Compras */
export const temAcessoCompras = (u: { role?: string | null; permissoes?: unknown }) =>
  pode(u.permissoes as Permissoes, "compras", "visualizar", u.role ?? undefined);

// ───────────────────────── Histórico da edição ─────────────────────────

export interface ItemComparavel { id?: string | null; produtoId?: string | null; descricao: string; quantidade: number; unidade: string }
export interface PedidoComparavel {
  prazoNecessario: string | null; // "AAAA-MM-DD"
  compradorNome: string | null;
  fornecedorNome: string | null;
  observacao: string | null;
  /** Só no PC avulso */
  motivo?: string | null;
  itens: ItemComparavel[];
  /** Os campos da tela da compra (rótulo → texto), quando ela é que salvou */
  campos?: Record<string, string | null>;
}

const num = (n: number) => String(Math.round(n * 1000) / 1000).replace(".", ",");
const dataBR = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");
const t = (v: string | null | undefined) => (v ?? "").trim();

/** O que mudou numa edição, uma linha por mudança (vai para o histórico). Vazio = nada mudou. */
export function mudancasPedido(antes: PedidoComparavel, depois: PedidoComparavel): string[] {
  const m: string[] = [];
  if ((antes.prazoNecessario ?? null) !== (depois.prazoNecessario ?? null)) m.push(`Prazo necessário: ${dataBR(antes.prazoNecessario)} → ${dataBR(depois.prazoNecessario)}`);
  if (t(antes.compradorNome) !== t(depois.compradorNome)) m.push(`Comprador: ${t(antes.compradorNome) || "—"} → ${t(depois.compradorNome) || "—"}`);
  if (t(antes.fornecedorNome) !== t(depois.fornecedorNome)) m.push(`Fornecedor: ${t(antes.fornecedorNome) || "—"} → ${t(depois.fornecedorNome) || "—"}`);
  if (t(antes.observacao) !== t(depois.observacao)) m.push(t(depois.observacao) ? "Observação alterada" : "Observação removida");
  if (t(antes.motivo) !== t(depois.motivo)) m.push(`Motivo: ${t(antes.motivo) || "—"} → ${t(depois.motivo) || "—"}`);

  for (const [rotulo, valor] of Object.entries(depois.campos ?? {})) {
    const era = antes.campos?.[rotulo];
    if (t(era) !== t(valor)) m.push(`${rotulo}: ${t(era) || "—"} → ${t(valor) || "—"}`);
  }

  const porId = new Map(antes.itens.filter((i) => i.id).map((i) => [i.id!, i]));
  const mantidos = new Set<string>();
  for (const d of depois.itens) {
    const a = d.id ? porId.get(d.id) : undefined;
    if (!a) { m.push(`Item adicionado: ${d.descricao} (${num(d.quantidade)} ${d.unidade})`); continue; }
    mantidos.add(a.id!);
    if (t(a.descricao) !== t(d.descricao) || (a.produtoId ?? null) !== (d.produtoId ?? null)) m.push(`Item alterado: ${a.descricao} → ${d.descricao}`);
    if (a.quantidade !== d.quantidade || t(a.unidade) !== t(d.unidade)) m.push(`Quantidade de ${d.descricao}: ${num(a.quantidade)} ${a.unidade} → ${num(d.quantidade)} ${d.unidade}`);
  }
  for (const a of antes.itens) if (a.id && !mantidos.has(a.id)) m.push(`Item removido: ${a.descricao}`);
  return m;
}

// ───────────────────────── Última compra (dica do valor estimado) ─────────────────────────

/** `doCadastro`: o produto nunca comprado, com o custo informado no cadastro dele */
export interface UltimaCompra { valorUnitario: number; fornecedor: string | null; data: string | Date | null; doCadastro?: boolean }

/** "Última compra: R$ 18,45 — Frigelar — 15/10/2026" */
export function textoUltimaCompra(u: UltimaCompra, fmt: { moeda: (n: number) => string; data: (d: string | Date) => string }): string {
  if (u.doCadastro) return `Custo informado no cadastro: ${fmt.moeda(u.valorUnitario)}`;
  return ["Última compra: " + fmt.moeda(u.valorUnitario), u.fornecedor, u.data && fmt.data(u.data)].filter(Boolean).join(" — ");
}

/** Valor sugerido para o estimado: o da última compra arredondado a centavos, "18,45" (vazio sem histórico) */
export const valorSugerido = (u: UltimaCompra | null | undefined): string =>
  u && Number.isFinite(u.valorUnitario) && u.valorUnitario > 0 ? (Math.round(u.valorUnitario * 100) / 100).toFixed(2).replace(".", ",") : "";

// ───────────────────────── Números dos campos do pedido ─────────────────────────
// Um jeito só de escrever e de ler quantidade e valor no editor (auditoria 05/12, E2): a sugestão de compra
// entrava como "1.500" (milhar) e o salvar lia 1,5.

/** Número para o campo: sem separador de milhar, vírgula decimal, até 3 casas. 1500 → "1500"; 2.5 → "2,5" */
export const numeroParaCampo = (n: number): string => String(Math.round(n * 1000) / 1000).replace(".", ",");

/**
 * Campo digitado → número, no jeito brasileiro: "1.500" e "1.500,25" (milhar com ponto), "2,5" e "2.5". Vazio ou
 * inválido = null (quem salva recusa com mensagem, em vez de gravar NaN).
 */
export function lerNumeroCampo(v: string): number | null {
  return numeroDigitado(v);
}

// ───────────────────────── Envio ao fornecedor ─────────────────────────

export type CanalEnvioPedido = "BAIXAR" | "EMAIL" | "WHATSAPP";

export const ROTULO_EVENTO_PEDIDO: Record<string, string> = {
  CRIADO: "Pedido criado",
  EDITADO: "Pedido editado",
  BAIXADO: "PDF baixado",
  ENVIADO_EMAIL: "Enviado ao fornecedor por e-mail",
  ENVIADO_WHATSAPP: "Enviado ao fornecedor por WhatsApp",
  STATUS: "Situação alterada",
  CANCELADO: "Pedido cancelado",
  REABERTO: "Pedido reaberto",
  NF_VINCULADA: "NF vinculada",
  NF_DESVINCULADA: "NF desvinculada",
  CONCLUIDO_SEM_NF: "Concluído sem NF",
  // Frente F, item 3: cotação e pedido recorrente
  COTACAO_PEDIDA: "Cotação pedida",
  COTACAO_RESPONDIDA: "Cotação respondida",
  COTACAO_ATUALIZADA: "Cotação atualizada",
  COTACAO_ESCOLHIDA: "Cotação escolhida",
  COTACAO_DESCARTADA: "Cotação descartada",
  RECEBIDO_SEM_NF: "Recebido sem NF",
  DEVOLVIDO_FORNECEDOR: "Devolvido ao fornecedor",
  RECEBIMENTO_DESFEITO: "Recebimento desfeito",
};

// ───────────────────────── Concluir sem NF (decisão D20) ─────────────────────────
// Auditoria 05/12, E15: a compra de balcão (ou a NF que nunca chega) fecha com "Concluir sem NF". O motivo é
// obrigatório e vai para o histórico com quem concluiu. Quem pode: o mesmo de editar/cancelar o pedido.

export const MOTIVO_SEM_NF_MIN = 5;
export const MOTIVO_SEM_NF_MAX = 500;
export const MSG_MOTIVO_SEM_NF = `Diga o motivo de concluir sem NF (de ${MOTIVO_SEM_NF_MIN} a ${MOTIVO_SEM_NF_MAX} caracteres).`;
export const motivoSemNfValido = (s: string | null | undefined): boolean => {
  const t = (s ?? "").trim();
  return t.length >= MOTIVO_SEM_NF_MIN && t.length <= MOTIVO_SEM_NF_MAX;
};

/** Por que o pedido não pode ser concluído sem NF (null = pode): só o pedido em aberto e sem NF vinculada. */
export function impedimentoConcluirSemNf(p: { status: string; temNf: boolean }): string | null {
  if (pedidoEncerrado(p.status)) return `Pedido em "${LABEL_STATUS_PEDIDO[p.status as StatusPedido] ?? p.status}": só o pedido em aberto conclui sem NF.`;
  if (p.temNf) return "Este pedido tem NF vinculada. Ele conclui pela NF.";
  return null;
}

/** CE-03: por que o pedido não reabre (null = pode). O concluído pela NF volta a esperar desvinculando a NF */
export function impedimentoReabrir(p: { status: string; temNf: boolean; recebida?: boolean }): string | null {
  if (!pedidoEncerrado(p.status)) return "O pedido já está em aberto.";
  // Recebida sem NF: reabrir deixaria "em aberto" um pedido que já entrou no estoque e nas contas
  if (p.status !== "CANCELADO" && !p.temNf && p.recebida) return "A compra já entrou no estoque e nas contas. Para corrigir, use Editar ou Devolver.";
  if (p.status !== "CANCELADO" && p.temNf) return "Concluído pela NF. Para reabrir, desvincule a NF.";
  return null;
}
/** A situação do pedido reaberto: a que os fatos dizem (NF já casada, enviado ao fornecedor ou só solicitado) */
export const situacaoAoReabrir = (p: { temNf: boolean; enviado: boolean }) => (p.temNf ? "PARCIAL" : p.enviado ? "COTANDO" : "SOLICITADO") as "PARCIAL" | "COTANDO" | "SOLICITADO";

/** Vincular/desvincular NF ao pedido (confirmar a sugestão, desfazer): Compras › gerenciar */
export const podeVincularNf = (user: Pick<UsuarioPedido, "role" | "permissoes">) =>
  pode(user.permissoes as Permissoes, "compras", "gerenciar", user.role);

/** Mensagem do WhatsApp para o fornecedor (com o link do PC) */
export function mensagemFornecedor(p: { numero: string; empresa: string; contato?: string | null; prazo?: string | null; link: string; /** Pedido já combinado: sem pedir preço */ combinado?: boolean }): string {
  if (p.combinado) return `${saudacao(p.contato)}\n\nSegue o pedido de compra Nº ${p.numero} de ${p.empresa}${p.prazo ? ` (entrega até ${p.prazo})` : ""}:\n${p.link}`;
  return `${saudacao(p.contato)}\n\nSegue o pedido de compra Nº ${p.numero} de ${p.empresa} para cotação${p.prazo ? ` (necessário até ${p.prazo})` : ""}:\n${p.link}\n\nInforme o preço, a validade e o prazo de entrega de cada item.`;
}

// ───────────────────────── O pedido na tela (JSON da API e props da página) ─────────────────────────

export interface ItemPedidoTela {
  id: string; produtoId: string | null; produtoNome: string | null; descricao: string;
  quantidade: number; unidade: string; valorEstimado: number | null; valorReal: number | null;
  /** já recebido pelas NFs vinculadas e pelos recebimentos sem NF, menos o devolvido (unidade do produto) */
  recebido: number;
  /** O preço pago por unidade no que já chegou (NFs e recebimentos sem NF); nada recebido, null */
  valorPago?: number | null;
  /** O preço da compra: o do recebimento sem NF ou, antes dele, o estimado (a tela da compra) */
  valorCompra?: number | null;
  /** Comprado em outra unidade (1 rolo = 15 m): como foi comprado. Os outros campos ficam na unidade do produto */
  medida?: MedidaCompra | null;
}
/** Nova compra: o que a tela da compra pergunta além do pedido (lib/compras/movimento.ts) */
export interface CompraDoPedidoTela {
  tipoCompra: TipoCompra; movimento: MovimentoTela;
  dataCompra: string | null; codigoReferencia: string | null;
  categoria: { id: string; nome: string } | null; centroCusto: { id: string; nome: string } | null; conta: { id: string; nome: string } | null;
  formaPagamento: string | null; custos: CustosCompra; parcelas: ParcelaPlano[]; gerarFinanceiro: boolean;
  totalItens: number; total: number;
  /** O total da compra na lista e no detalhe: o que chegou pelo preço pago, mais o que falta pelo combinado */
  resumo?: { totalItens: number; custos: CustosCompra; daNota: number; total: number };
  /** Os custos combinados que nenhum recebimento levou, e as parcelas do que ainda não chegou */
  faltaCustos?: CustosCompra; previstas?: ParcelaPlano[];
  /** O pedido recorrente que gerou esta compra ou que nasceu dela */
  recorrencia: { id: string; nome: string } | null;
  /** Recebida sem NF de uma vez só: quando chegou ("AAAA-MM-DD" e "HH:MM") */
  recebidaEm: { data: string; hora: string } | null;
  /** O tipo de movimento não troca mais (null = troca a qualquer hora): já recebeu mercadoria ou gerou conta a pagar */
  travaMovimento?: string | null;
  /** Nada entrou no estoque nem nas contas, mas a compra não está em aberto: a edição troca só o tipo de movimento */
  soTipo?: boolean;
  /** Editar em tela cheia: em aberto, com nota, recebida sem NF de uma vez só ou só para trocar o tipo; `naoAlterar` diz por que não */
  podeAlterar: boolean; naoAlterar: string | null;
  /** Compra que entrou pela nota: fornecedor, data, itens, valores e pagamento ficam travados na edição; o resto muda */
  pelaNota?: boolean;
  anexos: { id: string; nome: string; tipo: string; tamanho: number; criadoEm: string }[];
}
/** A marca do recebimento desfeito ao alterar a compra: ele sai da lista da tela (o histórico conta o que houve) */
export const RECEBIMENTO_DESFEITO = "Recebimento desfeito ao alterar a compra.";
/** Lacunas de Compras e Estoque: um recebimento sem NF, os itens (com o que dá para devolver) e as parcelas */
export interface RecebimentoDoPedidoTela {
  id: string; criadoEm: string; /** Quando chegou */ data?: string; usuarioNome: string | null; valorProdutos: number; frete: number; seguro: number; impostos: number;
  outrasDespesas: number; desconto: number; valorTotal: number; observacao: string | null;
  itens: { id: string; descricao: string; unidade: string; quantidade: number; devolvido: number; valorUnitario: number; custoUnitario: number }[];
  contas: { id: string; numero: string; valorTotal: number; saldoRestante: number; status: string; dataVencimento: string | null }[];
}
/** Uma NF vinculada ao pedido e o que ela trouxe de cada item */
export interface NotaDoPedidoTela {
  notaId: string; numero: string; emitente: string; dataEmissao: string; automatico: boolean;
  itens: { descricao: string; quantidade: number; unidade: string }[];
  /** Vinculada depois de a compra ser lançada: a nota só documenta, sem estoque nem conta dela */
  soDocumenta?: boolean;
}
export interface EventoPedidoTela { id: string; tipo: string; detalhe: string | null; criadoEm: string; usuarioNome: string | null }
export interface PedidoTela {
  /** Quando o pedido foi gravado pela última vez: a edição volta com ela, e o servidor recusa gravar por cima de outra pessoa */
  versao: string;
  id: string; numero: string; status: StatusPedido; statusEm: string; criadoEm: string;
  /** "AAAA-MM-DD" */
  prazoNecessario: string | null;
  observacao: string | null; motivo: string | null; tokenPublico: string;
  solicitante: { id: string; nome: string };
  comprador: { id: string; nome: string } | null;
  fornecedor: { id: string; nome: string; email: string | null; telefone: string | null; ativo: boolean } | null;
  origem: Origem;
  itens: ItemPedidoTela[];
  eventos: EventoPedidoTela[];
  notas: NotaDoPedidoTela[];
  recebimentos?: RecebimentoDoPedidoTela[];
  compra?: CompraDoPedidoTela;
  /** Compras › gerenciar, com o pedido em aberto e fornecedor: receber sem NF */
  podeReceber?: boolean;
  /** Compras › gerenciar: devolver ao fornecedor o que veio no recebimento sem NF */
  podeDevolver?: boolean;
  /** false = os valores não vieram (`pedidoSemValores`) */
  veValores?: boolean;
  podeEditar: boolean;
  podeEnviar: boolean;
  /** Compras › gerenciar: desfazer o vínculo de uma NF */
  podeDesvincular: boolean;
  /** Compra já lançada sem nota: aceita uma nota do fornecedor, que só documenta */
  podeVincularNaLancada?: boolean;
  /** Decisão D20: quem edita o pedido, com ele em aberto e sem NF vinculada */
  podeConcluirSemNf?: boolean;
  /** CE-03: quem edita, com o pedido encerrado; `naoReabrir` diz por que não */
  podeReabrir?: boolean;
  naoReabrir?: string | null;
  /** Excluir de vez (o servidor confere o uso) */
  podeExcluir?: boolean;
  /** Pedido novo com os itens deste (Compras › Gerenciar) */
  podeDuplicar?: boolean;
}

/** Total estimado (quantidade × valor estimado, em centavos por linha como na lista e no recebimento; itens sem estimativa não contam) */
export const totalEstimadoPedido = (itens: Pick<ItemPedidoTela, "quantidade" | "valorEstimado">[]) =>
  round2(itens.reduce((s, i) => s + totalDaConta(i.quantidade, i.valorEstimado ?? 0), 0));

/** O que falta para enviar ao fornecedor por um canal (null = pode). Baixar não precisa de contato. */
export function faltaParaEnviar(canal: CanalEnvioPedido, fornecedor: PedidoTela["fornecedor"]): string | null {
  if (canal === "BAIXAR") return null;
  if (!fornecedor) return "Escolha o fornecedor do pedido para enviar.";
  if (canal === "EMAIL" && !fornecedor.email?.trim()) return `O fornecedor ${fornecedor.nome} não tem e-mail no cadastro.`;
  if (canal === "WHATSAPP" && !fornecedor.telefone?.trim()) return `O fornecedor ${fornecedor.nome} não tem telefone no cadastro.`;
  return null;
}

export const MSG_PEDIDO_MUDOU = "O pedido foi alterado por outra pessoa enquanto estava aberto. Recarregue para ver a versão atual.";

/**
 * Pedido recebido em partes: o item que a NF já atendeu fica no pedido, com o mesmo produto e unidade e pelo menos a quantidade
 * recebida. Sem isso, o vínculo com a NF sumiria e o pedido voltaria a esperar o que já está no estoque. null = pode.
 */
export function problemaDoRecebido(
  recebidos: { id: string; descricao: string; unidade: string; produtoId: string | null; recebido: number }[],
  itens: { id: string | null; quantidade: number; unidade: string; produtoId?: string | null }[],
): string | null {
  for (const r of recebidos) {
    const n = Math.round(r.recebido * 10_000) / 10_000;
    const i = itens.find((x) => x.id === r.id);
    const qtd = `${n.toLocaleString("pt-BR", { maximumFractionDigits: 4 })} ${r.unidade}`;
    if (!i) return `"${r.descricao}" já tem ${qtd} recebido pela NF e não sai do pedido. Desvincule a NF antes.`;
    if (i.quantidade < n - 0.00005) return `"${r.descricao}" já tem ${qtd} recebido pela NF: a quantidade não fica abaixo disso.`;
    if ((i.produtoId || null) !== r.produtoId || i.unidade !== r.unidade) return `"${r.descricao}" já tem ${qtd} recebido pela NF: o produto e a unidade não mudam.`;
  }
  return null;
}
