import { permissaoDeModuloDesligado, type ModulosDesligados } from "@/lib/modulos/catalogo";
import { pode, type Acao, type Permissoes } from "@/lib/permissoes";

/**
 * Notificações por e-mail, por usuário (paridade com o Conta Azul): cada pessoa escolhe, em Meu perfil › Preferências,
 * quais avisos da empresa chegam no e-mail DELA. Sem preferência gravada, tudo ligado (como era). Vale para os e-mails
 * que o Frivo manda à equipe; o que vai ao cliente (boleto, orçamento, OS) é da empresa, em Configurações › E-mail.
 * Guardado em PreferenciaUsuario (chave abaixo), como as notificações do aparelho (lib/push/tipos): sem SQL.
 */
export const CHAVE_PREFERENCIA_EMAIL = "email:tipos";

export const TIPOS_EMAIL = ["ORCAMENTO_RESPOSTA", "ORCAMENTO_A_FAZER", "PEDIDO_NF", "OCORRENCIAS", "ADMISSAO", "RESUMO_FINANCEIRO", "NFSE_REJEITADA"] as const;
export type TipoEmail = (typeof TIPOS_EMAIL)[number];

type Exige = [modulo: string, acao: Acao][];

export interface DefTipoEmail {
  id: TipoEmail; rotulo: string; dica: string; /** basta uma; vazio = todos */ exige: Exige;
  /** Sem escolha gravada: false = só recebe quem ligar (os avisos novos de 22/12); ausente = ligado */
  padrao?: false;
}

export const DEF_TIPOS_EMAIL: DefTipoEmail[] = [
  { id: "ORCAMENTO_RESPOSTA", rotulo: "Resposta do cliente ao orçamento", dica: "O cliente aprovou, recusou ou pediu ajuste num orçamento criado pelo próprio usuário.", exige: [["orcamentos", "criar"]] },
  { id: "ORCAMENTO_A_FAZER", rotulo: "Orçamento a fazer", dica: "Uma OS pediu orçamento, e de novo quando o prazo dele vence.", exige: [["orcamentos", "criar"]] },
  { id: "PEDIDO_NF", rotulo: "Nota fiscal do seu pedido de compra", dica: "Chegou a NF de um pedido de compra feito pelo próprio usuário.", exige: [] },
  { id: "OCORRENCIAS", rotulo: "Pendências técnicas abertas", dica: "O resumo das pendências técnicas sob responsabilidade do usuário.", exige: [["ocorrencias", "tratarParado"], ["ocorrencias", "tratarAtencao"], ["ocorrencias", "tratarReclamacao"], ["ocorrencias", "tratarImpedimento"]] },
  { id: "ADMISSAO", rotulo: "Admissão assinada", dica: "O colaborador assinou a admissão digital gerada pelo próprio usuário.", exige: [["admissao", "gerenciar"]] },
  // Lacunas do Conta Azul (22/12, linha 131): os dois avisos que faltavam; desligados até a pessoa ligar
  { id: "RESUMO_FINANCEIRO", rotulo: "Resumo financeiro do dia", dica: "De manhã, as contas a pagar e a receber que vencem hoje e as vencidas. Só nos dias com alguma.", exige: [["financeiro", "visualizar"], ["financeiro", "contasReceber"]], padrao: false },
  { id: "NFSE_REJEITADA", rotulo: "Nota fiscal rejeitada", dica: "A prefeitura rejeitou uma NFS-e enviada pelo próprio usuário, com o motivo.", exige: [["financeiro", "fiscal"]], padrao: false },
];

export type PreferenciaEmail = Partial<Record<TipoEmail, boolean>>;

const ehTipo = (t: string): t is TipoEmail => (TIPOS_EMAIL as readonly string[]).includes(t);

/** O valor gravado (ou o corpo do PUT) só com tipos conhecidos e booleanos; o resto é ignorado. */
export function lerPreferenciaEmail(valor: unknown): PreferenciaEmail {
  const pref: PreferenciaEmail = {};
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return pref;
  for (const [k, v] of Object.entries(valor as Record<string, unknown>)) if (ehTipo(k) && typeof v === "boolean") pref[k] = v;
  return pref;
}

/** Sem escolha gravada: o padrão do tipo. Os de antes vêm ligados (ninguém deixa de receber o que já recebia); os novos, desligados */
export const emailLigado = (pref: PreferenciaEmail, tipo: TipoEmail) =>
  pref[tipo] ?? DEF_TIPOS_EMAIL.find((t) => t.id === tipo)?.padrao ?? true;

/**
 * Os tipos que ESTA pessoa recebe (pelo perfil de acesso, com o módulo do aviso ligado na empresa): a tela só oferece
 * esses, e o PUT só grava esses.
 */
export function tiposEmailDoUsuario(permissoes: Permissoes | null | undefined, role: string, desligados: ModulosDesligados): DefTipoEmail[] {
  return DEF_TIPOS_EMAIL.filter((t) => !t.exige.length || t.exige.some(([m, a]) => pode(permissoes, m, a, role) && !permissaoDeModuloDesligado(desligados, m, a)));
}
