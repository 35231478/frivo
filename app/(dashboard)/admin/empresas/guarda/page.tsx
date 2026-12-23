import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { ehDonoDoFrivo } from "@/lib/anotacoes/dono";
import { PageHeader } from "@/components/ui/page-header";
import { PrazosDeGuarda } from "@/components/admin/prazos-de-guarda";
import { empresasDaGuarda, lerPrazosDeGuarda, previaDaGuarda } from "@/lib/guarda/servidor";

export const metadata: Metadata = { title: "Prazos de guarda" };
export const dynamic = "force-dynamic";
/** A prévia conta todas as tabelas da empresa */
export const maxDuration = 60;

/** Área do dono do Frivo: o que cada empresa guarda, por assunto, o prazo e o que venceria hoje. Nada é apagado. */
export default async function PrazosDeGuardaPage({ searchParams }: { searchParams: Promise<{ empresa?: string }> }) {
  const session = await exigirSessao();
  if (!ehDonoDoFrivo(session.user)) redirect("/sem-permissao");
  const [{ empresa }, empresas, prazos] = await Promise.all([searchParams, empresasDaGuarda(), lerPrazosDeGuarda()]);
  const escolhida = empresas.find((e) => e.id === empresa) ?? null;
  const previa = escolhida ? await previaDaGuarda(escolhida.id, prazos) : null;
  return (
    <div className="space-y-4">
      <PageHeader title="Prazos de guarda" description="O que cada empresa guarda, por quanto tempo e o que venceria hoje." backHref="/admin/empresas" />
      <p className="text-sm text-atencao-texto" data-guarda-so-previa>Só prévia: nada é apagado e nenhuma rotina usa estes prazos.</p>
      <PrazosDeGuarda key={escolhida?.id ?? ""} empresas={empresas} empresaId={escolhida?.id ?? ""} prazos={prazos} previa={previa} />
    </div>
  );
}
