import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requirePortalSession } from "@/lib/portal-server";
import { podeGerirPessoas, pessoasDoCliente } from "@/lib/portal/pessoas-server";
import { PortalTitulo } from "@/components/portal/portal-ui";
import { PessoasPortal } from "@/components/portal/pessoas-portal";

export const metadata: Metadata = { title: "Portal — Pessoas" };
export const dynamic = "force-dynamic";

/**
 * Pessoas no portal (#607, item c): o Administrador do cliente convida, reenvia o convite, inativa e troca os locais dos
 * Usuários de local. Só com a autogestão ligada pela empresa na ficha do cliente; sem ela, a página volta ao início.
 */
export default async function PessoasPage() {
  const sessao = await requirePortalSession();
  if (!(await podeGerirPessoas(sessao.user))) redirect("/portal/dashboard");
  const { pessoas, outros, locais, limite } = await pessoasDoCliente(sessao.user);
  return (
    <div className="space-y-6 max-w-4xl">
      <PortalTitulo
        titulo="Pessoas"
        dica="Quem cuida de um local entra no portal e vê só o que é desse local: chamados, visitas, equipamentos e documentos. O financeiro fica só com o Administrador."
      />
      <PessoasPortal
        inicial={JSON.parse(JSON.stringify(pessoas))}
        outros={outros}
        locais={locais}
        limite={limite ? { limite: limite.limite, usados: limite.usados } : null}
        quemConvida={sessao.user.name ?? "O Administrador"}
        clienteNome={sessao.user.clienteNome}
      />
    </div>
  );
}
