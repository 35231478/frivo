import type { Metadata } from "next";
import { Suspense } from "react";
import { PortalEntrada } from "@/components/portal/portal-entrada";
import { PortalDefinirSenhaForm } from "@/components/portal/portal-definir-senha-form";
import { MENSAGEM_ERRO_TOKEN_PORTAL, verificarTokenPortal } from "@/lib/portal/recuperacao";
import { prisma } from "@/lib/prisma";
import { metadataDaEmpresa } from "@/lib/publico/previa-server";
import { marcaDaEntrada } from "@/lib/portal/empresa-da-entrada";

export const dynamic = "force-dynamic";

const empresaDoContato = async (id: string) =>
  (await prisma.contatoCliente.findUnique({ where: { id }, select: { empresaId: true } }))?.empresaId ?? null;

/** G5: o link do convite (e o de nova senha) mostra na prévia a empresa que convidou, nunca o Frivo */
export async function generateMetadata(props: { searchParams?: Promise<Record<string, string | string[] | undefined>> }): Promise<Metadata> {
  const token = (await props?.searchParams)?.token;
  const v = typeof token === "string" && token ? await verificarTokenPortal(token) : null;
  const empresaId = v?.ok ? await empresaDoContato(v.contato.id) : null;
  const titulo = v?.ok && v.convite ? "Convite para o portal do cliente" : "Portal do cliente · Criar senha";
  return metadataDaEmpresa(empresaId, { titulo, detalhe: v?.ok && v.convite ? "Crie a senha de acesso" : null });
}

/**
 * UX-5 (Y13): destino do link do e-mail de "Esqueci minha senha" do portal.
 * PC-21: o link é conferido ao abrir. Vencido, usado ou inválido, a pessoa sabe na hora (e não depois de digitar as
 * duas senhas). A conferência não conta tentativa: só o envio da senha conta (a rota da API).
 */
export default async function PortalDefinirSenhaPage(props: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const token = (await props?.searchParams)?.token;
  const v = typeof token === "string" && token ? await verificarTokenPortal(token) : null;
  const erroDoLink = v && !v.ok ? MENSAGEM_ERRO_TOKEN_PORTAL[v.erro] : undefined;
  // PC2-10: o link do convite é o primeiro acesso: “Criar sua senha”, com o nome; o de recuperação segue “Criar nova senha”
  const convite = v?.ok && v.convite ? { nome: v.contato.nome } : undefined;
  // Varredura 23/12: a marca da empresa que convidou (link vencido ou inválido: a lembrada no aparelho, ou nenhuma)
  const marca = await marcaDaEntrada(v?.ok ? await empresaDoContato(v.contato.id) : null);
  return (
    <PortalEntrada marca={marca}>
      <Suspense fallback={<div className="text-sm text-ink-muted">Carregando…</div>}>
        <PortalDefinirSenhaForm erroDoLink={erroDoLink} convite={convite} email={v?.ok ? v.contato.email : undefined} />
      </Suspense>
    </PortalEntrada>
  );
}
