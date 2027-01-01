import "@/lib/forms/zod-ptbr";
import NextAuth, { CredentialsSignin } from "next-auth";
import { lembrarNoLogin } from "@/lib/acesso/sessao";
import { emModoTecnico } from "@/lib/tecnico/modo";
import Credentials from "next-auth/providers/credentials";
import { randomUUID } from "crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { loginSchema } from "@/lib/validations";
import { authConfig } from "@/auth.config";
import { permissoesDoUsuario } from "@/lib/permissoes";
import { entraNoEncerramento } from "@/lib/encerramento/acesso-server";
import { acessoAtual } from "@/lib/acesso/acesso-atual";
import { conferirTokenAtivo } from "@/lib/sessao-ativa";
import { apagarTentativas, conferirBloqueio, HASH_FICTICIO, ipDaRequisicao, limparTentativas, registrarTentativa } from "@/lib/acesso/limite";
import { impressaoDaSenha } from "@/lib/acesso/impressao-senha";
import { tecnicoDoUsuario } from "@/lib/tecnico/escopo";
import { loginDoAppSemColaborador } from "@/lib/acesso/colaborador-da-sessao";
import { aoSair, encerrarSessaoDoUsuario } from "@/lib/acesso/sair";
import { conferirSegundoFator, exigeSegundoFator } from "@/lib/acesso/dois-fatores";
import { precisaAtivarDoisFatores } from "@/lib/acesso/dois-fatores-obrigatorio";
import { ASSINATURA_DA_SESSAO, assinaturaBloqueadaDe, assinaturaCanceladaDe } from "@/lib/assinatura/acesso-sessao";
import { sessaoDoServidor } from "@/lib/acesso/identidade-servidor";

/**
 * Verificação em duas etapas (lib/acesso/dois-fatores): a senha está certa e falta o código do aplicativo. O formulário
 * mostra o campo do código e manda de novo, com ele. Não conta como tentativa errada.
 */
class DoisFatoresNecessario extends CredentialsSignin {
  code = "2fa";
}

/** O código do aplicativo (ou de recuperação) não confere: conta como tentativa errada, como a senha errada. */
class DoisFatoresInvalido extends CredentialsSignin {
  code = "2fa-invalido";
}

/** Muitas senhas erradas: o formulário recebe o código (com os minutos que faltam), não o motivo. */
class AcessoBloqueado extends CredentialsSignin {
  constructor(minutos: number) {
    super();
    this.code = `bloqueado-${minutos}`;
  }
}

