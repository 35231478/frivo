/**
 * Os dois painéis (o operacional e o financeiro, 18/12): o que cada número abre e a preferência "Ocultar valores".
 * Puro: serve à página, aos componentes e ao servidor. Cada número CONTA pelo mesmo filtro que o link abre, para o
 * número do painel e as linhas da lista não se separarem.
 */
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { LISTA_PAGAR, LISTA_RECEBER, hrefLista, type ParamsLista } from "@/lib/financeiro/painel-links";
import { hrefRelacaoVendas } from "@/lib/financeiro/vendas-detalhe";
import { urlPendenciaAtividade } from "@/lib/atividades/pendencias";
import { URL_SOLICITACOES } from "@/lib/solicitacoes";

/** As três partes de A receber e de A pagar, como no Conta Azul */
export type ParteFinanceira = "vencidos" | "hoje" | "restante";

/**
 * O filtro de cada parte, o mesmo dos cards da lista:
 *  - Vencidos: o card Vencidos em todo o período;
 *  - Vencem hoje: o card Vencem hoje no mês (o padrão da lista);
 *  - Restante do mês: o card A vencer no mês (de amanhã ao fim do mês).
 */
export const FILTRO_PARTE: Record<ParteFinanceira, ParamsLista> = {
  vencidos: { card: "VENCIDO", periodo: "todos" },
  hoje: { card: "VENCE_HOJE" },
  restante: { card: "A_VENCER" },
};

/**
 * O que vence amanhã ("AAAA-MM-DD"): o mesmo card A vencer, só com o dia de amanhã. No último dia do mês e do ano, o
 * Restante do mês fica em zero e o de amanhã é do mês seguinte: o período é o dia, não o mês.
 */
export const filtroAmanha = (amanha: string): ParamsLista => ({ card: "A_VENCER", de: amanha, ate: amanha });
export const hrefReceberAmanha = (amanha: string) => hrefLista(LISTA_RECEBER, filtroAmanha(amanha));
export const hrefPagarAmanha = (amanha: string) => hrefLista(LISTA_PAGAR, filtroAmanha(amanha));

export const hrefReceber = (parte: ParteFinanceira) => hrefLista(LISTA_RECEBER, FILTRO_PARTE[parte]);
export const hrefPagar = (parte: ParteFinanceira) => hrefLista(LISTA_PAGAR, FILTRO_PARTE[parte]);

/** As receitas ou as despesas da semana no Extrato: o "Total do período" dele é o número do painel */
export const hrefSemana = (tipo: "RECEITA" | "DESPESA") => `/financeiro/extrato?${new URLSearchParams({ periodo: "semana", tipo })}`;

/* ───────── Gráfico de vendas ───────── */

/**
 * O que a barra de um mês ("AAAA-MM") e os totais do Gráfico de vendas abrem: a Relação de vendas do mesmo período, que
 * soma as mesmas contas. Antes a barra abria a Visão de competência, que soma também os juros e as multas recebidos e o
 * saldo renegociado: com doze meses de dados, dezembro dava 1.228.340,48 no gráfico e 1.230.123,48 na lista.
 */
export const hrefFaturamentoMes = (mes: string) => hrefRelacaoVendas({ mes });
export const hrefVendasDoPeriodo = (p: { de: string; ate: string }) => hrefRelacaoVendas({ de: p.de, ate: p.ate });

/**
 * O mês de hoje, até hoje, e o anterior até o mesmo dia ("AAAA-MM-DD"). O mês anterior mais curto vai até o último dia
 * dele (31 de março compara com fevereiro inteiro); em janeiro, o anterior é dezembro do outro ano.
 */
export function mesContraAnterior(hoje: string): { atual: { de: string; ate: string }; anterior: { de: string; ate: string } } {
  const [ano, mes, dia] = hoje.split("-").map(Number);
  const ultimo = new Date(Date.UTC(ano, mes - 1, 0));
  const anterior = ultimo.toISOString().slice(0, 7);
  return {
    atual: { de: `${hoje.slice(0, 7)}-01`, ate: hoje },
    anterior: { de: `${anterior}-01`, ate: `${anterior}-${String(Math.min(dia, ultimo.getUTCDate())).padStart(2, "0")}` },
  };
}

/** "8,3% acima", "8,3% abaixo" ou "Igual"; sem venda no anterior não há porcentagem */
export function textoVariacao(atual: number, anterior: number): string | null {
  if (anterior <= 0) return null;
  const v = Math.round(((atual - anterior) / anterior) * 1000) / 10;
  if (v === 0) return "Igual";
  return `${Math.abs(v).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% ${v > 0 ? "acima" : "abaixo"}`;
}

/* ───────── Precisa da sua atenção (Painel operacional) ───────── */

/**
 * O que cada cartão abre: as atividades atrasadas na lista de Atividades (`atrasadas=1`, a mesma regra que o número
 * conta, lib/atividades/lista › condAtividadeAtrasada), da mais antiga para a mais nova; as solicitações aguardando
 * triagem na lista de OS filtrada (lib/solicitacoes).
 */
