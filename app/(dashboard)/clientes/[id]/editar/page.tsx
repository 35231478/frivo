import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { notFound } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { ClienteForm } from "@/components/forms/cliente-form";
import { carregarFichaCliente } from "@/lib/clientes/ficha-server";
import { valoresDoCabecalho, veFinanceiroDoCliente } from "@/lib/clientes/cabecalho";
import { pode } from "@/lib/permissoes";
import { conversasDoCliente } from "@/lib/whatsapp/os-server";

export const metadata: Metadata = { title: "Editar cliente" };

export default async function EditarClientePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string; perfil?: string }> }) {
  const { id } = await params;
  const { aba, perfil } = await searchParams;
  const session = await exigirSessao();
  const ficha = await carregarFichaCliente(id, session.user.empresaId, session.user);
  if (!ficha) notFound();
  // Os valores do financeiro só saem do servidor para quem vê o financeiro (contas a receber ou faturas)
  const u = session.user;
  const valores = valoresDoCabecalho(ficha, veFinanceiroDoCliente((m, a) => pode(u.permissoes, m, a, u.role)));
  // A aba Atendimento igual à da ficha: as conversas do WhatsApp do cliente, com a mesma conferência
  // (módulo ligado e quem atende ou vê todas, dentro de conversasDoCliente)
  const conversasWhatsapp = await conversasDoCliente(u, u.empresaId, id).catch(() => []);
  return <ProtegerSaida><ClienteForm abaInicial={aba} perfilInicial={perfil === "fornecedor" || perfil === "cliente" ? perfil : undefined} initialData={ficha.dados} {...valores} perdas12m={ficha.perdas12m} satisfacaoAceite={ficha.satisfacao} conversasWhatsapp={conversasWhatsapp} /></ProtegerSaida>;
}
