import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { CADASTROS } from "@/lib/cadastros/registro";
import { pode, type Permissoes } from "@/lib/permissoes";
import { PerfisAcessoTela } from "@/components/cadastros/telas/perfis-acesso";

export const metadata: Metadata = { title: "Perfis de acesso" };

/**
 * Equipes › Perfis de acesso: a lista em página inteira, como os Grupos de permissões do Field (q04). É a mesma tela
 * da gaveta de Configurações › Usuários e acesso (o cadastro e as travas são os mesmos, em lib/cadastros).
 *
 * Entra quem pode listar o cadastro (Configurações › Visualizar ou Equipes › Gerenciar, a regra do registro); o
 * portão do middleware não conhece este endereço, então a página confere sozinha.
 */
export default async function PerfisAcessoPage() {
  const session = await auth();
  const u = session?.user;
  if (!u) redirect("/login");
  const req = CADASTROS["perfis-acesso"].permissoes.listar ?? [];
  if (req.length && !req.some(([m, a]) => pode(u.permissoes as Permissoes, m, a, u.role))) redirect("/sem-permissao");
  return (
    <div data-pagina-perfis-acesso>
      <PerfisAcessoTela titulo="Perfis de acesso" />
    </div>
  );
}
