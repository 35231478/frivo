"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Modal } from "@/components/ui/modal";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { ErroAoCarregar, PrimeiraVez } from "@/components/ui/sem-dado";
import { toast } from "@/components/ui/avisos";
import { FormulariosPorTipo, escolhasDosTipos } from "@/components/projetos/formularios-por-tipo";
import { MSG_EQUIPAMENTOS_TESTE } from "@/lib/projetos/teste-pressao";
import type { TesteTela } from "@/lib/projetos/teste-pressao-server";

/** D-62: os equipamentos da obra na OS do teste, com o formulário que registra a pressão e o vácuo */
export function TestePressao({ projetoId, vinculoId, numero, onFechar }: { projetoId: string; vinculoId: string; numero: string; onFechar: () => void }) {
  const url = `/api/projetos/${projetoId}/os/${vinculoId}/teste`;
  const router = useRouter();
  const [dados, setDados] = useState<TesteTela | null>(null);
  const [falhou, setFalhou] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [ids, setIds] = useState<Set<string>>(new Set());
  const [formularios, setFormularios] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const erros = useErrosDoFormulario();
  useEffect(() => {
    let vivo = true;
    setFalhou("");
    void fetch(url, { cache: "no-store" }).then(async (r) => {
      const d = await r.json().catch(() => null);
      if (!vivo) return;
      if (!r.ok) { setFalhou(d?.erro ?? "Não foi possível abrir o teste. Tente de novo."); return; }
      setDados(d); setIds(new Set((d as TesteTela).equipamentos.filter((e) => e.naOs).map((e) => e.id)));
    }).catch(() => vivo && setFalhou("Sem conexão. Tente de novo."));
    return () => { vivo = false; };
  }, [url, tentativa]);
  const lista = useMemo(() => dados?.equipamentos ?? [], [dados]);
  const tipos = useMemo(() => new Set(lista.filter((e) => ids.has(e.id) && e.tipoId).map((e) => e.tipoId!)), [lista, ids]);
  const semTipo = lista.filter((e) => ids.has(e.id) && !e.tipoId).length;
  const todos = lista.length > 0 && ids.size === lista.length;
  const marcar = (id: string, sim: boolean) => { erros.limpar("equipamentoIds"); setIds((s) => { const n = new Set(s); if (sim) n.add(id); else n.delete(id); return n; }); };

  async function salvar() {
    if (!erros.validar(ids.size ? {} : { equipamentoIds: MSG_EQUIPAMENTOS_TESTE })) return;
    setSalvando(true);
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ equipamentoIds: [...ids], formularios: escolhasDosTipos(dados!.formularios, tipos, formularios) }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { erros.erroDaApi(d ?? {}, "Não foi possível salvar o teste. Tente de novo."); return; }
      toast(`${ids.size} ${ids.size === 1 ? "equipamento" : "equipamentos"} no teste da ${numero}.`);
      onFechar(); router.refresh();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setSalvando(false); }
  }
  return (
    <Modal aberto onFechar={onFechar} titulo={`Teste de pressão e vácuo: ${numero}`} tamanho="md">
      <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-3" data-modal-teste>
          {erros.temErros && <ResumoDeErros />}
          {falhou ? <ErroAoCarregar compacto oque="o teste" motivo={falhou} onTentar={() => setTentativa((n) => n + 1)} /> : !dados ? <p className="text-sm text-ink-muted">Carregando…</p>
            : !lista.length ? <PrimeiraVez compacto frase="Nenhum equipamento na obra." texto="Cadastre os equipamentos na aba Entrega." data-teste-vazio /> : (
              <>
                <FormField label="Equipamentos" required name="equipamentoIds" dica="As medidas respondidas em campo saem no termo de entrega.">
                  <div className="space-y-1 max-h-60 overflow-y-auto">
                    <label className="flex items-center gap-2 text-sm font-medium min-h-[44px] md:min-h-0 py-1">
                      <input type="checkbox" checked={todos} data-teste-todos onChange={(e) => { erros.limpar("equipamentoIds"); setIds(new Set(lista.filter((x) => e.target.checked || x.naOs).map((x) => x.id))); }} /> Todos
                    </label>
                    {lista.map((e) => (
                      <label key={e.id} className="flex items-start gap-2 text-sm min-h-[44px] md:min-h-0 py-1">
                        <input type="checkbox" className="mt-1" checked={ids.has(e.id)} disabled={e.naOs} data-equipamento-teste={e.id} onChange={(ev) => marcar(e.id, ev.target.checked)} />
                        <span className="min-w-0 break-words">{[e.nome, e.tag && `TAG ${e.tag}`, e.setor].filter(Boolean).join(" · ")}{e.naOs && <span className="text-xs text-ink-muted"> Na OS</span>}</span>
                      </label>
                    ))}
                  </div>
                </FormField>
                <FormulariosPorTipo dados={dados.formularios} tipoIds={tipos} valores={formularios} onMudar={(t, v) => setFormularios((f) => ({ ...f, [t]: v }))} />
                {semTipo > 0 && <p className="text-xs text-atencao-texto" data-teste-sem-tipo>{semTipo} {semTipo === 1 ? "equipamento sem tipo fica" : "equipamentos sem tipo ficam"} sem formulário.</p>}
              </>
            )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
            {!!lista.length && <Button onClick={salvar} loading={salvando} data-salvar-teste>Salvar</Button>}
          </div>
        </div>
      </ErrosDoFormulario>
    </Modal>
  );
}
