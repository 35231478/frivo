"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { confirmar, toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { API_PERSONALIZADOS, SalvarPersonalizado, SEM_CONEXAO } from "@/components/financeiro/relatorios-personalizados";
import { MSG_PERSONALIZADO, urlParaSalvar, type PersonalizadoAberto } from "@/lib/financeiro/relatorios-personalizados";

/**
 * Salvar, Excluir e Fechar edição, os botões da edição de todo relatório (diferenças do Conta Azul, linha 181). No
 * personalizado de quem pode alterar, Salvar grava nele; nos outros, pede o nome e cria um.
 */
export function AcoesEdicao({ personalizado, nome, aoFechar, aoSalvar }: {
  personalizado: PersonalizadoAberto | null; nome: string; aoFechar: () => void;
  /** O personalizado que ficou salvo; sem id, o que já estava aberto */
  aoSalvar: (id?: string) => void;
}) {
  const router = useRouter();
  const { somenteLeitura } = usePermissoes();
  const [salvando, setSalvando] = useState(false);
  const podeGravar = !somenteLeitura && !!personalizado?.podeAlterar;

  async function salvar() {
    if (!personalizado) return;
    setSalvando(true);
    try {
      const url = urlParaSalvar(window.location.pathname, window.location.search, personalizado.periodoAtual);
      const r = await fetch(`${API_PERSONALIZADOS}/${personalizado.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, periodoAtual: personalizado.periodoAtual }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
      toast("Relatório salvo.");
      aoSalvar();
    } catch { toast(SEM_CONEXAO, "erro"); } finally { setSalvando(false); }
  }
  async function excluir() {
    if (!personalizado || !(await confirmar({ titulo: "Excluir relatório personalizado", mensagem: MSG_PERSONALIZADO.excluirPergunta, confirmarTexto: "Excluir", perigo: true }))) return;
    try {
      const r = await fetch(`${API_PERSONALIZADOS}/${personalizado.id}`, { method: "DELETE" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível excluir. Tente de novo.", "erro"); return; }
      toast(MSG_PERSONALIZADO.excluido);
      router.push("/financeiro/relatorios?aba=personalizados"); router.refresh();
    } catch { toast(SEM_CONEXAO, "erro"); }
  }

  return (
    <>
      {podeGravar && (
        <button type="button" className="btn-secondary text-sm inline-flex items-center gap-1.5 text-atrasado" onClick={() => void excluir()} data-excluir-aberto><Trash2 className="w-4 h-4" aria-hidden /> Excluir</button>
      )}
      <button type="button" className="btn-secondary text-sm" onClick={aoFechar} data-fechar-edicao>Fechar edição</button>
      {podeGravar
        ? <button type="button" className="btn-primary text-sm" disabled={salvando} onClick={() => void salvar()} data-salvar-aberto>{salvando ? "Salvando…" : "Salvar"}</button>
        : <SalvarPersonalizado nome={personalizado?.nome ?? nome} rotulo="Salvar" principal aoSalvar={aoSalvar} />}
    </>
  );
}
