import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { PageHeader } from "@/components/ui/page-header";
import { PlanoEAssinatura } from "@/components/assinatura/plano-e-assinatura";
import { assinaturaDaEmpresaAparece, telaDaAssinatura } from "@/lib/assinatura/servidor";
import { abaDoPlano } from "@/lib/assinatura/abas";
import { ehAdminDaEmpresa } from "@/lib/assinatura/rotas";

export const metadata: Metadata = { title: "Plano e faturamento" };

/** Configurações › Plano e faturamento: só o administrador da empresa (a API confere de novo). */
export default async function PlanoEAssinaturaPage({ searchParams }: { searchParams: Promise<{ cupom?: string | string[]; aba?: string | string[] }> }) {
  const session = await exigirSessao();
  if (!ehAdminDaEmpresa(session.user.role)) redirect("/sem-permissao");
  // Sem a cobrança ligada, ou empresa que o Frivo ainda não ligou (quem já usa) ou isenta: a página não existe
  if (!(await assinaturaDaEmpresaAparece(session.user.empresaId as string))) notFound();
  const tela = await telaDaAssinatura(session.user.empresaId as string);
  // O link com o cupom (/configuracoes/assinatura?cupom=FUNDADOR): o campo já vem preenchido e conferido
  const { cupom, aba } = await searchParams;
  const cupomInicial = (Array.isArray(cupom) ? cupom[0] : cupom)?.replace(/\s+/g, "").toUpperCase().slice(0, 30) || undefined;
  return (
    <div>
      <PageHeader title="Plano e faturamento" description="O plano do Frivo, a forma de pagamento e as faturas" backHref="/configuracoes" />
      <PlanoEAssinatura inicial={tela} cupomInicial={cupomInicial} abaInicial={abaDoPlano(aba)} />
    </div>
  );
}
