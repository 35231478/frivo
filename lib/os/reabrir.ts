/**
 * REABRIR OS (pedido do Edione, 19/12; caso da OS-4479: o técnico concluiu por engano no app com 1 de vários aparelhos
 * feito e não havia como desfazer pelo sistema). Como no Field: na OS concluída e na atividade concluída, "Reabrir" no
 * menu "...", só para quem tem "Ordens de serviço › Reabrir OS" (ordens.reabrir; o Administrador e o Supervisor têm por padrão).
 *
 *  - o motivo é obrigatório e vai para o histórico, com quem reabriu e quando;
 *  - a atividade volta para Em andamento e a OS segue o status automático;
 *  - o que a conclusão gerou e ninguém viu é descartado: o relatório em rascunho e o aceite pendente nunca enviado;
 *  - o que já saiu da empresa ou já entrou no financeiro BLOQUEIA, com a mensagem do que impede e onde resolver:
 *    relatório enviado, aceite colhido (ou pedido já enviado ao cliente), fatura/medição, comissão liberada e NFS-e.
 *
 * Regras puras (tela, rota e testes usam as mesmas). O servidor está em lib/os/reabrir-server.ts.
 */
import { numeroFatura } from "@/lib/faturamento/fatura";
import { pode, type Permissoes } from "@/lib/permissoes";

export const MOTIVO_REABRIR_MIN = 10;
export const MOTIVO_REABRIR_MAX = 500;

export const MSG_MOTIVO_CURTO = `Explique por que a OS está sendo reaberta (mínimo ${MOTIVO_REABRIR_MIN} caracteres).`;
export const MSG_MOTIVO_LONGO = `Motivo com no máximo ${MOTIVO_REABRIR_MAX} caracteres.`;
export const MSG_SEM_PERMISSAO_REABRIR = "Sem permissão para reabrir OS (Ordens de serviço › Reabrir OS). Fale com o administrador.";
export const MSG_NADA_CONCLUIDO = "Não há atividade concluída para reabrir nesta OS.";
export const MSG_ATIVIDADE_NAO_CONCLUIDA = "Só a atividade concluída pode ser reabrida.";
/** A troca de situação pela edição não tira mais a atividade de Concluída: o caminho é o Reabrir (pede o motivo) */
export const MSG_USE_REABRIR = "Para tirar a atividade de Concluída, use “Reabrir” no menu “...” da atividade (pede o motivo).";

/**
 * Decisão de 22/12: mudar a SITUAÇÃO de uma OS concluída (ajustar à mão, cancelar, voltar ao automático, criar atividade
 * que a tira de Concluída) pede "Reabrir OS" em qualquer caminho: tela, lote, app e API. Corrigir os campos (descrição,
 * material, valores) segue com "Editar".
 */
export const MSG_CONCLUIDA_PEDE_REABRIR = "OS concluída: para mudar a situação é preciso a permissão Reabrir OS.";

/** A OS concluída está travada para quem age? (sem as permissões de quem age, a resposta é sim) */
export const concluidaTravada = (statusOs: string, permissoes: Permissoes | null | undefined, role?: string): boolean =>
  statusOs === "CONCLUIDA" && !pode(permissoes, "ordens", "reabrir", role);

/** O motivo digitado, já sem espaços sobrando; ou o erro */
export function lerMotivoReabrir(v: unknown): { ok: true; motivo: string } | { ok: false; erro: string } {
  const motivo = typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
  if (motivo.length < MOTIVO_REABRIR_MIN) return { ok: false, erro: MSG_MOTIVO_CURTO };
  if (motivo.length > MOTIVO_REABRIR_MAX) return { ok: false, erro: MSG_MOTIVO_LONGO };
  return { ok: true, motivo };
}

export type CodigoImpedimento = "RELATORIO_ENVIADO" | "ACEITE_COLHIDO" | "ACEITE_ENVIADO" | "FATURADA" | "COMISSAO" | "NFSE";

/** O que impede a reabertura: o que é, e onde resolver (`onde` vazio = não há como desfazer pelo sistema) */
export interface ImpedimentoReabrir {
  codigo: CodigoImpedimento;
  mensagem: string;
  onde: string;
  /** Link para onde resolver, quando há uma tela para isso */
  href?: string;
}

/** Os fatos que a rota lê do banco; a montagem das mensagens é pura */
export interface FatosReabrir {
  relatorioEnviado?: { numero?: string | null; quando?: string | null; destino?: string | null } | null;
  aceite?: { situacao: string; nome?: string | null; confirmadoEm?: string | null; enviadoEm?: string | null; enviadoCanal?: string | null; envios?: number } | null;
  fatura?: { id: string; numero: string; avulsa: boolean } | null;
  comissaoLiberada?: { valor: number; pessoas: string[] } | null;
  nfse?: { numero?: string | null } | null;
}

