"use client";

import { AlertTriangle } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { textoDoConjunto, type ItemDoConjunto, type PreviaDoConjunto } from "@/lib/clientes/inativar-conjunto";

/** Pede à rota e devolve a frase do erro, ou null se deu certo */
async function pedir(url: string, corpo?: unknown): Promise<string | null> {
  try {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo ?? {}) });
    return r.ok ? null : ((await r.json().catch(() => null)) as { erro?: string } | null)?.erro ?? "Não foi possível concluir a ação. Tente de novo.";
  } catch { return "Sem conexão. Tente de novo."; }
}

/** Reativa o local, os equipamentos e o plano que saíram juntos */
export async function desfazerInativacao(url: string, aoDesfazer: () => void) {
  const erro = await pedir(`${url}/conjunto/desfazer`);
  if (erro) { toast(erro, "erro"); return; }
  toast("Inativação desfeita.");
  aoDesfazer();
}

/** Inativa o que a prévia mostrou e oferece Desfazer no aviso */
export async function inativarJunto(url: string, c: PreviaDoConjunto, aoDesfazer: () => void): Promise<string | null> {
  const erro = await pedir(`${url}/conjunto`, { equipamentos: c.equipamentos.map((e) => e.id), planos: c.planos.map((p) => p.id) });
  if (!erro) toast(`Local inativado com ${textoDoConjunto(c.equipamentos.length, c.planos.length)}.`, "sucesso", { rotulo: "Desfazer", onClick: () => void desfazerInativacao(url, aoDesfazer) });
  return erro;
}

/** A prévia do que sai com o local ou, quando não pode, os motivos */
export function PreviaConjunto({ conjunto: c }: { conjunto: PreviaDoConjunto }) {
  if (c.motivos.length) return (
    <div className="flex items-start gap-2 text-sm text-atrasado-texto bg-atrasado-claro border border-atrasado/20 rounded-lg px-3 py-2" data-conjunto-impedido>
      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
      <ul className="space-y-1">{c.motivos.map((m) => <li key={m}>{m}</li>)}</ul>
    </div>
  );
  return (
    <div className="rounded-lg border border-surface-border px-3 py-2 text-sm text-ink" data-conjunto>
      <p className="font-semibold">Ficam inativos com o local: {textoDoConjunto(c.equipamentos.length, c.planos.length)}</p>
      <div className="mt-2 max-h-52 overflow-y-auto space-y-2">
        <Grupo titulo="Equipamentos" itens={c.equipamentos} /><Grupo titulo="Planos em rascunho" itens={c.planos} />
      </div>
      <p className="mt-2 text-xs text-ink-muted">Nada é apagado. O Desfazer reativa tudo.</p>
    </div>
  );
}

const Grupo = ({ titulo, itens }: { titulo: string; itens: ItemDoConjunto[] }) => itens.length === 0 ? null : (
  <section>
    <h3 className="text-xs font-medium text-ink-muted">{titulo}</h3>
    <ul className="ml-4 list-disc space-y-0.5">{itens.map((i) => <li key={i.id} className="break-words">{i.nome}</li>)}</ul>
  </section>
);
