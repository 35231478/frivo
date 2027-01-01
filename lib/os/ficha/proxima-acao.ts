/**
 * FICHA DA OS (redesenho, parte 1) — A PRÓXIMA AÇÃO: regra pura (tela e testes).
 *
 * Um botão só em destaque no topo da OS. Ele sai da mesma lista do "O que falta" (lib/os/central.ts), na ordem
 * abaixo, e depende de DUAS coisas: o momento da OS e o que quem olha pode fazer (docs/os-redesenho/proposta.md,
 * seções 3.2 e 3.9). Quem opera (agenda, acompanha) vê "Agendar visita", "Acompanhar"; quem fatura vê "Faturar".
 * A pendência que a pessoa não pode resolver não vira botão: fica em "Também falta". O resto das pendências também.
 *
 * A tela só leva ao lugar certo (o painel, a aba, o bloco); quem decide se pode é o servidor de cada ação, como hoje.
 *
 * Ordem:
 *   Cancelada            → Reabrir (ordens.editar)
 *   Sem visita / sem data → Agendar visita (ordens.editar)
 *   Visita sem quem execute → Definir quem executa (ordens.editar)
 *   Adicional a decidir   → Decidir n adicionais (ordens.editar)
 *   Consumo que trava a conclusão → Informar o consumo (ordens.editar ou ordens.concluir)
 *   Concluída a conferir (parte 5a) → Conferir materiais (ordens.conferirMateriais); quem não confere não ganha botão:
 *     o topo mostra com quem a OS está ("Com Ana para conferir"), e Faturar só vem depois, se a empresa faz esperar.
 *     Parte 5c: o botão abre o painel Conferir no alto do atendimento; quem confere, fatura e opera (a empresa pequena)
 *     vê "Conferir e faturar" (lib/os/painel-conferir › conferirEFaturar)
 *   Concluída: Faturar / Gerar medição / Marcar os itens executados (financeiro.medicoes, módulo Financeiro);
 *     dá para faturar sem a confirmação do cliente (padrão): quem fatura vê Faturar; quem só opera vê
 *     "Pedir a confirmação do cliente" enquanto ela não vem
 *   Sobra que trava o faturamento → Devolver a sobra (ordens.editar ou ordens.concluir)
 *   Faturada, cobrança vencida → Cobrar o cliente (financeiro.contasReceber)
 *   Em execução, nada a decidir → Acompanhar (quem opera)
 */
import type { Pendencia } from "@/lib/os/central";
import type { EstagioOs } from "@/lib/os/status";
import { conferirEFaturar, ROTULO_CONFERIR, ROTULO_CONFERIR_E_FATURAR } from "@/lib/os/painel-conferir";

export type TipoAcao =
  | "reabrir" | "agendar" | "definir-executor" | "decidir-adicionais" | "informar-consumo" | "devolver-sobra"
  | "conferir" | "faturar" | "gerar-medicao" | "marcar-executados" | "pedir-aceite" | "cobrar" | "acompanhar";

/** Para onde a ação leva: o painel de Atividades, uma aba, um bloco da tela, o painel Conferir (parte 5c) ou um botão próprio */
export type DestinoAcao =
  | { tipo: "painel"; /** Falta a data da atividade que já existe */ agendar?: true; /** A visita sem responsável: abre a edição dela na equipe */ executor?: true; /** Falta a primeira atividade: abre o formulário da nova */ nova?: true } | { tipo: "aba"; aba: string } | { tipo: "bloco"; bloco: "adicionais" | "aceite" } | { tipo: "conferir" } | { tipo: "botao" };

export interface ProximaAcao {
  tipo: TipoAcao;
  rotulo: string;
  destino: DestinoAcao;
  /** A pendência do "O que falta" que esta ação resolve (sai do "Também falta") */
  pendencia: string | null;
}

/** O que quem olha pode fazer (permissões e módulos) */
export interface Capacidades {
  /** ordens.editar */
  editar: boolean;
  /** ordens.concluir */
  concluir: boolean;
  /** financeiro.medicoes com o módulo Financeiro ligado */
  faturar: boolean;
  /** financeiro.contasReceber com o módulo Financeiro ligado */
  cobrar: boolean;
  /** ordens.conferirMateriais (parte 5a); ausente = não confere */
  conferir?: boolean;
}

export interface EntradaProximaAcao {
  estagio: EstagioOs;
  falta: Pendencia[];
  /** Quantos adicionais esperam a decisão de cobrança */
  adicionaisAAvaliar: number;
  /** OS de contrato: fatura pela medição */
  contrato: boolean;
  /** Concluída sem nada a cobrar (QA-04): não oferece faturar */
  nadaACobrar: boolean;
  /** O valor inteiro já está em fatura (lib/faturamento/fatura › tudoFaturado): conferir não oferece faturar */
  jaFaturada?: boolean;
}

