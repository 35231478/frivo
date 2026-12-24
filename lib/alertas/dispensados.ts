/**
 * Alertas DISPENSADOS: a pessoa diz que um alerta não interessa e ele some de Pendências e do sino, em qualquer
 * aparelho, até ela pedir para mostrar de novo. É diferente do lido (lib/alertas/lidos), que vale só no dia.
 *
 * Regra pura (servidor, tela e testes). O alerta é o tipo ("NFS-e emitidas"), não o registro: a nota nova não o traz de
 * volta. Guardado por usuário em preferencias_usuario (chave `sino:dispensados`): uma lista de ids.
 */
import { PENDENCIAS, type AreaComPendencias, type IdPendencia } from "@/lib/alertas/pendencias";
import type { AvisoDoNumero } from "@/lib/alertas/lidos";
import { hrefChecklistsComAlertas, hrefLeadsSite, umOuLista } from "@/lib/alertas/destinos-sino";
import { hrefBoletosPagosHoje } from "@/lib/financeiro/boleto-problema";
import { AVISO_PEDIDO_PARADO, urlDoAvisoOs, type AvisoDaLista } from "@/lib/listas/avisos-os";

export const CHAVE_DISPENSADOS = "sino:dispensados";

type Contagem = Partial<Record<string, unknown>>;
interface DefSoNoSino { rotulo: string; href: string | ((d: Contagem) => string) }
/** Como no sino: uma OS só abre ela; mais de uma, a lista com as mesmas OS do número (lib/listas/avisos-os) */
const hrefOs = (campo: string, idDaOs: string, aviso: AvisoDaLista, ordem = "") => (d: Contagem) =>
  umOuLista(Number(d[campo]) || 0, d[idDaOs] as string | null | undefined, (id) => `/ordens/${id}`, urlDoAvisoOs(aviso) + ordem);

/**
 * Os alertas que só o sino mostra (os outros estão no catálogo de Pendências): o rótulo é o do sino
 * (components/layout/header.tsx) e o destino, a lista. Pendências os traz em "Outros alertas", para dispensar.
 * O tipo cobra os que faltarem: aviso novo no número, fora do catálogo, tem de entrar aqui.
 */
export const SO_NO_SINO: Record<Exclude<AvisoDoNumero, IdPendencia | "atendimentosAtraso">, DefSoNoSino> = {
  leadsSite: { rotulo: "Novos leads do site", href: hrefLeadsSite(undefined, null) },
  orcamentosRespondidos: { rotulo: "Respostas de orçamentos", href: "/orcamentos?resposta=nova&periodo=todos" },
  avaliacoesBaixas: { rotulo: "Avaliações baixas do cliente", href: hrefOs("avaliacoesBaixas", "avaliacaoBaixaOsId", "nota-baixa") },
  aceitesRessalva: { rotulo: "Ressalvas de clientes", href: hrefOs("aceitesRessalva", "aceiteRessalvaOsId", "ressalva") },
  aceitesConfirmados: { rotulo: "Serviços confirmados pelo cliente", href: hrefOs("aceitesConfirmados", "aceiteConfirmadoOsId", "confirmado") },
  admissoesAssinadas: { rotulo: "Admissões assinadas", href: "/admissoes?situacao=ASSINADO" },
  nfseRejeitadas: { rotulo: "NFS-e com falha", href: "/financeiro/notas-fiscais?situacao=falha&periodo=todos" },
  nfseAguardando: { rotulo: "NFS-e em transmissão", href: "/financeiro/notas-fiscais?situacao=transmissao&periodo=todos" },
  nfseAutorizadas: { rotulo: "NFS-e emitidas", href: "/financeiro/notas-fiscais?situacao=emitidas&periodo=todos" },
  faturasAprovadas: { rotulo: "Faturas aprovadas pelo cliente", href: "/financeiro/contas-receber?fatura=1" },
  faturamentoContratos: { rotulo: "Faturamento de contrato parado", href: "/financeiro/faturamento-contratos?atencao=1" },
  reajustesContrato: { rotulo: "Reajustes a aplicar", href: "/contratos/reajustes" },
  pmocsExpirados: { rotulo: "PMOC expirados", href: "/pmoc?status=EXPIRADO" },
  separacoesPendentes: { rotulo: "OS com material a separar", href: "/estoque/separacao" },
  devolucoesPendentes: { rotulo: "OS com material a devolver", href: "/estoque/devolucao" },
  pedidosAtrasados: { rotulo: "Pedido do cliente atrasado", href: hrefOs("pedidosAtrasados", "pedidoAtrasadoOsId", AVISO_PEDIDO_PARADO, "&sort=criadoEm&dir=asc") },
  nfPedidos: { rotulo: "NF chegou nos seus pedidos", href: "/compras/pedidos?periodo=todos" },
  prazosVencidos: { rotulo: "Etapas com prazo vencidas", href: "/ordens/etapas?status=ATRASADO" },
  etapasVencendoHoje: { rotulo: "Etapas vencendo hoje", href: "/ordens/etapas?status=VENCE_HOJE" },
  pedidosPendentes: { rotulo: "Compras pendentes", href: "/compras/pedidos?abertos=1" },
  atendimentoEstourado: { rotulo: "Prazo de atendimento estourado", href: "/ordens?atendimento=estourado&periodo=todos" },
  atendimentoVencendo: { rotulo: "Prazo de atendimento vencendo", href: "/ordens?atendimento=vencendo&periodo=todos" },
  checklistPendente: { rotulo: "Checklists pendentes", href: "/veiculos?aviso=sem_checklist" },
  checklistsComAlertas: { rotulo: "Checklists com alertas", href: hrefChecklistsComAlertas(undefined, null) },
  checklistNaoVaiUsar: { rotulo: "Não vão usar o veículo hoje", href: "/veiculos/checklist?aba=diario" },
  veiculosManutencao: { rotulo: "Veículos em manutenção", href: "/veiculos?status=manutencao" },
  boletosPagos: { rotulo: "Boletos pagos hoje", href: () => hrefBoletosPagosHoje() },
  boletosAConferir: { rotulo: "Boletos a conferir no banco", href: "/financeiro/contas-receber?boleto=problema&periodo=todos" },
};

