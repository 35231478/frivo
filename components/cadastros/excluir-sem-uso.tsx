"use client";

import { Trash2 } from "lucide-react";
import { confirmar, toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { CADASTROS, type EntidadeCadastro } from "@/lib/cadastros/registro";
import { AVISO_SEM_USO } from "@/lib/cadastros/impacto-textos";

type Previa = { podeExcluir: boolean; usos: { rotulo: string; total: number }[]; motivo: string | null };
type Impacto = { bloqueio?: string | null; avisos?: string[] };
const obter = async <T,>(url: string) => (await fetch(url, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as T | null;

/** O Excluir de fornecedor, centro de custo e modelo de encargos (o ícone da linha e o item do menu Ações) */
export async function excluirSemUso(entidade: EntidadeCadastro, item: { id: string; nome: string; ativo: boolean }, recarregar: () => void) {
  const def = CADASTROS[entidade];
  const o = def.feminino ? "a" : "o";
  const Titulo = def.singular[0].toUpperCase() + def.singular.slice(1);
  const base = `/api/cadastros/${entidade}/${encodeURIComponent(item.id)}`;
  const p = await obter<Previa>(`${base}/excluir`);
  if (!p) { toast("Não foi possível conferir o uso. Tente de novo.", "erro"); return; }
  if (p.podeExcluir) {
    if (!(await confirmar({ titulo: `Excluir ${o} ${def.singular}?`, mensagem: `“${item.nome}” não está em uso e sai da lista. Esta ação não pode ser desfeita.`, confirmarTexto: "Excluir", cancelarTexto: "Voltar", perigo: true }))) return;
    const r = await fetch(`${base}/excluir`, { method: "POST" }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { erro?: string } | null;
    if (!r?.ok) { toast(j?.erro ?? "Não foi possível excluir. Tente de novo.", "erro"); recarregar(); return; }
    toast(`${Titulo} excluíd${o}.`);
    recarregar();
    return;
  }
  // Em uso: o caminho é inativar (já inativ{o}, ou modelo padrão: só o motivo)
  if (!item.ativo || !p.usos.length) { toast(`Não foi possível excluir. ${p.motivo ?? ""}`.trim(), "erro"); return; }
  const imp = await obter<Impacto>(`${base}/impacto`);
  if (imp?.bloqueio) { toast(`Não foi possível excluir. ${p.motivo} ${imp.bloqueio}`, "erro"); return; }
  // Pouco texto: o motivo já diz onde está em uso. Só o modelo de encargos soma o aviso do Inativar (o custo de quem
  // usa passa a ser calculado pelo padrão do tipo de contrato).
  const avisos = entidade === "modelos-encargos" ? (imp?.avisos ?? []).filter((a) => a !== AVISO_SEM_USO) : [];
  const mensagem = [p.motivo, ...avisos].join(" ");
  if (!(await confirmar({ titulo: "Exclusão não permitida", mensagem, confirmarTexto: "Inativar", cancelarTexto: "Voltar" }))) return;
  const r = await fetch(base, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ativo: false }) }).catch(() => null);
  const j = (await r?.json().catch(() => null)) as { erro?: string } | null;
  if (!r?.ok) { toast(j?.erro ?? "Não foi possível inativar. Tente de novo.", "erro"); return; }
  toast(`${Titulo} inativad${o}.`);
  recarregar();
}

/**
 * D-09 (como no Conta Azul): Excluir na linha de fornecedor, centro de custo e modelo de encargos. Sem uso, pergunta e
 * apaga de vez; em uso (qualquer registro, aberto ou fechado), diz onde e oferece Inativar, que nunca apaga. Vai pelo
 * `acoesLinha` da tela (a mesma permissão de inativar).
 */
export function ExcluirSemUso({ entidade, item, recarregar }: { entidade: EntidadeCadastro; item: { id: string; nome: string; ativo: boolean }; recarregar: () => void }) {
  const { pode } = usePermissoes();
  const req = CADASTROS[entidade].permissoes.inativar;
  if (req && !req.some(([m, a]) => pode(m, a))) return null;

  return (
    <button type="button" onClick={() => void excluirSemUso(entidade, item, recarregar)} data-excluir-sem-uso={item.id}
      className="p-1.5 text-ink-muted hover:text-atrasado hover:bg-atrasado-claro rounded" title={`Excluir ${item.nome}`} aria-label={`Excluir ${item.nome}`}>
      <Trash2 className="w-4 h-4" />
    </button>
  );
}