/** Pendências que a frase da situação já diz (não repetem em "Também falta") */
const DITAS_NA_FRASE = new Set(["os-atrasada"]);

function acaoDaPendencia(p: Pendencia, e: EntradaProximaAcao, c: Capacidades): ProximaAcao | null {
  const operar = c.editar;
  const consumir = c.editar || c.concluir;
  switch (p.chave) {
    case "sem-atividade": case "sem-data":
      return operar ? { tipo: "agendar", rotulo: "Agendar visita", destino: { tipo: "painel", ...(p.chave === "sem-data" ? { agendar: true as const } : { nova: true as const }) }, pendencia: p.chave } : null;
    case "sem-executor":
      return operar ? { tipo: "definir-executor", rotulo: "Definir quem executa", destino: { tipo: "painel", executor: true }, pendencia: p.chave } : null;
    case "adicional": {
      if (!operar) return null;
      const n = Math.max(1, e.adicionaisAAvaliar);
      return { tipo: "decidir-adicionais", rotulo: `Decidir ${n} adiciona${n > 1 ? "is" : "l"}`, destino: { tipo: "bloco", bloco: "adicionais" }, pendencia: p.chave };
    }
    case "consumo-material":
      return consumir && p.nivel === "alerta" ? { tipo: "informar-consumo", rotulo: "Informar o consumo", destino: { tipo: "aba", aba: "materiais" }, pendencia: p.chave } : null;
    case "devolucao-material":
      return consumir && p.nivel === "alerta" ? { tipo: "devolver-sobra", rotulo: "Devolver a sobra", destino: { tipo: "aba", aba: "materiais" }, pendencia: p.chave } : null;
    case "conferir":
      if (!c.conferir) return null;
      return { tipo: "conferir", rotulo: conferirEFaturar(c, e) ? ROTULO_CONFERIR_E_FATURAR : ROTULO_CONFERIR, destino: { tipo: "conferir" }, pendencia: p.chave };
    case "faturar": {
      if (e.nadaACobrar) return null;
      if (p.aba === "comercial") return operar ? { tipo: "marcar-executados", rotulo: "Marcar os itens executados", destino: { tipo: "aba", aba: "comercial" }, pendencia: p.chave } : null;
      if (!c.faturar) return null;
      return e.contrato
        ? { tipo: "gerar-medicao", rotulo: "Faturar", destino: { tipo: "botao" }, pendencia: p.chave }
        : { tipo: "faturar", rotulo: "Faturar", destino: { tipo: "botao" }, pendencia: p.chave };
    }
    case "aceite":
      return operar ? { tipo: "pedir-aceite", rotulo: "Pedir a confirmação do cliente", destino: { tipo: "bloco", bloco: "aceite" }, pendencia: p.chave } : null;
    case "cobranca-vencida":
      return c.cobrar ? { tipo: "cobrar", rotulo: "Cobrar o cliente", destino: { tipo: "aba", aba: "financeiro" }, pendencia: p.chave } : null;
    default:
      return null;
  }
}

/** A ordem de prioridade das pendências que viram botão */
const ORDEM = ["sem-atividade", "sem-data", "sem-executor", "adicional", "consumo-material", "conferir", "faturar", "devolucao-material", "aceite", "cobranca-vencida"];

export interface ResultadoProximaAcao {
  acao: ProximaAcao | null;
  tambem: Pendencia[];
  /**
   * Parte 5a: a OS espera alguém que não é quem olha — hoje só "conferir" (quem não tem Conferir materiais). O topo
   * mostra com quem ela está no lugar do botão; a pendência sai do "Também falta" (o selo já diz)
   */
  aguardando: "conferir" | null;
}

export function proximaAcao(e: EntradaProximaAcao, c: Capacidades): ResultadoProximaAcao {
  if (e.estagio === "CANCELADA") {
    return { acao: c.editar ? { tipo: "reabrir", rotulo: "Reabrir", destino: { tipo: "botao" }, pendencia: null } : null, tambem: [], aguardando: null };
  }
  let acao: ProximaAcao | null = null;
  for (const chave of ORDEM) {
    const p = e.falta.find((x) => x.chave === chave);
    if (!p) continue;
    acao = acaoDaPendencia(p, e, c);
    if (acao) break;
  }
  if (!acao && e.estagio === "EM_ANDAMENTO" && c.editar) {
    acao = { tipo: "acompanhar", rotulo: "Acompanhar", destino: { tipo: "painel" }, pendencia: null };
  }
  // A conferência que não é com quem olha: o selo "Com … para conferir", só quando nada antes dela virou botão
  const aguardando = !acao && !c.conferir && e.falta.some((p) => p.chave === "conferir") ? "conferir" as const : null;
  const tambem = e.falta.filter((p) => p.chave !== acao?.pendencia && !DITAS_NA_FRASE.has(p.chave) && !(aguardando && p.chave === "conferir"));
  return { acao, tambem, aguardando };
}
