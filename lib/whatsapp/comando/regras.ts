/**
 * COMANDO PELO WHATSAPP: as regras puras (sem banco). A pessoa da equipe manda o pedido para o número da empresa, recebe o
 * resumo do cartão e confirma na conversa. O desenho e os termos da Meta estão em docs/frivo-ia/comando-pelo-whatsapp.md.
 */
import type { FormularioOs } from "@/lib/ia/abrir-os";
import { acaoSemPedido } from "@/lib/ia/falhas";
import type { PropostaIA } from "@/lib/ia/proposta";
import { normalizarFala } from "@/lib/ia/entender";

/** O que dá para pedir por aqui. Nada de consulta aberta: o comando não é um assistente de uso geral */
export const FERRAMENTAS_DO_COMANDO = ["preparar_os", "preparar_fechamento_os", "preparar_orcamento"] as const;
export const ORIGEM_USO = "whatsapp";

/** O pedido que a Meta entrega depois disto não vale: "amanhã" já seria outro dia */
export const ATRASO_MAXIMO_MS = 60 * 60_000;
/** Até onde vai a conversa que a mensagem nova continua ("troca para quinta") */
export const CONVERSA_MS = 30 * 60_000;
export const VALIDADE_CODIGO_MS = 10 * 60_000;
/** O Confirmar que ficou pela metade (servidor reiniciado) pode ser tocado de novo depois disto: a rota grava uma vez só */
export const CONFIRMANDO_MS = 2 * 60_000;

/* ───────── a chave da empresa (config da conta, sem SQL) ───────── */

export function comandoAtivo(config: unknown): boolean {
  const c = config && typeof config === "object" && !Array.isArray(config) ? (config as Record<string, unknown>).comando : null;
  return !!c && typeof c === "object" && (c as Record<string, unknown>).ativo === true;
}
export function gravarComandoAtivo(config: unknown, ativo: boolean): Record<string, unknown> {
  return { ...(config && typeof config === "object" && !Array.isArray(config) ? (config as Record<string, unknown>) : {}), comando: { ativo } };
}

/* ───────── o código que conecta o celular ───────── */

/** Sem 0/O, 1/I/L: o código é lido na tela e pode ser digitado */
export const ALFABETO_CODIGO = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const TAMANHO_CODIGO = 8;
export const textoDoCodigo = (codigo: string) => `Conectar Frivo ${codigo.slice(0, 4)}-${codigo.slice(4)}`;

/** O código da mensagem, só quando ela é o texto que a tela monta (null: é uma mensagem comum) */
export function lerCodigo(texto: string | null): string | null {
  const m = /^\s*conectar\s+frivo\s+([a-z0-9]{4})[\s-]?([a-z0-9]{4})\s*$/i.exec(texto ?? "");
  const codigo = m ? `${m[1]}${m[2]}`.toUpperCase() : "";
  return codigo && [...codigo].every((c) => ALFABETO_CODIGO.includes(c)) ? codigo : null;
}

/* ───────── a mensagem ───────── */

/** "Atendimento ..." manda a mensagem para a caixa do Atendimento, para uma pessoa responder */
export const paraOAtendimento = (texto: string | null) => /^atendimento\b/.test(normalizarFala(texto ?? ""));

export type Resposta = "confirmar" | "cancelar";
export const idDoBotao = (r: Resposta, comandoId: string) => `cmd:${r}:${comandoId}`;
export function lerBotao(id: string | null): { resposta: Resposta; comandoId: string } | null {
  const m = /^cmd:(confirmar|cancelar):([a-z0-9]{8,40})$/i.exec(id ?? "");
  return m ? { resposta: m[1] as Resposta, comandoId: m[2] } : null;
}
/** A resposta digitada: só a palavra inteira, nunca dentro de uma frase */
export function respostaDigitada(texto: string | null): Resposta | null {
  const t = normalizarFala(texto ?? "");
  if (/^(pode )?confirmar?$|^confirmo$|^confirmado$|^sim$/.test(t)) return "confirmar";
  if (/^cancelar?$|^nao$/.test(t)) return "cancelar";
  return null;
}

