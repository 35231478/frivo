import { cache } from "react";
import type { JWT } from "next-auth/jwt";
import { prisma } from "@/lib/prisma";
import { impressaoDaSenha } from "@/lib/acesso/impressao-senha";
import { acessoAtual, acessoMudou } from "@/lib/acesso/acesso-atual";
import { precisaAtivarDoisFatores } from "@/lib/acesso/dois-fatores-obrigatorio";
import { emModoTecnico } from "@/lib/tecnico/modo";
import { colaboradorDaSessaoEncerrado } from "@/lib/acesso/colaborador-da-sessao";
import { codigoDaSessao, sessaoFoiEncerrada } from "@/lib/acesso/sessoes-encerradas";
import { entraNoEncerramento } from "@/lib/encerramento/acesso-server";
import { ASSINATURA_DA_SESSAO, assinaturaBloqueadaDe, assinaturaCanceladaDe } from "@/lib/assinatura/acesso-sessao";

/**
 * Sessão (JWT) x cadastro atual: o token é assinado no login e valeria até expirar, mesmo com o
 * usuário (ou a empresa) já inativados ou com a senha já trocada. A cada leitura da sessão no
 * servidor (`auth()` em páginas e APIs) conferimos no banco: inativo, ou senha trocada depois deste
 * login → a sessão deixa de existir na requisição seguinte.
 *
 * Falha de banco não derruba ninguém (a própria requisição já vai falhar ao consultar o banco);
 * só um cadastro inativo, removido ou com outra senha encerra a sessão. `cache`: layout e página
 * chamam `auth()` na mesma renderização — uma consulta só por requisição (fora do React, não memoriza).
 */
/** O colaborador que o token traz (o do app do técnico), se trouxer */
const tecnicoDoToken = (token: JWT | null) => (typeof token?.tecnicoId === "string" && token.tecnicoId ? token.tecnicoId : null);

// Assinatura do Frivo: a situação e a fatura em aberto mais antiga vêm junto com a empresa (lib/assinatura/acesso-sessao)
// As três leituras são pelo id da empresa e saem juntas: aninhadas, eram três idas ao banco em fila em TODA requisição
async function lerEmpresa(id: string) {
  const [empresa, configuracao, assinaturaFrivo] = await Promise.all([
    prisma.empresa.findUnique({ where: { id }, select: { ativo: true } }),
    prisma.configuracao.findUnique({ where: { empresaId: id }, select: { appUmDispositivo: true } }),
    prisma.assinaturaFrivo.findUnique({ where: { empresaId: id }, ...ASSINATURA_DA_SESSAO }),
  ]);
  return empresa && { ...empresa, configuracao, assinaturaFrivo };
}

/**
 * O cadastro de agora, em idas PARALELAS ao banco (roda em TODA página e API): antes, o usuário com o perfil
 * e a empresa (com a configuração) aninhados eram buscados um depois do outro — 3 idas em fila antes de
 * qualquer outra consulta. Agora o usuário e a empresa (a do token) saem juntos; o perfil, só se houver,
 * pelo id. Se a empresa do token não for a do cadastro, vale a do cadastro (busca de novo). Mesmo formato.
 */
