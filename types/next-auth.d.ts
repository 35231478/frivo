import "next-auth";
import type { Role } from "@prisma/client";
import type { Permissoes } from "@/lib/permissoes";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      name?: string | null;
      email?: string | null;
      image?: string | null;
      empresaId: string;
      empresaNome: string;
      role: Role;
      permissoes: Permissoes;
      perfilNome?: string | null;
      /** Técnico ligado ao usuário (mesmo e-mail), gravado no login */
      tecnicoId?: string | null;
      /** O cookie desta requisição trazia papel/permissões diferentes do cadastro atual */
      acessoMudou?: boolean;
      /** Quando este login entrou (ms): o app do técnico sem contato há 7 dias pede um login mais novo */
      entrouEm?: number | null;
      /** Senha definida por outra pessoa: só a tela de troca abre até trocar (lib/acesso/troca-obrigatoria) */
      trocarSenha?: boolean;
      /** O perfil exige o 2FA e a pessoa não ligou: só a tela de ativação abre (lib/acesso/dois-fatores-obrigatorio) */
      ativarDoisFatores?: boolean;
      /** Perfil somente leitura (o Contador): nada grava (lib/acesso/somente-leitura) */
      somenteLeitura?: boolean;
      /** Conta da empresa em encerramento: só o administrador entra, sem gravar (lib/encerramento/bloqueio) */
      contaEncerrando?: boolean;
      /** Assinatura do Frivo em atraso depois da carência: nada grava, menos a conta e a assinatura (lib/assinatura/bloqueio) */
      assinaturaBloqueada?: boolean;
      /** Bloqueada por ter cancelado (a recusa diz "cancelada") */
      assinaturaCancelada?: boolean;
    };
  }

  interface User {
    id: string;
    name?: string | null;
    email?: string | null;
    image?: string | null;
    empresaId: string;
    empresaNome: string;
    role: Role;
    permissoes?: Permissoes;
    perfilNome?: string | null;
    /** "Manter conectado" marcado no login */
    lembrar?: boolean;
    /** Impressão da senha no login (lib/acesso/impressao-senha) */
    fs?: string;
    tecnicoId?: string | null;
    /** Nonce do dispositivo ativo ("apenas um dispositivo ativo"): novo login desconecta o anterior */
    sessaoAtiva?: string | null;
    /** Senha definida por outra pessoa e ainda não trocada (usuarios.trocar_senha) */
    trocarSenha?: boolean;
    /** O perfil exige o 2FA e a pessoa ainda não ligou */
    ativarDoisFatores?: boolean;
    /** Perfil somente leitura (o Contador) */
    somenteLeitura?: boolean;
    /** Conta da empresa em encerramento: só o administrador entra, sem gravar (lib/encerramento/bloqueio) */
    contaEncerrando?: boolean;
    /** Assinatura do Frivo em atraso depois da carência */
    assinaturaBloqueada?: boolean;
    assinaturaCancelada?: boolean;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    empresaId: string;
    empresaNome: string;
    role: Role;
    permissoes?: Permissoes;
    perfilNome?: string | null;
    /** "Manter conectado": false = sessão de 1 dia desde `loginEm` (ms) */
    lembrar?: boolean;
    loginEm?: number;
    /** Impressão da senha no login: senha trocada depois → sessão encerrada */
    fs?: string;
    /** Técnico ligado ao usuário (modo técnico) */
    tecnicoId?: string | null;
    /** Nonce do dispositivo ("apenas um dispositivo ativo"): não bate com o do banco → sessão encerrada */
    sa?: string | null;
    /** Troca de senha pendente (lib/acesso/troca-obrigatoria) */
    trocarSenha?: boolean;
    /** 2FA exigido pelo perfil e ainda não ligado (lib/acesso/dois-fatores-obrigatorio) */
    ativarDoisFatores?: boolean;
    /** Perfil somente leitura (o Contador): o middleware recusa as gravações (lib/acesso/somente-leitura) */
    somenteLeitura?: boolean;
    /** Conta da empresa em encerramento: só o administrador entra, sem gravar (lib/encerramento/bloqueio) */
    contaEncerrando?: boolean;
    /** Assinatura do Frivo em atraso depois da carência (lib/assinatura/bloqueio) */
    assinaturaBloqueada?: boolean;
    assinaturaCancelada?: boolean;
    /** Só no PORTAL do cliente: o papel e os locais do contato (lib/portal/escopo-local) */
    papel?: "ADMINISTRADOR" | "LOCAL" | null;
    locais?: string[];
    localPadrao?: string | null;
    /** Só no PORTAL (SEG-15): o código deste login (o "Sair" o encerra no servidor) e quando ele começou (ms; 30 dias no máximo) */
    sid?: string;
    inicio?: number;
  }
}
