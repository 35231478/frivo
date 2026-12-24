import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { portalLoginSchema } from "@/lib/validations";
import { apagarTentativas, conferirBloqueio, HASH_FICTICIO, ipDaRequisicao, limparTentativas, registrarTentativa } from "@/lib/acesso/limite";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { impressaoDaSenha } from "@/lib/acesso/impressao-senha";
import { conferirTokenPortal } from "@/lib/sessao-portal";
import { escopoDoCadastro, permissoesDoPapel, type PapelPortal } from "@/lib/portal/escopo-local";
import { COOKIE_PORTAL, SESSAO_PORTAL_SEG, atributosCookiePortal } from "@/lib/portal/sessao-cookie-portal";
import { aoSair, encerrarSessaoDoContato } from "@/lib/acesso/sair";
import { lembrarEmpresaDoPortal } from "@/lib/portal/empresa-lembrada";
import { randomUUID } from "crypto";

/** Muitas senhas erradas: o formulário recebe o código (com os minutos que faltam), não o motivo. */
class AcessoBloqueado extends CredentialsSignin {
  constructor(minutos: number) {
    super();
    this.code = `bloqueado-${minutos}`;
  }
}

/** A empresa bloqueou o acesso (#607, item e). Só chega aqui quem acertou a senha: não revela quem existe. */
class BloqueadoPelaEmpresa extends CredentialsSignin {
  constructor() {
    super();
    this.code = "bloqueado-pela-empresa";
  }
}

/**
 * Instância NextAuth SEPARADA para o Portal do Cliente.
 * Usa um cookie próprio (frivo.portal-session) para não conflitar com a
 * sessão interna (lib/auth.ts). Autentica os CONTATOS do cliente.
 */