export const lerUsuario = cache(async (usuarioId: string, empresaIdDoToken: string | null, tecnicoIdDoToken: string | null = null) => {
  try {
    const [u, empresaDoToken, tecnico] = await Promise.all([
      prisma.usuario.findUnique({
        where: { id: usuarioId },
        select: {
          ativo: true, senha: true, sessaoAtiva: true, sessoesEncerradas: true, trocarSenha: true, role: true, empresaId: true, perfilAcessoId: true,
          totpSegredo: true, totpAtivadoEm: true,
        },
      }),
      empresaIdDoToken ? lerEmpresa(empresaIdDoToken) : Promise.resolve(null),
      // SEG-01: o colaborador que o token traz (o do app do técnico) segue ativo? Na mesma ida ao banco, em paralelo
      tecnicoIdDoToken ? prisma.tecnico.findUnique({ where: { id: tecnicoIdDoToken }, select: { ativo: true, empresaId: true } }) : Promise.resolve(null),
    ]);
    if (!u) return "removido" as const;
    const [empresa, perfilAcesso] = await Promise.all([
      u.empresaId === empresaIdDoToken && empresaDoToken ? empresaDoToken : lerEmpresa(u.empresaId),
      // O ACESSO de agora (lib/acesso/acesso-atual): papel e perfil
      u.perfilAcessoId ? prisma.perfilAcesso.findUnique({ where: { id: u.perfilAcessoId }, select: { nome: true, ativo: true, tipo: true, permissoes: true, exigirDoisFatores: true } }) : null,
    ]);
    if (!empresa) return "removido" as const;
    const { empresaId: _e, perfilAcessoId: _p, totpSegredo: _s, totpAtivadoEm: _a, ...cadastro } = u;
    // null = o token não traz colaborador; false = inativo, demitido, apagado ou de outra empresa
    const tecnicoAtivo = tecnicoIdDoToken ? !!tecnico && tecnico.ativo && tecnico.empresaId === u.empresaId : null;
    // O perfil exige o 2FA e a pessoa não ligou (lib/acesso/dois-fatores-obrigatorio). Só o booleano sai daqui: o segredo
    // (cifrado) e a marca do perfil não entram no objeto da sessão
    const ativarDoisFatores = precisaAtivarDoisFatores({ ...u, perfilAcesso });
    const perfil = perfilAcesso ? { nome: perfilAcesso.nome, ativo: perfilAcesso.ativo, tipo: perfilAcesso.tipo, permissoes: perfilAcesso.permissoes } : null;
    // Empresa inativa por encerramento da conta: o administrador continua entrando, em somente leitura (lib/encerramento)
    const contaEncerrando = await entraNoEncerramento({ role: u.role, empresaId: u.empresaId, empresaAtiva: empresa.ativo });
    return { ...cadastro, perfilAcesso: perfil, empresa, tecnicoAtivo, ativarDoisFatores, contaEncerrando };
  } catch (e) {
    console.error("[sessao] não foi possível conferir o usuário", e);
    return null;
  }
});

/**
 * Callback `jwt` do runtime Node: depois do login, a cada leitura confere se o usuário segue ativo e
 * se a senha é a mesma do login (impressão `fs` no token), e põe no token o papel e as permissões
 * do cadastro de agora (`acessoMudou` diz se o cookie recebido estava desatualizado). Sessão aberta antes de existir a impressão
 * passa a carregar a da senha de agora — a partir daí, trocar a senha também a encerra.
 */
export async function conferirTokenAtivo(token: JWT | null, acabouDeEntrar: boolean): Promise<JWT | null> {
  if (!token || acabouDeEntrar) return token; // no login o authorize já exigiu usuário/empresa ativos
  const id = typeof token.id === "string" ? token.id : null;
  if (!id) return null;
  const u = await lerUsuario(id, typeof token.empresaId === "string" ? token.empresaId : null, tecnicoDoToken(token));
  if (u === null) return token;
  if (u === "removido" || motivoDoEncerramento(u, token)) return null;
  const atual = impressaoDaSenha(u.senha ?? "");
  // Papel e permissões são os do cadastro de AGORA, não os do login: conceder ou retirar acesso vale
  // na requisição seguinte, sem pedir que ninguém saia e entre. `acessoMudou` marca que o token que
  // CHEGOU (o cookie) estava diferente — o navegador então pede /api/auth/session, que regrava o
  // cookie com o acesso novo, e o portão do middleware (que só lê o cookie) passa a concordar.
  const acesso = acessoAtual(u);
  // O 2FA exigido pelo perfil (lib/acesso/dois-fatores-obrigatorio) é o do cadastro de agora. Cookie SEM a marca com a
  // exigência ligada já encerrou a sessão (motivoDoEncerramento); aqui sobra o caso contrário: a exigência saiu do
  // perfil (ou a pessoa ligou o 2FA em outro aparelho) e a marca sai do cookie, que o navegador regrava
  const ativarDoisFatores = u.ativarDoisFatores;
  // Conta em encerramento: a marca é a do cadastro de agora. Reativou, sai do cookie (o contrário já encerrou a sessão acima)
  const contaEncerrando = u.contaEncerrando;
  // Assinatura do Frivo em atraso depois da carência (lib/assinatura/bloqueio): a marca é a do cadastro de agora. Mudou
  // (venceu a carência, ou pagou): o cookie é regravado, como na troca de permissão, sem derrubar a sessão de ninguém
  const assinaturaBloqueada = assinaturaBloqueadaDe(u.empresa.assinaturaFrivo);
  const assinaturaCancelada = assinaturaCanceladaDe(u.empresa.assinaturaFrivo);
  const mudou = acessoMudou(token, acesso) || (token.ativarDoisFatores === true) !== ativarDoisFatores
    || (token.assinaturaBloqueada === true) !== assinaturaBloqueada || (token.assinaturaCancelada === true) !== assinaturaCancelada
    || (token.contaEncerrando === true) !== contaEncerrando;
  // A troca pendente também é a do cadastro de agora (a troca pela própria pessoa limpa; o cookie
  // desta sessão é regravado na hora pela rota da troca, e as outras sessões caem pela senha nova)
  return { ...token, fs: atual, ...acesso, acessoMudou: mudou, trocarSenha: u.trocarSenha === true, ativarDoisFatores, contaEncerrando, assinaturaBloqueada, assinaturaCancelada };
}