export type IdSoNoSino = keyof typeof SO_NO_SINO;
export type IdDispensavel = IdPendencia | IdSoNoSino;

const tem = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
export const ehDispensavel = (id: string): id is IdDispensavel => tem(PENDENCIAS, id) || tem(SO_NO_SINO, id);

/** Lê o guardado: só ids conhecidos, sem repetir (alerta que deixou de existir é descartado) */
export function lerDispensados(guardado: unknown): IdDispensavel[] {
  if (!Array.isArray(guardado)) return [];
  return [...new Set(guardado.filter((id): id is IdDispensavel => typeof id === "string" && ehDispensavel(id)))];
}

/** Dispensa ou volta a mostrar um alerta (devolve a lista nova) */
export const mudarDispensado = (atual: readonly IdDispensavel[], id: IdDispensavel, dispensar: boolean): IdDispensavel[] =>
  dispensar ? [...atual.filter((x) => x !== id), id] : atual.filter((x) => x !== id);

/** O campo da contagem, quando não tem o nome do item */
const CAMPO: Partial<Record<IdDispensavel, string>> = { osAtrasadas: "atendimentosAtraso", conferenciaMateriais: "materiaisAConferir" };

/**
 * A contagem que o sino recebe, sem os dispensados: o número deles vai a zero, e a lista do sino não desenha zero.
 * Procura o campo na contagem e, se não estiver lá, em `foraDoNumero` (as contas vencidas).
 */
export function semDispensados<T extends object, F extends object>(d: T, foraDoNumero: F, dispensados: readonly IdDispensavel[]): { sino: T; foraDoNumero: F } {
  const sino = { ...d } as Record<string, unknown>, fora = { ...foraDoNumero } as Record<string, unknown>;
  for (const id of dispensados) {
    const campo = CAMPO[id] ?? id;
    const alvo = campo in sino ? sino : campo in fora ? fora : null;
    if (alvo) alvo[campo] = typeof alvo[campo] === "number" ? 0 : null;
  }
  return { sino: sino as T, foraDoNumero: fora as F };
}

export interface OutroAlerta { id: IdSoNoSino; rotulo: string; valor: number; href: string }

/** Os alertas que só o sino mostra e estão de pé agora, menos os dispensados */
export const outrosAlertas = (contagem: object, dispensados: readonly IdDispensavel[]): OutroAlerta[] => {
  const d = contagem as Contagem;
  return (Object.keys(SO_NO_SINO) as IdSoNoSino[])
    .filter((id) => (Number(d[id]) || 0) > 0 && !dispensados.includes(id))
    .map((id) => { const { rotulo, href } = SO_NO_SINO[id]; return { id, rotulo, valor: Number(d[id]), href: typeof href === "string" ? href : href(d) }; });
};

/** O painel sem os itens dispensados (a área que fica vazia sai) */
export const areasSemDispensados = (areas: AreaComPendencias[], dispensados: readonly IdDispensavel[]): AreaComPendencias[] =>
  areas.map((a) => ({ ...a, itens: a.itens.filter((i) => !dispensados.includes(i.id)) })).filter((a) => a.itens.length > 0);

export const rotuloDoAlerta = (id: IdDispensavel): string => (tem(SO_NO_SINO, id) ? SO_NO_SINO[id as IdSoNoSino] : PENDENCIAS[id as IdPendencia]).rotulo;
