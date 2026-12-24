/**
 * Que MODELO DE E-MAIL sai no envio do relatório ao cliente. O envio é um só (lib/relatorio-envio/server); muda o texto:
 *  - "Revisar e enviar" (o escritório): o modelo Relatório de serviço ao cliente;
 *  - automático, quando a OS termina: o modelo OS concluída, se a empresa o tem carregado e ativo.
 * Ligar o modelo não faz sair e-mail que não saía nem troca o texto de quem editou só o Relatório de serviço.
 */
import { MODELOS_DE_ACESSO, TEMPLATES_PADRAO } from "@/lib/email-templates";

export const TEMPLATE_RELATORIO = "RELATORIO_SERVICO";
export const TEMPLATE_AUTOMATICO = "OS_CONCLUIDA";

export interface ModeloSalvo { tipo: string; assunto: string; corpo: string; ativo: boolean }

/** O texto de fábrica de quando nenhum envio usava o modelo OS concluída: não levava a mensagem da empresa */
export const CORPO_ANTIGO_OS_CONCLUIDA =
  "<p>Olá, <strong>{{cliente_nome}}</strong>.</p><p>A ordem de serviço <strong>{{numero_os}}</strong> foi concluída. O relatório do serviço está no botão abaixo; se você ainda não confirmou o recebimento, a confirmação fica no fim da página.</p>";

const fabrica = (tipo: string) => TEMPLATES_PADRAO.find((t) => t.tipo === tipo)!;

/** O mesmo texto de fábrica depois da revisão de linguagem de 22/12/2026, ainda sem a mensagem da empresa */
export const CORPO_ANTIGO_OS_CONCLUIDA_REVISADO =
  "<p>Olá, <strong>{{cliente_nome}}</strong>.</p><p>A ordem de serviço <strong>{{numero_os}}</strong> foi concluída. O relatório do serviço está no botão abaixo; a confirmação do recebimento fica no fim da página.</p>";
/**
 * Os lembretes de cobrança sem a chave Pix: quem paga por Pix recebia o aviso sem saber como pagar, e a cobrança em atraso
 * citava um botão que só existe com boleto. O texto antigo é o de hoje sem a chave.
 */
const FRASE_DO_BOTAO = " O pagamento pode ser feito pelo botão abaixo.</p>";
export const corpoSemPix = (tipo: "LEMBRETE_VENCIMENTO" | "COBRANCA_ATRASO") => fabrica(tipo).corpo.replace(tipo === "COBRANCA_ATRASO" ? "</p>{{pix_empresa}}" : "{{pix_empresa}}", tipo === "COBRANCA_ATRASO" ? FRASE_DO_BOTAO : "");
const CORPOS_ANTIGOS: Readonly<Record<string, readonly string[]>> = {
  [TEMPLATE_AUTOMATICO]: [CORPO_ANTIGO_OS_CONCLUIDA, CORPO_ANTIGO_OS_CONCLUIDA_REVISADO],
  LEMBRETE_VENCIMENTO: [corpoSemPix("LEMBRETE_VENCIMENTO")],
  COBRANCA_ATRASO: [corpoSemPix("COBRANCA_ATRASO"), corpoSemPix("COBRANCA_ATRASO").replace(FRASE_DO_BOTAO, "</p>")],
};

/** Os assuntos de fábrica de antes de dizerem qual é a cobrança ou a OS: três parcelas chegavam com o mesmo assunto */
const ASSUNTOS_ANTIGOS: Readonly<Record<string, string>> = {
  LEMBRETE_VENCIMENTO: "Lembrete: cobrança vence {{prazo_vencimento}} · {{empresa_nome}}",
  COBRANCA_ATRASO: "Cobrança em atraso · {{empresa_nome}}",
  CONFIRMACAO_PAGAMENTO: "Pagamento confirmado · {{empresa_nome}}",
  RELATORIO_SERVICO: "Relatório de serviço · {{empresa_nome}}",
};
const assuntoAntigo = (t: { tipo: string; assunto?: string }) => !!t.assunto && t.assunto.replace(" \u2014 ", " · ") === ASSUNTOS_ANTIGOS[t.tipo];

/** A cópia nunca editada do texto antigo vale como o texto de fábrica de hoje, na tela e no envio. O editado fica como está. O modelo de acesso (senha, convite, código) está sempre ativo. */
export function modeloAtual<T extends { tipo: string; corpo: string; assunto?: string; ativo?: boolean }>(t: T): T {
  const a = t.ativo === false && MODELOS_DE_ACESSO.has(t.tipo) ? { ...t, ativo: true } : t;
  const m = assuntoAntigo(a) ? { ...a, assunto: fabrica(a.tipo).assunto } : a;
  return CORPOS_ANTIGOS[m.tipo]?.includes(m.corpo) ? { ...m, corpo: fabrica(m.tipo).corpo } : m;
}

const editado = (t: ModeloSalvo) => { const a = modeloAtual(t), f = fabrica(t.tipo); return a.assunto !== f.assunto || a.corpo !== f.corpo; };

/** O modelo tem texto próprio da empresa? (tipo antigo, sem texto de fábrica: sim) */
export const temTextoProprio = (t: Pick<ModeloSalvo, "tipo" | "assunto" | "corpo">) => !TEMPLATES_PADRAO.some((f) => f.tipo === t.tipo) || editado({ ...t, ativo: true });

/** O modelo do envio automático, pelos modelos que a empresa gravou */
export function modeloDoAutomatico(salvos: ModeloSalvo[]): string {
  const relatorio = salvos.find((t) => t.tipo === TEMPLATE_RELATORIO), concluida = salvos.find((t) => t.tipo === TEMPLATE_AUTOMATICO);
  if (!concluida?.ativo) return TEMPLATE_RELATORIO;
  // Relatório de serviço inativo: a empresa parou o envio por e-mail, e ele continua parado
  if (relatorio && !relatorio.ativo) return TEMPLATE_RELATORIO;
  if (relatorio && editado(relatorio) && !editado(concluida)) return TEMPLATE_RELATORIO;
  return TEMPLATE_AUTOMATICO;
}

/** O que a tela diz de cada um desses dois modelos */
export const QUANDO_SAI: Readonly<Record<string, string>> = {
  [TEMPLATE_AUTOMATICO]: "Sai quando a OS termina, se Envio do relatório estiver em Automático. Inativo, ou sem edição quando só o Relatório de serviço foi editado: vale o Relatório de serviço.",
  [TEMPLATE_RELATORIO]: "Sai em Revisar e enviar, na OS. Inativo, nenhum relatório sai por e-mail, nem o automático.",
};
