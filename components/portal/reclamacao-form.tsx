"use client";

import { useMemo, useState } from "react";
import { Send } from "lucide-react";
import { BuscaSelect } from "@/components/ui/busca-select";
import { FormField } from "@/components/ui/form-field";
import { Textarea } from "@/components/ui/textarea";
import { MSG_SEM_CONEXAO } from "@/lib/publico/ja-respondido";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";

interface Unidade { id: string; nome: string }
interface Equip { id: string; nome: string; unidadeId: string }

/**
 * A34 — "Registrar reclamação" no portal: o local, o equipamento (opcional) e o que aconteceu. Entra como ocorrência do
 * tipo Reclamação para quem trata reclamações na empresa.
 */
export function ReclamacaoForm({ unidades, equipamentos, inicial, servico }: {
  unidades: Unidade[]; equipamentos: Equip[]; inicial?: { unidadeId: string; equipamentoId: string };
  /** O serviço concluído de que o cliente reclama: a reclamação vai ligada à OS */
  servico?: { id: string; rotulo: string };
}) {
  // Com um local só, ele já vem escolhido
  const [unidadeId, setUnidadeId] = useState(inicial?.unidadeId ?? (unidades.length === 1 ? unidades[0].id : ""));
  const [equipamentoId, setEquipamentoId] = useState(inicial?.equipamentoId ?? "");
  const [descricao, setDescricao] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [enviada, setEnviada] = useState(false);
  const erros = useErrosDoFormulario();
  const equipsDaUnidade = useMemo(() => (unidadeId ? equipamentos.filter((e) => e.unidadeId === unidadeId) : equipamentos), [unidadeId, equipamentos]);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!erros.validar(descricao.trim().length < 5 ? { descricao: "Conte o problema (pelo menos 5 letras)." } : {})) return;
    setEnviando(true);
    try {
      const res = await fetch("/api/portal/reclamacoes", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ unidadeId: unidadeId || null, equipamentoId: equipamentoId || null, ...(servico ? { ordemServicoId: servico.id } : {}), descricao: descricao.trim() }),
      });
      if (!res.ok) { erros.erroDaApi(await res.json().catch(() => ({})), "Não foi possível registrar a reclamação. Tente de novo."); return; }
      setEnviada(true);
    } catch { erros.definirGeral(MSG_SEM_CONEXAO); erros.focar(); } finally { setEnviando(false); }
  }

  if (enviada) {
    return (
      <div className="bg-white rounded-card border border-surface-border p-5 space-y-1" role="status" data-reclamacao-enviada>
        <p className="text-sm font-semibold text-ink">Reclamação registrada</p>
        <p className="text-sm text-ink-muted">A equipe responsável recebeu e vai retornar.</p>
      </div>
    );
  }

  return (
    <ErrosDoFormulario valor={erros}>
      <form ref={erros.ref} onSubmit={enviar} className="space-y-4 bg-white rounded-card border border-surface-border p-5" noValidate data-reclamacao-form>
        <ResumoDeErros className="py-2 px-3" />
        {servico && (
          <div data-servico-da-reclamacao>
            <p className="text-xs text-ink-muted">Serviço</p>
            <p className="mt-0.5 text-sm font-medium text-ink break-words">{servico.rotulo}</p>
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormField label="Local" name="unidadeId" valor={unidadeId}>
            <BuscaSelect
              rotulo="Local" atributos={{ "data-unidade": "" }} placeholder="Selecione (opcional)"
              value={unidadeId} onChange={(v) => { setUnidadeId(v); setEquipamentoId(""); }}
              options={unidades.map((u) => ({ value: u.id, label: u.nome }))}
            />
          </FormField>
          <FormField label="Equipamento" name="equipamentoId" valor={equipamentoId}>
            <BuscaSelect
              rotulo="Equipamento" atributos={{ "data-equipamento": "" }} placeholder="Selecione (opcional)"
              value={equipamentoId} onChange={setEquipamentoId}
              options={equipsDaUnidade.map((e) => ({ value: e.id, label: e.nome }))}
            />
          </FormField>
        </div>
        <FormField label="O que aconteceu" name="descricao" required>
          <Textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={5} maxLength={2000} placeholder="Conte a reclamação…" data-reclamacao-descricao />
        </FormField>
        <div className="flex justify-end">
          <button type="submit" disabled={enviando} className="btn-primary max-md:min-h-[44px]" data-enviar-reclamacao>
            <Send className="w-4 h-4" aria-hidden /> {enviando ? "Enviando…" : "Registrar reclamação"}
          </button>
        </div>
      </form>
    </ErrosDoFormulario>
  );
}
