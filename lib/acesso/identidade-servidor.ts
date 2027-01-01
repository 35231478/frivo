/**
 * O pedido que o SERVIDOR abre em nome de um usuário, sem navegador e sem cookie. Hoje só o comando do WhatsApp usa
 * (lib/whatsapp/comando): a mensagem chega pela Meta, e o Confirmar tem de passar pelas mesmas rotas e permissões da tela.
 *
 *  - a identidade é montada AQUI, do cadastro de agora, a cada pedido: quem chama passa só os ids, nunca uma sessão;
 *  - vale o que o login e o middleware exigem: usuário, empresa e colaborador ativos, senha trocada, verificação em duas
 *    etapas ligada quando o perfil pede, e nada de somente leitura, conta em encerramento ou assinatura em atraso;
 *  - ela existe só durante `fn` (AsyncLocalStorage). Nenhuma requisição do navegador entra por aqui.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type { Session } from "next-auth";
import { prisma } from "@/lib/prisma";
import { acessoAtual } from "@/lib/acesso/acesso-atual";
import { loginDoAppSemColaborador } from "@/lib/acesso/colaborador-da-sessao";
import { MENSAGEM_DOIS_FATORES_PENDENTE } from "@/lib/acesso/dois-fatores-obrigatorio";
import { MENSAGEM_SOMENTE_LEITURA } from "@/lib/acesso/somente-leitura";
import { MENSAGEM_TROCA_PENDENTE } from "@/lib/acesso/troca-obrigatoria";
import { assinaturaBloqueadaDe, assinaturaCanceladaDe } from "@/lib/assinatura/acesso-sessao";
import { mensagemDoBloqueio } from "@/lib/assinatura/bloqueio";
import { MENSAGEM_CONTA_ENCERRANDO } from "@/lib/encerramento/bloqueio";
import { lerUsuario } from "@/lib/sessao-ativa";
import { tecnicoDoUsuario } from "@/lib/tecnico/escopo";

export type Canal = "whatsapp";

const atual = new AsyncLocalStorage<{ sessao: Session; canal: Canal }>();

/** A sessão do pedido aberto pelo servidor (null: é uma requisição comum, vale o cookie) */
export const sessaoDoServidor = (): Session | null => atual.getStore()?.sessao ?? null;
export const canalDoServidor = (): Canal | null => atual.getStore()?.canal ?? null;

/** `fora`: a pessoa não entra mais no Frivo. `bloqueado`: entra, mas não grava agora, e o texto diz por quê */
export type Recusa = { ok: false; motivo: "fora" } | { ok: false; motivo: "bloqueado"; texto: string };
export interface QuemPede { usuarioId: string; empresaId: string }

async function montar({ usuarioId, empresaId }: QuemPede): Promise<Recusa | { ok: true; sessao: Session }> {
  const pessoa = await prisma.usuario.findFirst({ where: { id: usuarioId, empresaId }, select: { nome: true, email: true, empresa: { select: { nomeFantasia: true } } } });
  if (!pessoa) return { ok: false, motivo: "fora" };
  const tecnico = await tecnicoDoUsuario(empresaId, pessoa.email);
  const u = await lerUsuario(usuarioId, empresaId, tecnico?.id ?? null);
  if (u === null) throw new Error("O cadastro do usuário não pôde ser conferido.");
  if (u === "removido" || !u.ativo || (!u.empresa.ativo && !u.contaEncerrando) || u.tecnicoAtivo === false || loginDoAppSemColaborador(u.role, tecnico)) return { ok: false, motivo: "fora" };

  const acesso = acessoAtual(u);
  const marcas = {
    assinaturaBloqueada: assinaturaBloqueadaDe(u.empresa.assinaturaFrivo), assinaturaCancelada: assinaturaCanceladaDe(u.empresa.assinaturaFrivo),
  };
  const texto = u.trocarSenha ? MENSAGEM_TROCA_PENDENTE
    : u.ativarDoisFatores ? MENSAGEM_DOIS_FATORES_PENDENTE
      : u.contaEncerrando ? MENSAGEM_CONTA_ENCERRANDO
        : acesso.somenteLeitura ? MENSAGEM_SOMENTE_LEITURA
          : marcas.assinaturaBloqueada ? mensagemDoBloqueio(marcas) : null;
  if (texto) return { ok: false, motivo: "bloqueado", texto };

  const user = {
    id: usuarioId, email: pessoa.email, name: pessoa.nome, empresaId, empresaNome: pessoa.empresa.nomeFantasia ?? "", role: acesso.role, permissoes: acesso.permissoes,
    perfilNome: acesso.perfilNome, tecnicoId: tecnico?.id ?? null, trocarSenha: false, ativarDoisFatores: false, somenteLeitura: false, contaEncerrando: false,
    assinaturaBloqueada: false, assinaturaCancelada: false,
  };
  return { ok: true, sessao: { user, expires: new Date(Date.now() + 5 * 60_000).toISOString() } as unknown as Session };
}

/** A pessoa ainda entra no Frivo? (quem só está bloqueado continua sendo da equipe) */
export async function aindaEntra(quem: QuemPede): Promise<boolean> {
  const r = await montar(quem);
  return r.ok || r.motivo !== "fora";
}

/** Roda `fn` como o usuário: toda rota e função que chama `auth()` lá dentro vê a pessoa, com o acesso de agora */
export async function comoUsuario<T>(quem: QuemPede, canal: Canal, fn: () => Promise<T>): Promise<Recusa | { ok: true; valor: T }> {
  const r = await montar(quem);
  if (!r.ok) return r;
  return { ok: true, valor: await atual.run({ sessao: r.sessao, canal }, fn) };
}