const nextAuth = NextAuth({
  ...authConfig,
  callbacks: {
    ...authConfig.callbacks,
    // Só no runtime Node (o middleware Edge usa o authConfig puro): usuário ou empresa
    // inativados perdem a sessão na requisição seguinte, sem esperar o token expirar.
    async jwt(params) {
      const token = authConfig.callbacks.jwt(params);
      return conferirTokenAtivo(token, !!params.user);
    },
  },
  // SEG-15: o "Sair" (escritório e app do colaborador) também encerra ESTE login no servidor: o token que tenha
  // ficado em outro lugar deixa de valer na hora (lib/acesso/sair). Os outros aparelhos da pessoa continuam.
  events: { signOut: aoSair(encerrarSessaoDoUsuario) },
  providers: [
    Credentials({
      async authorize(credentials, request) {
        const parsed = loginSchema.safeParse(credentials);
        if (!parsed.success) return null;

        const { email, senha } = parsed.data;
        // "Manter conectado": o formulário manda "true"/"false"; sem o campo, como sempre foi (30 dias)
        const lembrar = (credentials as Record<string, unknown>)?.lembrar !== "false";
        const alvos = { email, ip: ipDaRequisicao(request?.headers) };

        // Conta a tentativa ANTES de conferir o limite e o bcrypt: N requisições em paralelo não furam o limite (S6).
        // (Conferir antes de contar deixava as N passarem pela conferência ao mesmo tempo.)
        // Senha certa apaga os registros desta requisição (sucesso não conta contra o IP).
        const registros = await registrarTentativa("LOGIN", alvos);
        const bloqueio = await conferirBloqueio("LOGIN", alvos, new Date(), { contandoEsta: true });
        if (bloqueio.bloqueado) {
          await apagarTentativas(registros);
          throw new AcessoBloqueado(bloqueio.minutos);
        }

        const usuario = await prisma.usuario.findFirst({
          where: { email, ativo: true },
          include: {
            empresa: { select: { id: true, nomeFantasia: true, plano: true, ativo: true, assinaturaFrivo: ASSINATURA_DA_SESSAO } },
            perfilAcesso: { select: { nome: true, permissoes: true, ativo: true, tipo: true, exigirDoisFatores: true } },
          },
        });

        const senhaCorreta = await bcrypt.compare(senha, usuario?.senha ?? HASH_FICTICIO);
        if (!usuario || !senhaCorreta) return null;
        // Empresa inativa: ninguém entra, menos o administrador da conta em encerramento, em somente leitura (lib/encerramento)
        const contaEncerrando = await entraNoEncerramento({ role: usuario.role, empresaId: usuario.empresaId, empresaAtiva: usuario.empresa.ativo });
        if (!usuario.empresa.ativo && !contaEncerrando) return null;
        // Técnico ligado a este usuário (mesmo e-mail): liga o modo técnico para o técnico puro
        const tecnico = await tecnicoDoUsuario(usuario.empresaId, usuario.email);
        // SEG-01: o login do app de um colaborador demitido ou inativado não entra (mesma resposta da senha errada,
        // antes de mexer no cadastro: nem o último acesso nem o aparelho ativo mudam)
        if (loginDoAppSemColaborador(usuario.role, tecnico)) return null;
        // 2FA ligado: a senha sozinha não entra. Sem o código, o formulário pede (e esta tentativa não conta);
        // com o código errado, conta como a senha errada (o limite de tentativas vale para os dois).
        if (exigeSegundoFator(usuario)) {
          const codigo = String((credentials as Record<string, unknown>)?.codigo ?? "").trim();
          if (!codigo) {
            await apagarTentativas(registros);
            throw new DoisFatoresNecessario();
          }
          if (!(await conferirSegundoFator(usuario, codigo))) throw new DoisFatoresInvalido();
        }
        await limparTentativas("LOGIN", alvos);
        await apagarTentativas(registros);

        // Nonce do dispositivo ativo: regravado a cada login. Com "apenas um dispositivo ativo" ligado
        // na empresa, o aparelho anterior (nonce velho) cai na leitura seguinte (lib/sessao-ativa).
        const sessaoAtiva = randomUUID();
        await prisma.usuario.update({
          where: { id: usuario.id },
          data: { ultimoAcesso: new Date(), sessaoAtiva },
        });

        // ADMIN = acesso total; perfil ativo = permissões do perfil; sem perfil = só o dashboard.
        const permissoes = permissoesDoUsuario(usuario);

        return {
          id: usuario.id,
          email: usuario.email,
          name: usuario.nome,
          empresaId: usuario.empresaId,
          empresaNome: usuario.empresa.nomeFantasia ?? "",
          role: usuario.role,
          permissoes,
          perfilNome: usuario.perfilAcesso?.ativo === false ? null : usuario.perfilAcesso?.nome ?? null,
          // D2: no app do técnico, a sessão vale 30 dias mesmo sem "Manter conectado"
          lembrar: lembrarNoLogin(lembrar, emModoTecnico({ role: usuario.role, permissoes, tecnicoId: tecnico?.id ?? null })),
          fs: impressaoDaSenha(usuario.senha),
          tecnicoId: tecnico?.id ?? null,
          sessaoAtiva,
          // Senha definida por outra pessoa (1º admin, acesso ao app): só a tela de troca abre até trocar
          trocarSenha: usuario.trocarSenha === true,
          // O perfil exige a verificação em duas etapas e ela não está ligada: só a tela de ativação abre até ligar
          ativarDoisFatores: precisaAtivarDoisFatores(usuario),
          // Perfil somente leitura (o Contador): o middleware recusa as gravações (lib/acesso/somente-leitura)
          somenteLeitura: acessoAtual(usuario).somenteLeitura,
          contaEncerrando,
          // Assinatura do Frivo em atraso depois da carência: entra, mas só consulta (lib/assinatura/bloqueio)
          assinaturaBloqueada: assinaturaBloqueadaDe(usuario.empresa.assinaturaFrivo),
          assinaturaCancelada: assinaturaCanceladaDe(usuario.empresa.assinaturaFrivo),
        };
      },
    }),
  ],
});

export const { handlers, signIn, signOut } = nextAuth;

/**
 * A sessão de quem pede. No navegador é sempre a do cookie. Só o pedido que o próprio servidor abriu em nome de um
 * usuário conferido no banco (lib/acesso/identidade-servidor, usado pelo comando do WhatsApp) responde por ele.
 */
export const auth = ((...args: unknown[]) => {
  const doServidor = args.length ? null : sessaoDoServidor();
  return doServidor ? Promise.resolve(doServidor) : (nextAuth.auth as (...a: unknown[]) => unknown)(...args);
}) as typeof nextAuth.auth;
