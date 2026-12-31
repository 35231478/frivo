"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MapPin, MapPinPlus } from "lucide-react";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { useSalvarUmaVez } from "@/components/ui/use-salvar-uma-vez";
import { DICA_LOCAIS_FORA, fraseLocaisFora, type ContratoComLocaisFora } from "@/lib/contratos/locais";
import { plural } from "@/lib/texto/plural";

/** "Incluir os locais": um clique, sem confirmação (tirar o local é na edição do contrato). Pede Contratos › Editar */
export function IncluirLocais({ contratoId, unidadeIds, aoIncluir }: { contratoId: string; unidadeIds: string[]; aoIncluir?: () => void }) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const { salvando, comecar, terminar } = useSalvarUmaVez();
  const [erro, setErro] = useState("");
  if (!pode("contratos", "editar")) return null;

  async function incluir() {
    if (!comecar()) return;
    setErro("");
    try {
      const r = await fetch(`/api/contratos/${contratoId}/locais`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ unidadeIds }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível incluir. Tente de novo."); return; }
      const n = (d.incluidos ?? []).length;
      toast(n ? `${plural(n, "local incluído", "locais incluídos")} no contrato.` : "Os locais já estavam no contrato.", n ? "sucesso" : "info");
      aoIncluir?.();
      router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { terminar(); }
  }

  return (
    <>
      <Button type="button" size="sm" variant="secondary" loading={salvando} onClick={() => void incluir()} data-incluir-locais={unidadeIds.length}>
        <MapPinPlus className="h-3.5 w-3.5" aria-hidden /> {unidadeIds.length === 1 ? "Incluir o local" : "Incluir os locais"}
      </Button>
      {erro && <p role="alert" className="w-full text-xs text-atrasado-texto" data-erro-incluir-locais>{erro}</p>}
    </>
  );
}

const POR_VEZ = 6;
/** Os nomes dos locais; com muitos, os primeiros e "Ver todos" */
function NomesDosLocais({ locais }: { locais: { id: string; nome: string }[] }) {
  const [todos, setTodos] = useState(false);
  const vistos = todos || locais.length <= POR_VEZ + 1 ? locais : locais.slice(0, POR_VEZ);
  return (
    <p className="break-words text-sm text-ink" data-locais-fora-nomes>
      {vistos.map((l) => l.nome).join(" · ")}
      {locais.length > POR_VEZ + 1 && (
        <> <button type="button" onClick={() => setTodos((v) => !v)} className="font-semibold text-acento underline" data-ver-todos-locais>{todos ? "Ver menos" : `Ver todos (${locais.length})`}</button></>
      )}
    </p>
  );
}

/** Na ficha do contrato, à vista: o plano está ativo e o contrato não cobre o local */
export function FaixaLocaisFora({ contratoId, locais }: { contratoId: string; locais: { id: string; nome: string }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-atencao/20 bg-atencao-claro px-4 py-3" data-locais-fora={locais.length}>
      <MapPin className="h-5 w-5 shrink-0 text-atencao-texto" aria-hidden />
      <div className="min-w-0 flex-1 basis-60">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-atencao-texto">{fraseLocaisFora(locais.length)} <Dica rotulo="Local fora do contrato" texto={DICA_LOCAIS_FORA} /></p>
        <NomesDosLocais locais={locais} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <a href={`/contratos/${contratoId}?aba=planos`} className="btn-outline !px-3 !py-1.5">Ver planos</a>
        <IncluirLocais contratoId={contratoId} unidadeIds={locais.map((l) => l.id)} />
      </div>
    </div>
  );
}

/** A lista por contrato, cada um com o seu botão (Pendências e o aviso ao publicar) */
export function ListaLocaisFora({ contratos, comCliente, aoIncluir }: { contratos: ContratoComLocaisFora[]; comCliente?: boolean; aoIncluir?: (contratoId: string) => void }) {
  return (
    <ul className="space-y-3" data-lista-locais-fora>
      {contratos.map((c) => (
        <li key={c.contratoId} className="flex flex-wrap items-center gap-x-3 gap-y-2" data-contrato-com-local-fora={c.contratoId}>
          <div className="min-w-0 flex-1 basis-52">
            <Link href={`/contratos/${c.contratoId}`} className="text-sm font-semibold text-acento hover:underline">Contrato {c.numero}{comCliente ? ` · ${c.cliente}` : ""}</Link>
            <NomesDosLocais locais={c.locais} />
          </div>
          <IncluirLocais contratoId={c.contratoId} unidadeIds={c.locais.map((l) => l.id)} aoIncluir={() => aoIncluir?.(c.contratoId)} />
        </li>
      ))}
    </ul>
  );
}

/** Depois de publicar: o plano já está publicado, e o local dele está fora do contrato */
export function AvisoLocaisFora({ contratos, comCliente, aoIncluir }: { contratos: ContratoComLocaisFora[]; comCliente?: boolean; aoIncluir?: (contratoId: string) => void }) {
  if (!contratos.length) return null;
  return (
    <section role="status" aria-label="Local fora do contrato" className="space-y-2 rounded-xl border border-atencao/20 bg-atencao-claro px-4 py-3" data-aviso-locais-fora>
      <p className="flex items-center gap-1.5 text-sm font-semibold text-atencao-texto">
        <MapPin className="h-4 w-4 shrink-0" aria-hidden /> {fraseLocaisFora(contratos.reduce((s, c) => s + c.locais.length, 0))} <Dica rotulo="Local fora do contrato" texto={DICA_LOCAIS_FORA} />
      </p>
      <ListaLocaisFora contratos={contratos} comCliente={comCliente} aoIncluir={aoIncluir} />
    </section>
  );
}
