"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, FileBadge, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/avisos";
import { Dica } from "@/components/ui/dica";
import { PublicarEAssinar } from "@/components/pmoc/publicar-e-assinar";
import { formatarData } from "@/lib/utils";
import { faltaDepoisDaEscolha, locaisSemPlano, nomeSemOLocal, resumoDosRascunhos, type LocalDoContrato, type PlanoDoLocal, type ResultadoRascunhos } from "@/lib/pmoc-do-contrato";

/** "PMOC 2026 · 17 equipamentos · Rascunho · Falta: número da ART". O local já está na linha de cima */
export function situacaoDoPlano(p: PlanoDoLocal, local = "", escolhido?: { art?: boolean; rt?: boolean }): string {
  const a = p.assinatura, falta = faltaDepoisDaEscolha(p.falta, escolhido);
  return [
    nomeSemOLocal(p.nome, local),
    p.equipamentos != null && (p.equipamentos === 1 ? "1 equipamento" : `${p.equipamentos} equipamentos`),
    p.status && (p.status === "PUBLICADO" ? "Publicado" : "Rascunho"),
    !!falta.length && `Falta: ${falta.join(", ")}`,
    p.status === "PUBLICADO" && a?.situacao === "ASSINADO" && `Assinado por ${a.nome} em ${formatarData(a.em!)}`,
    p.status === "PUBLICADO" && a?.situacao === "ALTERADO" && `Alterado depois da assinatura de ${formatarData(a.em!)}`,
  ].filter(Boolean).join(" · ");
}

/**
 * A proposta de contrato convertida oferece os planos de manutenção: um rascunho por local do contrato, já preenchido
 * (cliente, local, contrato, vigência e frequência da proposta, RT e ART, equipamentos ativos do local). A pessoa abre
 * cada um, confere e publica. O local que já tem plano ligado ao contrato aparece com o link (nada é duplicado).
 *
 * `podeCriar`: PMOC › Criar com o módulo ligado (sem ela, só a lista dos planos).
 */
export function PlanosDaProposta({ contratoId, clienteId, locais, podeCriar, podeEditar = false }: {
  contratoId: string; clienteId?: string; locais: LocalDoContrato[]; podeCriar: boolean;
  /** PMOC › Editar: publicar todos e pedir a assinatura do cliente daqui */
  podeEditar?: boolean;
}) {
  const router = useRouter();
  const [criando, setCriando] = useState(false);
  const [erro, setErro] = useState("");
  const [escolhido, setEscolhido] = useState({ art: false, rt: false });
  const [criados, setCriados] = useState<ResultadoRascunhos["criados"]>([]);
  const faltam = locaisSemPlano(locais);
  const comPlano = locais.filter((l) => l.plano);
  if (!podeCriar && !comPlano.length) return null;

  async function criar() {
    setCriando(true); setErro("");
    try {
      const res = await fetch("/api/pmocs/do-contrato", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contratoId }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(d.erro ?? "Não foi possível criar os planos. Tente de novo."); return; }
      setCriados(d.criados ?? []);
      toast(resumoDosRascunhos(d));
      router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setCriando(false); }
  }

  const novos = new Set(criados.map((c) => c.id));
  const tudoAssinado = comPlano.length > 0 && !faltam.length && comPlano.every((l) => l.plano!.assinatura?.situacao === "ASSINADO");
  return (
    <section className="card-padded space-y-3" data-planos-da-proposta>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <h3 className="card-title flex items-center gap-2">
            <FileBadge className="w-4 h-4 text-primary-500" aria-hidden /> Planos de manutenção
            <Dica rotulo="Planos de manutenção" texto="O plano é criado em rascunho com os dados da proposta e os equipamentos ativos do local. Rascunho não gera OS: confira e publique." />
          </h3>
          {podeCriar && faltam.length > 0 && (
            <p className="text-sm text-ink-muted mt-0.5" data-locais-sem-plano={faltam.length}>
              {faltam.length === 1 ? `O local ${faltam[0].nome} ainda não tem plano.` : `${faltam.length} locais ainda não têm plano.`} Crie em rascunho, já preenchido, e só confira e publique.
            </p>
          )}
        </div>
        {podeCriar && faltam.length > 0 && (
          <Button type="button" variant="primary" loading={criando} onClick={criar} data-criar-planos>
            <Plus className="w-4 h-4" aria-hidden /> {faltam.length === 1 ? "Criar o plano em rascunho" : `Criar ${faltam.length} planos em rascunho`}
          </Button>
        )}
      </div>
      {erro && <p className="text-sm text-atrasado" role="alert" data-erro-planos>{erro}</p>}
      {podeEditar && clienteId && <PublicarEAssinar contratoId={contratoId} clienteId={clienteId} locais={locais} aoEscolher={setEscolhido} />}
      {tudoAssinado && <p className="text-sm font-medium text-ok-texto" data-planos-assinados>{comPlano.length === 1 ? "Plano publicado e assinado pelo cliente." : `${comPlano.length} planos publicados e assinados pelo cliente.`}</p>}
      {comPlano.length > 0 && (
        <ul className="divide-y divide-surface-border border border-surface-border rounded-lg">
          {comPlano.map((l) => (
            <li key={l.unidadeId}>
              <Link href={`/pmoc/${l.plano!.id}`} data-plano-do-local={l.plano!.id}
                className="group flex items-center gap-3 px-3 py-2.5 min-h-11 text-sm hover:bg-surface-alt focus-visible:bg-surface-alt">
                <span className="min-w-0 flex-1 break-words">
                  <span className="block font-medium text-ink">{l.nome}</span>
                  <span className="block text-xs text-ink-muted" data-situacao-do-plano={l.plano!.status}>{situacaoDoPlano(l.plano!, l.nome, escolhido)}</span>
                </span>
                <span className="hidden sm:inline font-medium text-primary-600 group-hover:underline shrink-0">
                  {novos.has(l.plano!.id) && l.plano!.status !== "PUBLICADO" ? "Conferir e publicar" : "Abrir o plano"}
                </span>
                <ChevronRight className="w-4 h-4 shrink-0 text-ink-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
