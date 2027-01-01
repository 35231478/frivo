import { createHash, randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";

/**
 * Limite de tentativas (anti força bruta). Cada tentativa que "conta" vira uma linha em
 * tentativas_acesso; passou do máximo dentro da janela, o alvo fica bloqueado até a tentativa mais
 * antiga sair da janela. Conta por e-mail E por IP (quem tenta vários e-mails do mesmo IP também
 * para) — e o bloqueio vale igual para e-mail cadastrado ou não, então não revela quem existe.
 *
 * A chave é só o hash do e-mail/IP/usuário (nunca o texto). Falha do banco (ou a tabela ainda não
 * criada) NÃO bloqueia ninguém: sem o limite o login continua como era.
 */
const MIN = 60_000;

export type TipoTentativa = "LOGIN" | "ESQUECI_SENHA" | "TROCA_SENHA" | "PORTAL_LOGIN" | "PORTAL_TROCA_SENHA" | "CHAMADO_PUBLICO"
  | "ADMISSAO_PUBLICA" | "DOCUMENTO_PUBLICO" | "ADMISSAO_CODIGO" | "DOCUMENTACAO_PUBLICA" | "PORTAL_PEDIDO_COMPRA" | "ART_PUBLICA"
  | "DEFINIR_SENHA" | "CONVITE_ENVIO" | "CHAMADO_QR_ETIQUETA" | "LEAD_CALCULADORA" | "PORTAL_COMENTARIO" | "DOIS_FATORES"
  | "PACOTE_CONTADOR_PUBLICO" | "PORTAL_VIDEO" | "CONFIRMAR_IDENTIDADE"
  | "AVISOS_LINK" | "AVISOS_MUDANCA"
  | "LINK_PUBLICO" | "BOLETO_PDF" | "COTACAO_RESPOSTA";
type Alvo = "email" | "ip" | "usuario";

export const LIMITES: Record<TipoTentativa, { janelaMs: number; max: Partial<Record<Alvo, number>> }> = {
  LOGIN: { janelaMs: 15 * MIN, max: { email: 5, ip: 20 } },        // senha errada
  ESQUECI_SENHA: { janelaMs: 60 * MIN, max: { email: 3, ip: 10 } }, // pedidos de link
  TROCA_SENHA: { janelaMs: 15 * MIN, max: { usuario: 5 } },          // senha atual errada no perfil
  PORTAL_LOGIN: { janelaMs: 15 * MIN, max: { email: 5, ip: 20 } },   // senha errada no portal do cliente
  PORTAL_TROCA_SENHA: { janelaMs: 15 * MIN, max: { usuario: 5 } },    // senha recebida errada na troca do portal (por contato)
  CHAMADO_PUBLICO: { janelaMs: 60 * MIN, max: { ip: 10, usuario: 15 } }, // abertura de chamado (QR público / portal)
  // Link da admissão: conta TOKEN RECUSADO (não existe, venceu, já encerrou). Quem tem um link
  // bom preenche à vontade — o que o limite impede é varrer tokens no escuro.
  ADMISSAO_PUBLICA: { janelaMs: 60 * MIN, max: { ip: 20 } },
  // Link para assinar um documento do colaborador: conta o link recusado e o CPF que não confere.
  DOCUMENTO_PUBLICO: { janelaMs: 60 * MIN, max: { ip: 20 } },
  // Código de verificação do e-mail: um limite por IP e outro por admissão, para o link da
  // admissão não virar máquina de mandar e-mail para o endereço de outra pessoa.
  ADMISSAO_CODIGO: { janelaMs: 60 * MIN, max: { ip: 15, usuario: 5 } },
  // Link da documentação da equipe (o que o cliente abre): a mesma regra do link da admissão —
  // só TOKEN RECUSADO conta. Quem tem o link bom baixa à vontade; varrer tokens no escuro, não.
  DOCUMENTACAO_PUBLICA: { janelaMs: 60 * MIN, max: { ip: 20 } },
  // Pedido de compra anexado pelo comprador no portal (PC-2): o uso normal sobra; o envio em rajada para
  PORTAL_PEDIDO_COMPRA: { janelaMs: 60 * MIN, max: { usuario: 10, ip: 30 } },
  // Link da renovação da ART (o RT, sem login; anotações 01/12, D3): a mesma regra — só TOKEN RECUSADO conta.
  ART_PUBLICA: { janelaMs: 60 * MIN, max: { ip: 20 } },
  // Link do pacote do contador (Acesso e contador, PR 5): a mesma regra — só TOKEN RECUSADO conta.
  PACOTE_CONTADOR_PUBLICO: { janelaMs: 60 * MIN, max: { ip: 20 } },
  // Link de convite / nova senha (/definir-senha) e do novo e-mail de login (/confirmar-email): só LINK RECUSADO conta (não existe, venceu, já usado). Quem tem o
  // link bom cria a senha; varrer tokens no escuro, não.
  DEFINIR_SENHA: { janelaMs: 60 * MIN, max: { ip: 20 } },
  // Convite de acesso ou confirmação do novo e-mail enviados (por login): o reenvio normal sobra; não vira máquina de mandar e-mail.
  CONVITE_ENVIO: { janelaMs: 60 * MIN, max: { usuario: 10 } },
  // SEG-14: chamados SEM LOGIN abertos pela mesma etiqueta do QR em 24 horas (o alvo "usuario" é a etiqueta).
  // Conta só o chamado criado; com IPs trocados, o limite por IP sozinho não segura a fila de OS.
  CHAMADO_QR_ETIQUETA: { janelaMs: 24 * 60 * MIN, max: { usuario: 20 } },
  // SEG-08: o pedido de orçamento da calculadora pública (cada um cria cliente, orçamento e e-mail). Quem pede de verdade
  // manda um ou dois; em laço, para: 5 por hora por IP e 3 por hora por e-mail.
  LEAD_CALCULADORA: { janelaMs: 60 * MIN, max: { ip: 5, email: 3 } },
  // SEG-29: a resposta do cliente no chamado pelo portal (cada uma vai para a aba Comentários, o Histórico e o aviso do
  // escritório). A conversa normal sobra; em laço, para: 30 por hora por contato. Só a resposta gravada conta.
  // O vídeo do chamado pelo portal (até 40 MB cada): conta o começo de cada envio, 20 por hora por contato.
  PORTAL_VIDEO: { janelaMs: 60 * MIN, max: { usuario: 20 } },
  PORTAL_COMENTARIO: { janelaMs: 60 * MIN, max: { usuario: 30 } },
  // Verificação em duas etapas em Meu perfil: a senha atual errada (ativar, desativar, códigos novos) ou o código do
  // aplicativo errado ao confirmar a ativação. Quem pegou uma sessão aberta não fica chutando: 5 em 15 min.
  DOIS_FATORES: { janelaMs: 15 * MIN, max: { usuario: 5 } },
  // A senha (ou o código) pedida de novo antes de uma ação sensível, como a exportação completa: o mesmo limite.
  CONFIRMAR_IDENTIDADE: { janelaMs: 15 * MIN, max: { usuario: 5 } },
  // "Parar de receber" (/avisos): só LINK RECUSADO conta, na página e na ação, como nos outros links públicos.
  AVISOS_LINK: { janelaMs: 60 * MIN, max: { ip: 20 } },
  // O link bom em laço: 30 mudanças por hora por link (o alvo "usuario" é o link). Por link e não por IP: o botão
  // "Cancelar inscrição" do provedor chega dos mesmos IPs para muita gente, e ninguém pode ficar sem sair.
  AVISOS_MUDANCA: { janelaMs: 60 * MIN, max: { usuario: 30 } },
  // Os documentos pelo link (orçamento, fatura, relatório, obra, cotação, pedido de compra, PMOC, QR, boleto): só LINK QUE
  // NÃO EXISTE conta, somado em todas as portas (lib/publico/limite-do-link-server).
  LINK_PUBLICO: { janelaMs: 60 * MIN, max: { ip: 30 } },
  // O PDF do boleto é pedido ao banco a cada abertura: 30 por hora por boleto (o alvo "usuario" é a cobrança).
  BOLETO_PDF: { janelaMs: 60 * MIN, max: { usuario: 30 } },
  // O fornecedor corrige a cotação enquanto ela está aberta: 20 respostas por hora por cotação (o alvo "usuario" é o link).
  COTACAO_RESPOSTA: { janelaMs: 60 * MIN, max: { usuario: 20 } },
};
const RETENCAO_MS = 24 * 60 * MIN;

export interface Alvos { email?: string | null; ip?: string | null; usuarioId?: string | null }

/** Hash de uma senha qualquer: e-mail sem cadastro também passa pelo bcrypt (mesmo tempo de resposta). */
export const HASH_FICTICIO = "$2a$12$7iO7A0TNVR0wJBH13ZoMZO3pBDvS3G3396vVIYEYECixnoKDcn1yW";

const hash = (s: string) => createHash("sha256").update(s).digest("base64url").slice(0, 32);

function chaves(tipo: TipoTentativa, alvos: Alvos) {
  const max = LIMITES[tipo].max;
  const valores: [Alvo, string | null | undefined][] = [
    ["email", alvos.email?.trim().toLowerCase()], ["ip", alvos.ip?.trim()], ["usuario", alvos.usuarioId],
  ];
  return valores.flatMap(([alvo, v]) => (v && max[alvo] ? [{ chave: `${alvo}:${hash(v)}`, max: max[alvo]! }] : []));
}

export type Bloqueio = { bloqueado: false } | { bloqueado: true; liberaEm: Date; minutos: number };

/**
 * Algum alvo já chegou ao máximo dentro da janela? `contandoEsta`: a tentativa desta requisição JÁ foi registrada
 * (registrar antes de conferir é o que impede N requisições em paralelo de passarem todas pela conferência antes
 * de qualquer uma contar); aí o limite vale para as de ANTES, e a desta não conta contra ela mesma.
 */
export async function conferirBloqueio(tipo: TipoTentativa, alvos: Alvos, agora = new Date(), o: { contandoEsta?: boolean } = {}): Promise<Bloqueio> {
  const { janelaMs } = LIMITES[tipo];
  let liberaEm: Date | null = null;
  try {
    for (const { chave, max: maxDoAlvo } of chaves(tipo, alvos)) {
      const max = maxDoAlvo + (o.contandoEsta ? 1 : 0);
      const recentes = await prisma.tentativaAcesso.findMany({
        where: { tipo, chave, criadoEm: { gt: new Date(agora.getTime() - janelaMs) } },
        orderBy: { criadoEm: "desc" }, take: max, select: { criadoEm: true },
      });
      if (recentes.length < max) continue;
      const libera = new Date(recentes[max - 1].criadoEm.getTime() + janelaMs);
      if (!liberaEm || libera > liberaEm) liberaEm = libera;
    }
  } catch (e) {
    console.error("[acesso] limite de tentativas indisponível", e);
    return { bloqueado: false };
  }
  if (!liberaEm) return { bloqueado: false };
  return { bloqueado: true, liberaEm, minutos: Math.max(1, Math.ceil((liberaEm.getTime() - agora.getTime()) / MIN)) };
}

/**
 * Registra uma tentativa para cada alvo (e apaga as que já passaram de 1 dia).
 * Devolve os ids criados: um login que REGISTRA ANTES de validar a senha (para
 * requisições paralelas não furarem o limite) apaga os seus com `apagarTentativas`
 * quando a senha está certa — sucesso não conta contra o IP do escritório.
 */
export async function registrarTentativa(tipo: TipoTentativa, alvos: Alvos, agora = new Date()): Promise<string[]> {
  const cs = chaves(tipo, alvos);
  if (!cs.length) return [];
  const linhas = cs.map(({ chave }) => ({ id: randomUUID(), tipo, chave, criadoEm: agora }));
  try {
    await prisma.tentativaAcesso.createMany({ data: linhas });
    await prisma.tentativaAcesso.deleteMany({ where: { criadoEm: { lt: new Date(agora.getTime() - RETENCAO_MS) } } });
    return linhas.map((l) => l.id);
  } catch (e) {
    console.error("[acesso] não foi possível registrar a tentativa", e);
    return [];
  }
}

/** Apaga registros específicos (os da própria requisição, quando o login deu certo). */
export async function apagarTentativas(ids: string[]): Promise<void> {
  if (!ids.length) return;
  try {
    await prisma.tentativaAcesso.deleteMany({ where: { id: { in: ids } } });
  } catch (e) {
    console.error("[acesso] não foi possível apagar os registros", e);
  }
}

/** Deu certo: zera as falhas do e-mail/usuário. As do IP continuam contando. */
export async function limparTentativas(tipo: TipoTentativa, alvos: Pick<Alvos, "email" | "usuarioId">): Promise<void> {
  const cs = chaves(tipo, { email: alvos.email, usuarioId: alvos.usuarioId });
  if (!cs.length) return;
  try {
    await prisma.tentativaAcesso.deleteMany({ where: { tipo, chave: { in: cs.map((c) => c.chave) } } });
  } catch (e) {
    console.error("[acesso] não foi possível limpar as tentativas", e);
  }
}

/** IP de quem chamou (na Vercel o x-forwarded-for é preenchido pela própria plataforma). */
export function ipDaRequisicao(headers: Headers | undefined): string | null {
  const xff = headers?.get("x-forwarded-for")?.split(",")[0]?.trim();
  return xff || headers?.get("x-real-ip")?.trim() || null;
}
