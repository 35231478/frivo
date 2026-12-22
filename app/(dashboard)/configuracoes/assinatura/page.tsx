import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { PageHeader } from "@/components/ui/page-header";
import { PlanoEAssinatura } from "@/components/assinatura/plano-e-assinatura";
import { telaDaAssinatura } from "@/lib/assinatura/servidor";
import { ehAdminDaEmpresa } from "@/lib/assinatura/rotas";

export const metadata: Metadata = { title: "Plano e assinatura" };

/** Configurações › Plano e assinatura: só o administrador da empresa (a API confere de novo). */
export default async function PlanoEAssinaturaPage({ searchParams }: { searchParams: Promise<{ cupom?: string | string[] }> }) {
  const session = await exigirSessao();
  if (!ehAdminDaEmpresa(session.user.role)) redirect("/sem-permissao");
  const tela = await telaDaAssinatura(session.user.empresaId as string);
  // O link com o cupom (/configuracoes/assinatura?cupom=FUNDADOR): o campo já vem preenchido e conferido
  const { cupom } = await searchParams;
  const cupomInicial = (Array.isArray(cupom) ? cupom[0] : cupom)?.replace(/\s+/g, "").toUpperCase().slice(0, 30) || undefined;
  return (
    <div className="max-w-4xl">
      <PageHeader title="Plano e assinatura" description="O plano do Frivo, a forma de pagamento e as faturas" backHref="/configuracoes" />
      <PlanoEAssinatura inicial={tela} cupomInicial={cupomInicial} />
    </div>
  );
}
