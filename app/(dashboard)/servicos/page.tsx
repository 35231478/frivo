import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TelaServicos } from "@/components/config/telas/servicos";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { pode } from "@/lib/permissoes";

export const metadata: Metadata = { title: "Serviços" };
export const dynamic = "force-dynamic";

/** Comercial › Serviços: o mesmo cadastro das Configurações, com a mesma permissão, aberto pelo menu (como no Conta Azul) */
export default async function ServicosPage() {
  const u = (await exigirSessao()).user;
  if (!pode(u.permissoes, "configuracoes", "visualizar", u.role)) redirect("/sem-permissao");
  return <TelaServicos />;
}
