import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { requirePortalSession } from "@/lib/portal-server";
import { PortalSecao, PortalTitulo } from "@/components/portal/portal-ui";
import { PerfilDadosForm } from "@/components/portal/perfil-dados-form";
import { PerfilSenhaForm } from "@/components/portal/perfil-senha-form";
import { textoDoPapel } from "@/lib/portal/limite-acessos";
import { escopoDoCadastro } from "@/lib/portal/escopo-local";
import { SECAO_ACESSO, SECAO_AVISOS, SECAO_DADOS, SECAO_SENHA, TITULO_PERFIL } from "@/lib/portal/perfil";
import { formatarTelefone } from "@/lib/utils";
import { PerfilAvisos } from "@/components/portal/perfil-avisos";
import { gruposDaPessoa } from "@/lib/mensagens/parar";
import { assuntosParados } from "@/lib/mensagens/parar-server";

export const metadata: Metadata = { title: "Portal · Minha conta" };
export const dynamic = "force-dynamic";

/**
 * PC2-15, Minha conta: os dados do próprio contato, o acesso (papel e locais, só para ver) e a troca de senha.
 * Todo contato com acesso entra (não depende de permissão): é a conta dele.
 */
export default async function PortalPerfil() {
  const { user } = await requirePortalSession();
  const contato = await prisma.contatoCliente.findFirst({
    where: { id: user.id, empresaId: user.empresaId, clienteId: user.clienteId },
    select: {
      nome: true, cargo: true, telefone: true, whatsapp: true, email: true, papelPortal: true, cliente: { select: { comprasEmail: true, emailsCopia: true } },
      locaisPortal: { select: { padrao: true, unidade: { select: { nome: true } } }, orderBy: { criadoEm: "asc" } },
    },
  });
  if (!contato) return null;
  const parados = contato.email ? (await assuntosParados(user.empresaId, [contato.email])).map((a) => a.grupo) : null;
  const acesso = textoDoPapel(escopoDoCadastro({ papelPortal: contato.papelPortal }).papel, contato.locaisPortal.map((l) => ({ nome: l.unidade.nome, padrao: l.padrao })));

  return (
    <div className="space-y-6" data-portal-perfil>
      <PortalTitulo titulo={TITULO_PERFIL} />
      <PortalSecao titulo={SECAO_DADOS} data-perfil-secao="dados">
        <PerfilDadosForm inicial={{
          nome: contato.nome, cargo: contato.cargo ?? "", email: contato.email ?? "",
          telefone: contato.telefone ? formatarTelefone(contato.telefone) : "", whatsapp: contato.whatsapp ? formatarTelefone(contato.whatsapp) : "",
        }} />
      </PortalSecao>
      <PortalSecao titulo={SECAO_ACESSO} data-perfil-secao="acesso">
        <dl className="grid gap-3 sm:grid-cols-2 text-sm">
          <div className="min-w-0"><dt className="text-xs text-ink-muted">Cliente</dt><dd className="text-ink" data-perfil-cliente>{user.clienteNome}</dd></div>
          <div><dt className="text-xs text-ink-muted">Acesso</dt><dd className="text-ink" data-perfil-papel>{acesso}</dd></div>
        </dl>
      </PortalSecao>
      {parados && (
        <PortalSecao titulo={SECAO_AVISOS} data-perfil-secao="avisos">
          <PerfilAvisos parados={parados} grupos={gruposDaPessoa({ papelPortal: contato.papelPortal, email: contato.email, comprasEmail: contato.cliente.comprasEmail, copias: contato.cliente.emailsCopia, parados })} />
        </PortalSecao>
      )}
      <PortalSecao titulo={SECAO_SENHA} data-perfil-secao="senha">
        <PerfilSenhaForm />
      </PortalSecao>
    </div>
  );
}
