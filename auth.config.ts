import type { NextAuthConfig } from "next-auth";
import { SESSAO_LONGA_SEG, sessaoCurtaVencida } from "@/lib/acesso/sessao";
import { comMarcaSomenteLeitura, type Permissoes } from "@/lib/permissoes";

/**
 * Configuração base do Auth.js, segura para o Edge (middleware).
 * NÃO importa provider, bcrypt nem Prisma — só o que o middleware precisa para
 * ler/verificar o JWT da sessão. O provider Credentials (com bcrypt/Prisma) é
 * adicionado apenas no runtime Node em lib/auth.ts.
 */
export const authConfig = {
  trustHost: true,
  // 30 dias renovados a cada uso (o padrão de sempre). Sem "Manter conectado" o próprio token
  // vence 1 dia depois do login — conferido no callback jwt abaixo, que também roda no middleware.
  session: { strategy: "jwt", maxAge: SESSAO_LONGA_SEG },
  pages: {
    signIn: "/login",
    error: "/login",
  },
  providers: [], // adicionados em lib/auth.ts (runtime Node)
  callbacks: {
    jwt({ token, user, trigger, session }) {
      if (user) {
        token.id = user.id;
        token.empresaId = (user as any).empresaId;
        token.empresaNome = (user as any).empresaNome;
        token.role = (user as any).role;
        token.permissoes = (user as any).permissoes;
        token.perfilNome = (user as any).perfilNome;
        token.lembrar = (user as any).lembrar !== false; // "Manter conectado"
        token.loginEm = Date.now();
        token.fs = (user as any).fs; // impressão da senha: trocou a senha, as outras sessões caem (lib/sessao-ativa)
        token.tecnicoId = (user as any).tecnicoId ?? null; // técnico ligado ao usuário (modo técnico: lib/tecnico/modo)
        token.sa = (user as any).sessaoAtiva ?? null; // nonce do dispositivo ("apenas um dispositivo ativo")
        token.trocarSenha = (user as any).trocarSenha === true; // senha definida por outra pessoa: só a troca abre
        token.ativarDoisFatores = (user as any).ativarDoisFatores === true; // o perfil exige o 2FA: só a ativação abre
        token.somenteLeitura = (user as any).somenteLeitura === true; // perfil Contador: nada grava (lib/acesso/somente-leitura)
        token.contaEncerrando = (user as any).contaEncerrando === true; // conta em encerramento: só o administrador, sem gravar (lib/encerramento/bloqueio)
        token.assinaturaBloqueada = (user as any).assinaturaBloqueada === true; // assinatura em atraso depois da carência (lib/assinatura/bloqueio)
        token.assinaturaCancelada = (user as any).assinaturaCancelada === true; // bloqueada por ter cancelado
      }
      if (sessaoCurtaVencida(token)) return null; // sem "Manter conectado": 1 dia desde o login
      // Atualização disparada por update() no client (perfil: nome/e-mail).
      // O avatar NÃO trafega no JWT (base64 estouraria o cookie) — vem do banco.
      if (trigger === "update" && session) {
        if (typeof (session as any).name === "string") token.name = (session as any).name;
        if (typeof (session as any).email === "string") token.email = (session as any).email;
      }
      return token;
    },
    session({ session, token }) {
      session.user.id = token.id as string;
      (session.user as any).empresaId = token.empresaId;
      (session.user as any).empresaNome = token.empresaNome;
      (session.user as any).role = token.role;
      // Assinatura em atraso depois da carência: as permissões levam a marca de somente leitura e `pode()` nega toda
      // ação que não seja ver, administrador incluído, em todas as telas (o middleware recusa as gravações também)
      (session.user as any).permissoes = token.assinaturaBloqueada === true ? comMarcaSomenteLeitura(token.permissoes as Permissoes) : token.permissoes ?? {};
      (session.user as any).perfilNome = token.perfilNome ?? null;
      (session.user as any).tecnicoId = token.tecnicoId ?? null;
      // O cookie desta requisição trazia um acesso diferente do cadastro (lib/acesso/acesso-atual):
      // o layout pede ao navegador que regrave o cookie (components/acesso/sincronizar-acesso)
      (session.user as any).entrouEm = typeof token.loginEm === "number" ? token.loginEm : null;
      (session.user as any).acessoMudou = token.acessoMudou === true;
      // Troca de senha no 1º acesso pendente: o middleware só deixa abrir a tela de troca
      (session.user as any).trocarSenha = token.trocarSenha === true;
      // O perfil exige a verificação em duas etapas e a pessoa ainda não ligou: o middleware só deixa abrir a ativação
      (session.user as any).ativarDoisFatores = token.ativarDoisFatores === true;
      // Perfil somente leitura (o Contador): o middleware recusa as gravações; as telas escondem os botões de alterar
      (session.user as any).somenteLeitura = token.somenteLeitura === true;
      // Conta em encerramento: o middleware recusa as gravações, menos reativar, exportar e a própria conta
      (session.user as any).contaEncerrando = token.contaEncerrando === true;
      // Assinatura do Frivo em atraso depois da carência: o middleware recusa as gravações (menos a conta e a assinatura)
      (session.user as any).assinaturaBloqueada = token.assinaturaBloqueada === true;
      (session.user as any).assinaturaCancelada = token.assinaturaCancelada === true;
      return session;
    },
  },
} satisfies NextAuthConfig;