export const HREF_ATIVIDADES_ATRASADAS = "/atividades?atrasadas=1&sort=agendamento&dir=asc";
export const HREF_SOLICITACOES = URL_SOLICITACOES;
/** O que precisa de ação ainda hoje: cada endereço é o da lista que conta pela mesma regra */
export const HREF_NAO_INICIADAS = "/atividades?passouHorario=1&sort=agendamento&dir=asc";
export const HREF_PARADAS = urlPendenciaAtividade("impedimento");
export const HREF_PRAZO_HOJE = "/ordens?prazo=hoje&periodo=todos";

/** Por que pararam: "Falta de peça/material", ou "Falta de peça/material: 2 · Sem acesso: 1" (o mais comum primeiro) */
export function textoMotivos(motivos: readonly { motivo: string; quantidade: number }[]): string {
  if (motivos.length === 1) return motivos[0].motivo;
  const [a, b, ...resto] = [...motivos].sort((x, y) => y.quantidade - x.quantidade).map((m) => `${m.motivo}: ${m.quantidade}`);
  return [a, b, ...(resto.length ? [`mais ${resto.length}`] : [])].filter(Boolean).join(" · ");
}

/** "Maior atraso: 12 dias" (o dia de referência mais antigo entre as atrasadas) */
export const textoMaiorAtraso = (dias: number) => `Maior atraso: ${dias} ${dias === 1 ? "dia" : "dias"}`;

/** De onde vêm as solicitações: "2 do portal ou QR Code · 1 do WhatsApp" (só os canais com alguma) */
export function textoOrigens(o: { portal: number; whatsapp: number }): string {
  return [o.portal ? `${o.portal} do portal ou QR Code` : null, o.whatsapp ? `${o.whatsapp} do WhatsApp` : null].filter(Boolean).join(" · ");
}

/** O que o "Novo" de cada painel cria (o perfil vê só o que pode criar) e as telas de cadastro */
export type ItemNovo = "os" | "orcamento" | "venda" | "cliente" | "equipamento" | "contrato" | "colaborador" | "fornecedor" | "produto" | "servico" | "compra" | "receber" | "pagar";
export const HREF_NOVO: Record<ItemNovo, string> = {
  os: "/ordens/nova",
  orcamento: "/orcamentos/novo",
  venda: "/orcamentos/novo?venda=avulsa",
  cliente: "/clientes/novo",
  equipamento: "/equipamentos/novo",
  contrato: "/contratos/novo",
  colaborador: "/colaboradores/novo",
  fornecedor: "/clientes/novo?perfil=fornecedor",
  produto: `${hrefSecaoConfig("produtos")}&novo=1`,
  servico: `${hrefSecaoConfig("servicos")}&novo=1`,
  compra: "/compras/pedidos/novo?movimento=COMPRA",
  receber: "/financeiro/contas-receber/nova",
  pagar: "/financeiro/contas-pagar/nova",
};
/** A transferência entre contas abre a gaveta ali mesmo (como no "Novo registro" do Conta Azul): não tem tela própria. O Alt+T é do botão Novo */
export type ItemDoPainel = ItemNovo | "transferencia";

/**
 * O extrato só dos lançamentos sem conta financeira (o "(Em branco)" do extrato, `contas=branco`, CONTA_EM_BRANCO de
 * lib/financeiro/extrato), de sempre até hoje: a mesma soma do "Sem conta definida" do Saldo em contas, para a pessoa
 * abrir e definir a conta de cada um
 */
export const hrefLancamentosSemConta = (hoje: string) => `/financeiro/extrato?contas=branco&ate=${hoje}`;

/* ───────── Vence nos próximos dias ───────── */

/** "Ver todos" de Vence nos próximos dias: as Pendências juntam os mesmos avisos (PMOC, documentos, frota, contratos) */
export const HREF_VER_VENCIMENTOS = "/pendencias";

/**
 * A data de um vencimento ("AAAA-MM-DD", sem passar por fuso): "dd/mm" no mês corrente e "dd/mm/aa" quando cai em
 * outro mês, para 14/02 de outro ano não parecer o mês que vem.
 */
export function dataVencimento(data: string, hoje: string): string {
  const dm = `${data.slice(8, 10)}/${data.slice(5, 7)}`;
  return data.slice(0, 7) === hoje.slice(0, 7) ? dm : `${dm}/${data.slice(2, 4)}`;
}

/* ───────── Ocultar valores ───────── */

/**
 * "Ocultar valores" (o olho do Conta Azul): esconde todo R$ da página. A escolha fica na conta da pessoa
 * (lib/dashboard/preferencia-painel); este cookie é a reserva de quem escolheu antes: a lista dos usuários que
 * esconderam neste navegador.
 */
export const COOKIE_OCULTAR_VALORES = "frivo_ocultar_valores";
export const VALOR_OCULTO = "R$ •••••";

const idsDoCookie = (valor: string | undefined | null) => (valor ? decodeURIComponent(valor).split(".").filter(Boolean) : []);

export const valoresOcultos = (valor: string | undefined | null, usuarioId: string) => idsDoCookie(valor).includes(usuarioId);

/** O novo valor do cookie depois de o usuário ligar ou desligar (os outros usuários do navegador ficam como estão) */
export function alternarOcultos(valor: string | undefined | null, usuarioId: string, ocultar: boolean): string {
  const ids = idsDoCookie(valor).filter((id) => id !== usuarioId && /^[\w-]+$/.test(id));
  return encodeURIComponent((ocultar ? [...ids, usuarioId] : ids).slice(-20).join("."));
}
