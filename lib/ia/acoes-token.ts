import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { MemoriaDoPedido } from "@/lib/ia/base";

/**
 * Frivo IA, Fase 5: a ASSINATURA da proposta que o chat prepara (nova OS, agendamento, cobrança). O modelo só escolhe
 * os parâmetros; quem monta a proposta é o servidor, e o que vai para a tela leva este selo. No Confirmar, a rota de
 * ações (app/api/ia/acoes) só aceita uma proposta assinada aqui, da mesma empresa e da mesma pessoa, dentro do prazo, e
 * confere tudo de novo antes de gravar. Sem SQL: a assinatura é um HMAC com o segredo da sessão (AUTH_SECRET).
 */

export const TIPOS_ACAO = [
  "criar_os", "agendar_visita", "criar_cobranca",
  // Fase 6 (Sua semana): preparadas pela consulta, sem o modelo
  "gerar_os_pmoc", "renovar_contrato", "lembrete_cobranca", "faturar_mes",
  // Tarefas pelo chat, grupo 1: contas a pagar e a receber
  "criar_despesa", "baixar_pagar", "baixar_receber", "estornar_pagar", "estornar_receber", "vencimento_pagar", "vencimento_receber",
  // Tarefas pelo chat, grupo 2: OS e agenda
  "trocar_tecnico", "nova_visita", "cancelar_visita", "ajustar_os", "comentar_os",
  // Tarefas pelo chat, grupo 3: orçamento, faturamento e cadastro
  "despesa_os", "novo_orcamento", "aprovar_orcamento", "os_do_orcamento", "faturar_os", "novo_cliente", "novo_local", "novo_equipamento", "novo_conjunto",
  // Tarefas pelo chat, grupo 4: banco, boleto, nota e contador
  "transferir", "importar_extrato", "conciliar", "lancar_extrato", "desfazer_conciliacao", "gerar_boleto", "enviar_boleto", "emitir_nota", "renegociar",
  "trocar_conta_pagar", "trocar_conta_receber", "excluir_pagar", "excluir_receber", "anexar_pagar", "anexar_receber", "enviar_contador",
  // Dia a dia pela conversa: a compra da peça que falta
  "pedir_compra",
  // Fechar a OS falando: um cartão com todos os passos
  "fechar_os",
  // O dia a dia pela conversa: avisar o cliente do atraso de hoje
  "avisar_atraso",
  "aceitar_chamado",
  // Separar o material da OS
  "separar_material",
  "enviar_orcamento",
] as const;
export type TipoAcao = (typeof TIPOS_ACAO)[number];

/** Validade da proposta: passou disso, o Confirmar pede para preparar de novo */
export const VALIDADE_PROPOSTA_MS = 30 * 60_000;

export interface ConteudoProposta {
  tipo: TipoAcao;
  /** O corpo que a rota da tela recebe (ids já conferidos na empresa) */
  dados: Record<string, unknown>;
  empresaId: string;
  usuarioId: string;
  /** Validade (ms desde 1970) */
  expira: number;
  /** O Desfazer do que já foi confirmado (app/api/ia/acoes/desfazer): os passos que voltam atrás. Só o servidor sela */
  volta?: unknown;
  /** Memória da empresa: as regras usadas e o que o cartão sugeriu, para comparar com o confirmado. Só o servidor sela */
  memoria?: MemoriaDoPedido;
  /** Uma proposta só grava uma vez: a referência vai para o registro (ia_uso) */
  ref: string;
}

const segredo = () => process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? "";

const assinatura = (corpo: string, s: string) => createHmac("sha256", s).update(`frivo-ia-acao.${corpo}`).digest("base64url");

/** Sela a proposta. Sem o segredo configurado, não há proposta (o chat segue só respondendo). */
export function assinarProposta(c: Omit<ConteudoProposta, "expira" | "ref">, agora = Date.now()): string | null {
  const s = segredo();
  if (!s) return null;
  const conteudo: ConteudoProposta = { ...c, expira: agora + VALIDADE_PROPOSTA_MS, ref: randomBytes(9).toString("base64url") };
  const corpo = Buffer.from(JSON.stringify(conteudo)).toString("base64url");
  return `${corpo}.${assinatura(corpo, s)}`;
}

export type LeituraProposta = { ok: true; conteudo: ConteudoProposta } | { ok: false; erro: string; vencida?: boolean };

export const MSG_PROPOSTA_INVALIDA = "Esta proposta não vale mais. Peça de novo no chat.";
export const MSG_DESFAZER_VENCIDO = "O prazo do Desfazer acabou. Corrija pela tela do registro.";
export const MSG_PROPOSTA_VENCIDA = "Esta proposta venceu. Peça de novo no chat para conferir os dados atuais.";

/** Confere o selo, a validade e o formato. Empresa e pessoa são conferidas por quem chama, contra a sessão. */
export function lerProposta(token: unknown, agora = Date.now()): LeituraProposta {
  const s = segredo();
  if (!s || typeof token !== "string" || token.length > 8000) return { ok: false, erro: MSG_PROPOSTA_INVALIDA };
  const [corpo, assinado, sobra] = token.split(".");
  if (!corpo || !assinado || sobra !== undefined) return { ok: false, erro: MSG_PROPOSTA_INVALIDA };
  const esperado = Buffer.from(assinatura(corpo, s));
  const veio = Buffer.from(assinado);
  if (esperado.length !== veio.length || !timingSafeEqual(esperado, veio)) return { ok: false, erro: MSG_PROPOSTA_INVALIDA };
  let c: ConteudoProposta;
  try { c = JSON.parse(Buffer.from(corpo, "base64url").toString("utf8")); } catch { return { ok: false, erro: MSG_PROPOSTA_INVALIDA }; }
  if (!c || !TIPOS_ACAO.includes(c.tipo) || typeof c.empresaId !== "string" || typeof c.usuarioId !== "string"
    || typeof c.expira !== "number" || typeof c.ref !== "string" || !c.dados || typeof c.dados !== "object") {
    return { ok: false, erro: MSG_PROPOSTA_INVALIDA };
  }
  if (c.expira < agora) return { ok: false, erro: c.volta ? MSG_DESFAZER_VENCIDO : MSG_PROPOSTA_VENCIDA, vencida: true };
  return { ok: true, conteudo: c };
}
