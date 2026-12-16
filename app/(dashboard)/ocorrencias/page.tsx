import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { auth } from "@/lib/auth";
import { pode, type Permissoes } from "@/lib/permissoes";
import { PainelOcorrencias } from "@/components/ocorrencias/painel-ocorrencias";
import { tiposQuePodeTratar } from "@/lib/ocorrencias/regras";
import { ocorrenciasLigadas } from "@/lib/ocorrencias/quem-trata-server";
import { AbasDaTela } from "@/components/layout/abas-da-tela";

export const metadata: Metadata = { title: "Pendências técnicas" };

/**
 * A34 — Operacional › Ocorrências: os equipamentos parados e em atenção, as reclamações e os impedimentos, cada um no
 * ciclo a orçar › orçamento › corretiva › resolvida. Só os tipos que a pessoa trata (RBAC "Ocorrências › Tratar …").
 * Desligado em Configurações › Ocorrências: o menu some e a página volta para o início.
 */
export default async function OcorrenciasPage({ searchParams }: { searchParams: Promise<{ aba?: string; id?: string; aviso?: string }> }) {
  const session = await auth();
  const u = session?.user;
  if (!u?.empresaId) redirect("/login");
  const tipos = tiposQuePodeTratar(u.permissoes as Permissoes, u.role);
  if (!tipos.length || !(await ocorrenciasLigadas(u.empresaId))) redirect("/");
  const { aba, id, aviso } = await searchParams;
  return (
    <div className="space-y-3">
      <Link href="/dashboard" aria-label="Voltar" data-voltar className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"><ArrowLeft className="w-4 h-4" /> Início</Link>
      {/* Junção de 16/12: Pendências (/pendencias) entra todo mundo do painel; quem chega aqui vê as duas abas */}
      <AbasDaTela abas={[{ href: "/pendencias", label: "Pendências" }, { href: "/ocorrencias", label: "Pendências técnicas" }]} />
      <Suspense>
        <PainelOcorrencias
          tipos={tipos} abaInicial={aba ?? "equipamentos"} idInicial={id ?? null} aviso={aviso?.slice(0, 300) ?? null}
          podeOrcar={pode(u.permissoes, "orcamentos", "criar", u.role)} podeCriarOs={pode(u.permissoes, "ordens", "criar", u.role)}
        />
      </Suspense>
    </div>
  );
}
