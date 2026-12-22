/**
 * COM-2B — a comissão do técnico NO APP, ao vivo e sem sinal (regra pura, roda no aparelho).
 *
 * O servidor manda no retrato da atividade, para o técnico logado, quanto ELE ganha por equipamento quando o
 * equipamento estiver feito e completo (a conta é do servidor: nenhuma regra, base, custo ou valor de colega vem
 * para o aparelho) e o que já nasceu lá. O app junta isso com o estado local (a fila):
 *  - equipamento feito e completo, já confirmado pelo servidor → "Prevista";
 *  - feito e completo só no aparelho (o servidor ainda não confirmou) → "Prevista (aguardando envio)";
 *  - incompleto → nada (a trava de qualidade é a mesma do servidor: lib/execucao/pendencias).
 * O servidor confirma no sync (a comissão nasce lá, pela mesma conta).
 */

/** O que vem no retrato da atividade (ausente/null = a empresa não paga técnico, ou não se aplica a quem está logado) */
export interface ComissaoRetrato {
  /** equipamentoId → quanto este técnico ganha com o equipamento feito e completo */
  porEquipamento: Record<string, number>;
  /** equipamentoId → o que o servidor já confirmou (a comissão nasceu) */
  confirmadas: Record<string, number>;
}

export type SituacaoNoApp = "PREVISTA" | "AGUARDANDO_ENVIO";
export interface ComissaoNoApp { valor: number; situacao: SituacaoNoApp }

export const ROTULO_SITUACAO_APP: Record<SituacaoNoApp, string> = { PREVISTA: "Prevista", AGUARDANDO_ENVIO: "Prevista (aguardando envio)" };

// O mesmo arredondamento do servidor (lib/comissoes/regras › round2)
const r2 = (v: number) => Math.round(v * 100 + (v >= 0 ? 1e-7 : -1e-7)) / 100;

/** O equipamento como o app o vê agora (estado local: retrato + fila) */
export interface EquipamentoNoApp { equipamento: { id: string }; feito: boolean; completo: boolean }

/** A comissão de cada equipamento na tela: só o feito E completo; confirmada pelo servidor = Prevista, senão aguardando envio */
export function comissoesDaTela(equipamentos: readonly EquipamentoNoApp[], c: ComissaoRetrato | null | undefined): Map<string, ComissaoNoApp> {
  const r = new Map<string, ComissaoNoApp>();
  if (!c) return r;
  for (const e of equipamentos) {
    if (!e.feito || !e.completo) continue;
    const id = e.equipamento.id;
    const confirmada = c.confirmadas[id];
    if (confirmada && confirmada > 0) { r.set(id, { valor: r2(confirmada), situacao: "PREVISTA" }); continue; }
    const valor = c.porEquipamento[id];
    if (valor && valor > 0) r.set(id, { valor: r2(valor), situacao: "AGUARDANDO_ENVIO" });
  }
  return r;
}

/** O total "aguardando envio" de várias atividades (o card do Meu dia, também sem sinal) */
export function totalAguardandoEnvio(atividades: readonly { equipamentos: readonly EquipamentoNoApp[]; comissao?: ComissaoRetrato | null }[]): number {
  let t = 0;
  for (const a of atividades) for (const v of comissoesDaTela(a.equipamentos, a.comissao).values()) if (v.situacao === "AGUARDANDO_ENVIO") t += v.valor;
  return r2(t);
}

/** O extrato guardado no aparelho (para o card abrir sem sinal com o último valor conhecido) */
export interface TotaisGuardados { prevista: number; liberada: number; paga: number; em: string }

/**
 * O que a pessoa tem A RECEBER: a prevista e a liberada ainda não paga. É o número do card do Meu dia — com o gatilho
 * padrão (conclusão da OS) a prevista vira liberada, e mostrar só a prevista fazia o card voltar a R$ 0,00 como se
 * ela tivesse perdido a comissão. A paga fica só no extrato do Perfil.
 */
export const aReceber = (t: { prevista: number; liberada: number }): number => Math.round((t.prevista + t.liberada) * 100) / 100;
export const CHAVE_TOTAIS = "frivo:comissoes-totais";
/**
 * A11 (auditoria 05/12): a cópia guardada no aparelho é DE CADA PESSOA. Com a chave fixa, outro técnico que entrava
 * no mesmo celular via o "R$ … a receber" do anterior (5 min com sinal; sem sinal, sem prazo). A chave fixa antiga
 * (`CHAVE_TOTAIS`, sem dono) é apagada ao ler.
 */
export const chaveTotais = (usuarioId: string) => `${CHAVE_TOTAIS}:${usuarioId}`;

/**
 * N1 (decisão do Edione): o extrato de comissões pedido pelo APP do técnico vai com este cabeçalho (a URL fica a mesma,
 * como o `x-frivo-antes` do Meu dia). Com "Exibir dados do cliente" desligado, o servidor tira o nome do cliente antes
 * de responder: o nome nem chega ao aparelho. O Perfil web pede sem ele e continua igual.
 */
export const CABECALHO_APP = "x-frivo-app";
export const PEDIDO_DO_APP: RequestInit = { cache: "no-store", headers: { [CABECALHO_APP]: "1" } };

/** N1: o extrato sem o cliente de cada linha (o resto — código, OS, valores — fica) */
export function extratoSemCliente<T extends { vendas: readonly { cliente: string }[] }>(e: T): T {
  return { ...e, vendas: e.vendas.map((v) => ({ ...v, cliente: "" })) };
}