export const {
  handlers: portalHandlers,
  signIn: portalSignIn,
  signOut: portalSignOut,
  auth: portalAuth,
} = NextAuth({
  // SEG-15: 7 dias sem uso derrubam a sessão (cada visita renova); 30 dias desde o login, no máximo (lib/sessao-portal)
  session: { strategy: "jwt", maxAge: SESSAO_PORTAL_SEG },
  // SEG-15: o "Sair" encerra ESTE login no servidor; o token que tenha ficado em outro lugar não vale mais (lib/acesso/sair)
  events: {
    signOut: aoSair(encerrarSessaoDoContato),
    // Varredura 23/12: a entrada deste aparelho passa a mostrar a marca da empresa (lib/portal/empresa-lembrada)
    signIn: async ({ user }) => { await lembrarEmpresaDoPortal((user as { empresaId?: unknown }).empresaId); },
  },
  secret: process.env.NEXTAUTH_SECRET ?? process.env.AUTH_SECRET,
  basePath: "/api/portal-auth",
  pages: { signIn: "/portal/login", error: "/portal/login" },
  cookies: {
    // Nome e atributos num lugar só (lib/portal/sessao-cookie-portal): quem regrava ou apaga usa os mesmos
    sessionToken: { name: COOKIE_PORTAL, options: atributosCookiePortal(COOKIE_PORTAL) },
  },
  providers: [
    Credentials({
      async authorize(credentials, request) {
        const parsed = portalLoginSchema.safeParse(credentials);
        if (!parsed.success) return null;
        const email = parsed.data.email.trim();
        const { senha } = parsed.data;

        // Anti força bruta: mesmo limite do login interno, contando por e-mail e por IP
        const alvos = { email, ip: ipDaRequisicao(request?.headers) };
        const bloqueio = await conferirBloqueio("PORTAL_LOGIN", alvos);
        if (bloqueio.bloqueado) throw new AcessoBloqueado(bloqueio.minutos);
        // Conta a tentativa ANTES do bcrypt (requisições paralelas não furam o limite — S6)
        const registros = await registrarTentativa("PORTAL_LOGIN", alvos);

        const contato = await prisma.contatoCliente.findFirst({
          where: {
            email: { equals: email, mode: "insensitive" },
            ativo: true,
            senha: { not: null },
            // Caçada PC3-2: empresa desativada não entra (antes passava, gravava o último acesso e a sessão caía
            // sem aviso na leitura seguinte; e o mesmo e-mail noutra empresa ativa podia nem conseguir entrar)
            cliente: { ativo: true, portalAtivo: true, empresa: { ativo: true } },
          },
          include: {
            cliente: { select: { id: true, nome: true, nomeFantasia: true, empresaId: true } },
            locaisPortal: { select: { unidadeId: true, padrao: true }, orderBy: { criadoEm: "asc" } },
          },
        });

        // E-mail sem acesso também passa pelo bcrypt: o tempo de resposta não revela quem existe
        const ok = await bcrypt.compare(senha, contato?.senha ?? HASH_FICTICIO);
        if (!contato || !contato.senha || !ok) {
          return null;
        }
        await limparTentativas("PORTAL_LOGIN", alvos);
        await apagarTentativas(registros);
        if (contato.acessoBloqueadoEm) throw new BloqueadoPelaEmpresa();

        await prisma.contatoCliente.update({
          where: { id: contato.id },
          data: { ultimoAcesso: new Date() },
        });

        const escopo = escopoDoCadastro(contato);
        return {
          id: contato.id,
          email: contato.email ?? email,
          name: contato.nome,
          clienteId: contato.clienteId,
          clienteNome: nomeExibido(contato.cliente),
          empresaId: contato.cliente.empresaId,
          permissoes: permissoesDoPapel(escopo.papel, (contato.permissoes as Record<string, boolean> | null) ?? {}),
          papel: escopo.papel,
          locais: escopo.locais,
          localPadrao: escopo.localPadrao,
          fs: impressaoDaSenha(contato.senha),
          // Senha vinda da equipe e ainda não trocada: o portal só abre a tela de troca
          trocarSenha: contato.trocarSenha === true,
        } as any;
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = (user as any).id;
        token.clienteId = (user as any).clienteId;
        token.clienteNome = (user as any).clienteNome;
        token.empresaId = (user as any).empresaId;
        token.permissoes = (user as any).permissoes;
        token.fs = (user as any).fs;
        token.trocarSenha = (user as any).trocarSenha === true;
        token.papel = (user as any).papel ?? null;
        token.locais = (user as any).locais ?? [];
        token.localPadrao = (user as any).localPadrao ?? null;
        // SEG-15: o código deste login (o "Sair" o encerra no servidor) e quando ele começou (30 dias no máximo)
        token.sid = randomUUID();
        token.inicio = Date.now();
      }
      // Revogar acesso, inativar contato/cliente, desligar o portal ou trocar a senha
      // derrubam a sessão na leitura seguinte; permissões são relidas do banco.
      return conferirTokenPortal(token, !!user);
    },
    session({ session, token }) {
      (session.user as any).id = token.id;
      (session.user as any).clienteId = token.clienteId;
      (session.user as any).clienteNome = token.clienteNome;
      (session.user as any).empresaId = token.empresaId;
      (session.user as any).permissoes = token.permissoes;
      (session.user as any).trocarSenha = token.trocarSenha === true;
      (session.user as any).papel = token.papel ?? null;
      (session.user as any).locais = Array.isArray(token.locais) ? token.locais : [];
      (session.user as any).localPadrao = token.localPadrao ?? null;
      return session;
    },
  },
});

export interface PortalSession {
  user: {
    id: string;
    name?: string | null;
    email?: string | null;
    clienteId: string;
    clienteNome: string;
    empresaId: string;
    permissoes: Record<string, boolean>;
    /** A senha veio da equipe e ainda não foi trocada (só a tela de troca abre) */
    trocarSenha?: boolean;
    /** Acessos por local (#607): vazio = todos os locais (como sempre foi); "LOCAL" = só `locais` (lib/portal/escopo-local) */
    papel?: PapelPortal | null;
    locais?: string[];
    /** O local que já vem marcado ao abrir um chamado (Usuário de local) */
    localPadrao?: string | null;
  };
}

/**
 * Lê a sessão do portal de forma tipada. Com a troca de senha pendente, é como se não houvesse sessão:
 * nenhuma página, API, chamado pelo QR ou confirmação de aceite funciona com a senha que a empresa gerou.
 * `comTroca`: a sessão COMO ESTÁ, inclusive com a troca pendente — só o login, a tela de troca, a rota da
 * troca e o guarda das páginas usam (são eles que decidem para onde a pessoa vai).
 */
export async function getPortalSession(op: { comTroca?: boolean } = {}): Promise<PortalSession | null> {
  const s = ((await portalAuth()) as unknown as PortalSession) ?? null;
  return !op.comTroca && s?.user?.trocarSenha ? null : s;
}

export function temPermissao(sessao: PortalSession | null, chave: string): boolean {
  return !!sessao?.user?.permissoes?.[chave];
}
