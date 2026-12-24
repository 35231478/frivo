import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { pode, type Permissoes } from "@/lib/permissoes";
import { PainelOcorrencias } from "@/components/ocorrencias/painel-ocorrencias";
import { abaDoTipo, tiposQuePodeTratar } from "@/lib/ocorrencias/regras";
import { ocorrenciasLigadas } from "@/lib/ocorrencias/quem-trata-server";
import { AbasDaTela } from "@/components/layout/abas-da-tela";

export const metadata: Metadata = { title: "Pendências técnicas" };

/**
 * A34 — Operacional › Ocorrências: os equipamentos parados e em atenção, as reclamações e os impedimentos, cada um no
 * ciclo a orçar › orçamento › corretiva › resolvida. Só os tipos que a pessoa trata (RBAC "Ocorrências › Tratar …").
 * Desligado em Configurações › Ocorrências: o menu some e a página volta para o início.
 */
export default async function OcorrenciasPage({ searchParams }: { searchParams: Promise<{ aba?: string; id?: string; aviso?: string; registrar?: string; clienteId?: string }> }) {
  const session = await exigirSessao();
  const u = session.user;
  if (!u?.empresaId) redirect("/login");
  const tipos = tiposQuePodeTratar(u.permissoes as Permissoes, u.role);
  if (!tipos.length || !(await ocorrenciasLigadas(u.empresaId))) redirect("/");
  const { aba, id, aviso, registrar, clienteId } = await searchParams;
  // "Reclamação do cliente" na ficha do cliente (24/12): o registro abre com o cliente escolhido, na aba das reclamações
  const registrarDe = registrar === "reclamacao" && tipos.includes("RECLAMACAO") ? clienteId || null : null;
  return (
    <div className="space-y-3">
      {/* Junção de 16/12: Pendências (/pendencias) entra todo mundo do painel; quem chega aqui vê as duas abas */}
      <AbasDaTela abas={[{ href: "/pendencias", label: "Pendências" }, { href: "/ocorrencias", label: "Pendências técnicas" }]} />
      <Suspense>
        <PainelOcorrencias
          tipos={tipos} abaInicial={aba ?? (registrarDe && abaDoTipo("RECLAMACAO")?.id) ?? "equipamentos"} registrarDe={registrarDe} idInicial={id ?? null} aviso={aviso?.slice(0, 300) ?? null}
          podeOrcar={pode(u.permissoes, "orcamentos", "criar", u.role)} podeCriarOs={pode(u.permissoes, "ordens", "criar", u.role)}
        />
      </Suspense>
    </div>
  );
}
