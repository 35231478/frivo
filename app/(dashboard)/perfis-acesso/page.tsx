import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { CADASTROS } from "@/lib/cadastros/registro";
import { pode, type Permissoes } from "@/lib/permissoes";
import { ShieldCheck } from "lucide-react";
import { PerfisAcessoTela } from "@/components/cadastros/telas/perfis-acesso";

export const metadata: Metadata = { title: "Perfis de acesso" };

/**
 * Equipes › Perfis de acesso: a lista em página inteira, como os Grupos de permissões do Field (q04). É a mesma tela
 * da gaveta de Configurações › Pessoas e acesso (o cadastro e as travas são os mesmos, em lib/cadastros).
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
    <div className="space-y-4" data-pagina-perfis-acesso>
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <div className="p-2 bg-surface-alt rounded-lg hidden sm:block"><ShieldCheck className="w-5 h-5 text-ink-muted" aria-hidden /></div>
        <h1 className="page-title">Perfis de acesso</h1>
      </div>
      <div className="bg-white rounded-card border border-surface-border p-4 sm:p-6">
        <PerfisAcessoTela />
      </div>
    </div>
  );
}
