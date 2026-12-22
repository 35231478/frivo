"use client";

import { createContext, useContext, useMemo } from "react";
import { pode as podeRaw, type Acao, type Permissoes } from "@/lib/permissoes";

interface PermissoesCtx {
  admin: boolean;
  role?: string;
  /** Quem está logado e em qual empresa (os filtros lembrados das listas separam por estes dois) */
  usuarioId?: string;
  empresaId?: string;
  permissoes?: Permissoes;
  pode: (modulo: string, acao?: Acao) => boolean;
  /**
   * A permissão como o perfil diz, sem a regra do somente leitura: para o que só LÊ, mas fica atrás de uma ação que
   * também grava (ex.: o gráfico de despesas, atrás do fluxo de caixa)
   */
  podeVer: (modulo: string, acao?: Acao) => boolean;
  /**
   * Acesso e contador, PR 3: SOMENTE LEITURA (o perfil Contador). As permissões que abrem as telas do financeiro abrem
   * também as gravações; com esta marca as telas escondem os botões de alterar (o servidor recusa de qualquer jeito:
   * lib/acesso/somente-leitura).
   */
  somenteLeitura: boolean;
}

const PermissoesContext = createContext<PermissoesCtx>({ admin: false, pode: () => false, podeVer: () => false, somenteLeitura: false });

/**
 * Provider de permissões alimentado pela sessão do servidor (montado no layout do
 * dashboard). Evita depender de SessionProvider/useSession.
 */
export function PermissoesProvider({
  role,
  permissoes,
  usuarioId,
  empresaId,
  somenteLeitura = false,
  children,
}: {
  role?: string;
  permissoes?: Permissoes;
  usuarioId?: string;
  empresaId?: string;
  somenteLeitura?: boolean;
  children: React.ReactNode;
}) {
  const value = useMemo<PermissoesCtx>(
    () => ({
      admin: role === "ADMIN",
      role,
      permissoes,
      usuarioId,
      empresaId,
      // Somente leitura (o contador): na tela, as ações que GRAVAM (contas a receber, fluxo de caixa, fiscal…) respondem
      // "não" e os botões delas somem — é a mesma regra dos botões de sempre ("o botão segue a permissão do POST": aqui o
      // servidor recusa todo POST). Ver continua como o perfil diz.
      pode: (modulo: string, acao: Acao = "visualizar") => (!somenteLeitura || acao === "visualizar") && podeRaw(permissoes, modulo, acao, role),
      podeVer: (modulo: string, acao: Acao = "visualizar") => podeRaw(permissoes, modulo, acao, role),
      somenteLeitura,
    }),
    [role, permissoes, usuarioId, empresaId, somenteLeitura],
  );
  return <PermissoesContext.Provider value={value}>{children}</PermissoesContext.Provider>;
}

/** Hook para ocultar botões/menus conforme a permissão do usuário logado. */
export function usePermissoes() {
  return useContext(PermissoesContext);
}