type Cadastro = Exclude<Awaited<ReturnType<typeof lerUsuario>>, null>;

/** Por que esta sessão acabou (null = segue valendo). `outro-aparelho` vira a mensagem do login. */
export type MotivoDoEncerramento = "inativo" | "outro-aparelho" | "senha" | "saiu" | "somente-leitura" | "dois-fatores" | "conta-encerrando";

/**
 * A regra de encerrar, num lugar só: o callback `jwt` (conferirTokenAtivo) e /sessao-encerrada (que
 * escolhe a mensagem do login) usam a mesma.
 *
 * "Apenas um dispositivo ativo" (Configuracao.appUmDispositivo) vale só para o APP DE CAMPO: o token
 * com técnico ligado e a pessoa em modo técnico (lib/tecnico/modo). Quem usa o escritório (notebook e
 * celular, administrador) nunca cai por ter entrado em outro aparelho. Entrar em outro aparelho regrava
 * o nonce (lib/auth); o técnico com o nonce velho é encerrado aqui.
 */
export function motivoDoEncerramento(u: Cadastro, token: JWT): MotivoDoEncerramento | null {
  if (u === "removido" || !u.ativo || (!u.empresa.ativo && !u.contaEncerrando)) return "inativo";
  // SEG-01: o colaborador do token foi demitido, inativado ou apagado → a sessão (a do app, 30 dias) cai na hora
  if (colaboradorDaSessaoEncerrado(u.tecnicoAtivo ?? null)) return "inativo";
  // SEG-15: este login usou o "Sair" (lib/acesso/sair): o token que ficou em algum lugar não vale mais
  if (sessaoFoiEncerrada(u.sessoesEncerradas, codigoDaSessao(token, "sa"))) return "saiu";
  const acesso = acessoAtual(u);
  const tecnicoId = typeof token.tecnicoId === "string" && token.tecnicoId ? token.tecnicoId : null;
  const appDeCampo = !!tecnicoId && emModoTecnico({ role: acesso.role, permissoes: acesso.permissoes, tecnicoId });
  if (appDeCampo && u.empresa.configuracao?.appUmDispositivo && u.sessaoAtiva && token.sa !== u.sessaoAtiva) return "outro-aparelho";
  if (typeof token.fs === "string" && token.fs !== impressaoDaSenha(u.senha ?? "")) return "senha";
  // Acesso e contador, PR 3: o perfil passou a ser SOMENTE LEITURA (o Contador) depois deste login. O middleware só lê
  // o cookie, e o cookie velho não traz a marca: se valesse, deixaria gravar. A sessão acaba e a pessoa entra de novo,
  // já com a marca (lib/acesso/somente-leitura). O contrário (deixou de ser contador) não encerra: o cookie é regravado.
  if (acesso.somenteLeitura && token.somenteLeitura !== true) return "somente-leitura";
  // O perfil passou a exigir a verificação em duas etapas (ou o administrador a zerou) e o cookie desta sessão não traz
  // a marca: o middleware, que só lê o cookie, deixaria a API passar. A sessão acaba; o login seguinte já traz a marca
  // e leva à ativação (lib/acesso/dois-fatores-obrigatorio). Quem já liga o 2FA nunca cai por aqui.
  if (u.ativarDoisFatores && token.ativarDoisFatores !== true) return "dois-fatores";
  // A conta entrou em encerramento depois deste login: o cookie sem a marca deixaria gravar. O login seguinte já a traz
  if (u.contaEncerrando && token.contaEncerrando !== true) return "conta-encerrando";
  return null;
}

/** /sessao-encerrada: o motivo de o servidor ter recusado este token (null = sem como saber ou ainda vale). */
export async function motivoDoToken(token: JWT | null): Promise<MotivoDoEncerramento | null> {
  const id = typeof token?.id === "string" ? token.id : null;
  if (!token || !id) return null;
  const u = await lerUsuario(id, typeof token?.empresaId === "string" ? token.empresaId : null, tecnicoDoToken(token));
  return u === null ? null : motivoDoEncerramento(u, token);
}

/** Cookies da sessão do painel (com prefixo seguro e em pedaços). Não toca no cookie do portal. */
export { COOKIE_SESSAO } from "@/lib/acesso/cookie-sessao";
