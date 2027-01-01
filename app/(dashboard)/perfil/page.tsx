import type { Metadata } from "next";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { prisma } from "@/lib/prisma";
import { nomeDaEmpresa } from "@/lib/empresa/nome";
import { PerfilClient } from "@/components/perfil/perfil-client";
import { pushLigado } from "@/lib/push/config";
import { emModoTecnico } from "@/lib/tecnico/modo";
import { contaComComando } from "@/lib/whatsapp/comando/numero-server";

export const metadata: Metadata = { title: "Meu perfil" };

const ROLE_LABELS: Record<string, string> = {
  ADMIN: "Administrador",
  GESTOR: "Gestor",
  TECNICO: "Técnico",
  OPERADOR: "Operador",
};

export default async function PerfilPage({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const session = await exigirSessao();
  const u = session.user;
  const [db, empresaNome, contaWhatsapp] = await Promise.all([
    prisma.usuario.findUnique({ where: { id: u.id }, select: { avatar: true, telefone: true, ultimoAcesso: true } }),
    nomeDaEmpresa(u.empresaId),
    emModoTecnico(u) ? null : contaComComando(u.empresaId),
  ]);

  return (
    <PerfilClient
      initial={{
        nome: u.name ?? "",
        email: u.email ?? "",
        avatar: db?.avatar ?? null,
        telefone: db?.telefone ?? null,
        ultimoAcesso: db?.ultimoAcesso?.toISOString() ?? null,
        empresaNome,
        perfilNome: (u as any).perfilNome ?? null,
        cargo: ROLE_LABELS[u.role] ?? u.role,
      }}
      notificacoes={pushLigado()}
      telaInicial
      emails
      resumoManha={u.role !== "TECNICO"}
      pedidosWhatsapp={!!contaWhatsapp}
      abaNaUrl
      cabecalhoCompacto
      abaPedida={(await searchParams).aba ?? null}
    />
  );
}