/** As ações daqui que a pessoa pediu com as próprias palavras. `falas`: só o que ela escreveu */
export const pedidosDaFala = (falas: readonly string[]): string[] => FERRAMENTAS_DO_COMANDO.filter((f) => acaoSemPedido(f, null, falas) === null);
export const pedeComando = (falas: readonly string[]) => pedidosDaFala(falas).length > 0;

/* ───────── o cartão ───────── */

/** O que a tela exigiria para abrir a OS e o pedido não trouxe */
export function faltasDaOs(f: Pick<FormularioOs, "tipoOsId" | "descricao" | "tecnicos">): string[] {
  return [!f.tipoOsId && "tipo de OS", f.descricao.trim().length < 5 && "o serviço", !f.tecnicos.length && "quem executa"].filter((x): x is string => !!x);
}

const SEM_VALOR = /: não informado$/;
/** O limite da Meta para o corpo da mensagem com botão ou link */
export const CORPO_MAX = 1024;
/** O resumo que vai para a conversa. Aviso ao cliente nunca sai por aqui, e o texto diz onde ele sai */
export function resumoDoCartao(p: Pick<PropostaIA, "titulo" | "linhas" | "avisos" | "formulario">, faltas: string[]): string {
  const avisos = p.formulario ? p.formulario.avisos.map((a) => (a.campo === "avisarCliente" ? "Aviso ao cliente: só pela tela da OS, no Frivo." : a.texto)) : p.avisos;
  const fim = faltas.length ? `Falta informar: ${faltas.join(", ")}.` : "";
  const corpo = [`*${p.titulo}*`, ...p.linhas.filter((l) => !faltas.length || !SEM_VALOR.test(l)), ...(avisos.length ? ["", ...avisos] : [])].join("\n");
  const sobra = CORPO_MAX - (fim ? fim.length + 2 : 0);
  return [corpo.length > sobra ? `${corpo.slice(0, sobra - 1)}…` : corpo, ...(fim ? ["", fim] : [])].join("\n");
}

export const MSG = {
  conectado: "Celular conectado ao Frivo. Exemplo de pedido: abrir OS para Mercado Boa Vista, split da copa não gela, amanhã às 14h.",
  numeroEmUso: "Este celular já está conectado a outro usuário da empresa.",
  naoReconhecido: "Pedido não reconhecido. Pedidos aceitos: abrir OS, fechar OS, fazer orçamento e registrar serviço já feito. Para falar com o atendimento, começar a mensagem com a palavra Atendimento.",
  soTexto: "Este tipo de mensagem não é lido aqui. Enviar o pedido por escrito.",
  fotoRecebida: "Foto recebida. Falta descrever o serviço: cliente, o que foi feito, quem fez, o dia e as horas.",
  fotoForaDaqui: "As fotos desta conversa só entram em serviço já feito.",
  atrasado: "Pedido recebido com atraso. Enviar de novo.",
  appDoColaborador: "Este perfil usa o app do colaborador. Fazer o pedido pelo app.",
  semPermissao: "Este perfil não permite esta ação.",
  iaDesligada: "A Frivo IA está desligada nesta empresa.",
  semCartao: "Nenhum cartão aguardando confirmação. Enviar o pedido de novo.",
  cancelado: "Cartão cancelado. Nada foi gravado.",
  substituido: "Este cartão foi trocado por um mais novo. Nada foi gravado com ele.",
  vencido: "Cartão vencido. Enviar o pedido de novo.",
  confirmando: "Confirmação em andamento. Conferir no Frivo em alguns minutos.",
  soNoFrivo: "Este cartão só confirma dentro do Frivo.",
  umPorVez: "Um pedido por mensagem. Os outros não entraram neste cartão.",
  celularFora: "O celular deste pedido não está mais conectado. Nada foi gravado.",
  jaConfirmado: "Já confirmado.",
  denovo: "Não foi possível gravar agora. Tocar em Confirmar de novo.",
  falhou: "Não foi possível concluir agora. Enviar de novo em alguns minutos.",
} as const;