const dia = (iso?: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return ` em ${d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`;
};
const CANAL: Record<string, string> = { WHATSAPP: "WhatsApp", EMAIL: "e-mail", WHATSAPP_EMAIL: "WhatsApp e e-mail", LINK: "link" };
const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Os impedimentos, na ordem em que aparecem na tela (vazio = pode reabrir) */
export function impedimentosDaReabertura(f: FatosReabrir): ImpedimentoReabrir[] {
  const r: ImpedimentoReabrir[] = [];
  if (f.relatorioEnviado) {
    const n = f.relatorioEnviado.numero ? ` ${f.relatorioEnviado.numero}` : "";
    const para = f.relatorioEnviado.destino ? ` para ${f.relatorioEnviado.destino}` : "";
    r.push({
      codigo: "RELATORIO_ENVIADO",
      mensagem: `O relatório${n} já foi enviado ao cliente${para}${dia(f.relatorioEnviado.quando)}.`,
      onde: "O envio não se desfaz. Para continuar o serviço, crie uma nova atividade nesta OS.",
    });
  }
  if (f.aceite?.situacao === "CONFIRMADO") {
    const quem = f.aceite.nome ? ` (${f.aceite.nome}${dia(f.aceite.confirmadoEm)})` : dia(f.aceite.confirmadoEm);
    r.push({
      codigo: "ACEITE_COLHIDO",
      mensagem: `O cliente já confirmou o serviço${quem}.`,
      onde: "O aceite não se desfaz. Para continuar o serviço, crie uma nova atividade nesta OS.",
    });
  } else if (f.aceite && ((f.aceite.envios ?? 0) > 0 || f.aceite.enviadoEm)) {
    const canal = f.aceite.enviadoCanal ? ` por ${CANAL[f.aceite.enviadoCanal] ?? f.aceite.enviadoCanal}` : "";
    r.push({
      codigo: "ACEITE_ENVIADO",
      mensagem: `O pedido de confirmação já foi enviado ao cliente${canal}${dia(f.aceite.enviadoEm)}.`,
      onde: "O cliente já recebeu o link. Para continuar o serviço, crie uma nova atividade nesta OS.",
    });
  }
  if (f.fatura) {
    const nome = f.fatura.avulsa ? `na fatura ${numeroFatura(f.fatura.numero)}` : `na medição ${f.fatura.numero}`;
    r.push({
      codigo: "FATURADA",
      mensagem: `A OS já está ${nome}.`,
      onde: f.fatura.avulsa ? "Cancele a fatura ou tire a OS dela antes de reabrir." : "Cancele a medição ou tire a OS dela (Financeiro › Medições) antes de reabrir.",
      href: f.fatura.avulsa ? `/financeiro/faturas/${f.fatura.id}` : "/financeiro/medicoes",
    });
  }
  if (f.comissaoLiberada) {
    const quem = f.comissaoLiberada.pessoas.length ? ` para ${f.comissaoLiberada.pessoas.join(", ")}` : "";
    r.push({
      codigo: "COMISSAO",
      mensagem: `Já há comissão liberada por esta OS (${reais(f.comissaoLiberada.valor)}${quem}).`,
      onde: "Reabrir mexeria em comissão já liberada. Fale com quem faz o fechamento (Desempenho › Fechamento).",
      href: "/desempenho/fechamento",
    });
  }
  if (f.nfse) {
    const n = f.nfse.numero ? ` nº ${f.nfse.numero}` : "";
    r.push({
      codigo: "NFSE",
      mensagem: `A OS já tem NFS-e emitida${n}.`,
      onde: "Cancele a nota (Financeiro › Notas fiscais) antes de reabrir.",
      href: "/financeiro/notas-fiscais",
    });
  }
  return r;
}

/** O texto único da resposta de bloqueio (409): a primeira linha diz que não deu; depois, cada impedimento */
export function mensagemDoBloqueio(imp: ImpedimentoReabrir[]): string {
  return ["Esta OS não pode ser reaberta:", ...imp.map((i) => `${i.mensagem} ${i.onde}`)].join("\n");
}

/** O que a reabertura descartou, para o histórico ("Descartado: 2 relatórios em rascunho e o aceite pendente.") */
export function textoDescartados(d: { relatorios: number; aceite: boolean }): string | null {
  const partes = [
    d.relatorios === 1 ? "1 relatório em rascunho" : d.relatorios > 1 ? `${d.relatorios} relatórios em rascunho` : null,
    d.aceite ? "o aceite pendente" : null,
  ].filter(Boolean);
  return partes.length ? `Descartado: ${partes.join(" e ")}.` : null;
}

/** O que a janela "Reabrir" explica antes do motivo */
export function textoDoQueAcontece(temAtividade: boolean): string {
  const volta = temAtividade ? "A atividade volta para Em andamento e a OS segue a situação automática." : "A OS volta para Em andamento.";
  return `${volta} O relatório em rascunho e o aceite pendente que a conclusão gerou são descartados. O motivo fica no histórico da OS.`;
}
export const TEXTO_BLOQUEADO = "Resolva antes o que está abaixo; depois, a OS pode ser reaberta.";

/** O aviso que a lista de atividades ouve para acompanhar a reabertura feita pelo menu da OS, sem recarregar */
export const EVENTO_ATIVIDADE_REABERTA = "frivo:atividade-reaberta";
