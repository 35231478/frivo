"use client";

import { useEffect, useState } from "react";
import { Replace } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Modal } from "@/components/ui/modal";
import { abrirFichaCriada } from "@/components/listagem/painel-sobre-lista";
import { useSalvarUmaVez } from "@/components/ui/use-salvar-uma-vez";
import { AvisosImpacto } from "@/components/ui/inativar-registro";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { fabricanteModelo, nomeDoEquipamento } from "@/lib/equipamento-descricao";
import { chaveHojeBR } from "@/lib/fuso";

/** Trocar por outro: cadastra o novo no mesmo lugar, inativa o atual e passa os planos de manutenção para o novo */
export function TrocarEquipamento({ equipamento: e }: { equipamento: { id: string; nome?: string | null; marca: string; modelo: string; patrimonio: string | null; capacidade: string | null; tipo?: string; tipoEquipamento?: { nome: string } | null } }) {
  const { pode } = usePermissoes();
  const [aberto, setAberto] = useState(false);
  const [previa, setPrevia] = useState<{ local: string; avisos: string[]; etiqueta?: string } | null>(null);
  const [levar, setLevar] = useState(true);
  const [falhou, setFalhou] = useState("");
  const inicial = { marca: "", modelo: "", numeroSerie: "", patrimonio: e.patrimonio ?? "", capacidade: e.capacidade ?? "", dataTroca: chaveHojeBR(), garantiaAte: "", motivo: "" };
  const [f, setF] = useState(inicial);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState("");
  const { salvando, comecar, terminar, vaiSair } = useSalvarUmaVez();
  useEffect(() => {
    if (!aberto) return;
    let vivo = true;
    setPrevia(null); setFalhou("");
    fetch(`/api/equipamentos/${e.id}/trocar`, { cache: "no-store" })
      .then(async (r) => { const d = await r.json().catch(() => null); if (!vivo) return; if (r.ok && d) setPrevia(d); else setFalhou(d?.erro ?? "Não foi possível carregar. Tente de novo."); })
      .catch(() => { if (vivo) setFalhou("Sem conexão. Tente de novo."); });
    return () => { vivo = false; };
  }, [aberto, e.id]);
  if (!pode("equipamentos", "criar") || !pode("equipamentos", "excluir")) return null;

  const set = (campo: keyof typeof inicial, v: string) => { setF((x) => ({ ...x, [campo]: v })); setErros((x) => ({ ...x, [campo]: "" })); };
  const campo = (id: keyof typeof inicial, rotulo: string, op: { obrigatorio?: boolean; exemplo?: string } = {}) => (
    <FormField label={rotulo} required={op.obrigatorio} error={erros[id]}>
      <Input aria-label={rotulo} name={id} value={f[id]} onChange={(ev) => set(id, ev.target.value)} placeholder={op.exemplo} maxLength={200} />
    </FormField>
  );
  async function salvar() {
    const faltam = { ...(!f.marca.trim() && { marca: "Informe a marca." }), ...(!f.modelo.trim() && { modelo: "Informe o modelo." }) };
    if (Object.keys(faltam).length) { setErros(faltam); return; }
    if (!comecar()) return;
    setErro("");
    try {
      const r = await fetch(`/api/equipamentos/${e.id}/trocar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(previa?.etiqueta && levar ? { ...f, levarEtiqueta: previa.etiqueta } : f) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErros(d.campos ?? {}); setErro(d.erro ?? "Não foi possível trocar. Tente de novo."); return; }
      vaiSair();
      abrirFichaCriada(`/equipamentos/${d.id}`);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { terminar(); }
  }

  return (
    <>
      <button type="button" onClick={() => { setF(inicial); setErros({}); setErro(""); setLevar(true); setAberto(true); }} data-trocar-equipamento
        className="inline-flex items-center gap-1.5 text-sm text-ink border border-surface-border rounded-lg px-3 py-2 hover:border-primary-300 hover:text-primary-600">
        <Replace className="w-4 h-4" aria-hidden /> Trocar por outro
      </button>
      <Modal aberto={aberto} onFechar={() => setAberto(false)} titulo="Trocar por outro" tamanho="media">
        <div className="space-y-4" data-janela-troca>
          <p className="text-sm text-ink-muted">Sai: <span className="text-ink font-medium">{fabricanteModelo(e) || nomeDoEquipamento(e)}</span>{previa && <> · {previa.local}</>}</p>
          {falhou && <p role="alert" className="text-sm text-atrasado-texto">{falhou}</p>}
          <AvisosImpacto avisos={previa?.avisos} titulo="Ao trocar:" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {campo("marca", "Marca", { obrigatorio: true, exemplo: "Ex: Daikin" })}
            {campo("modelo", "Modelo", { obrigatorio: true })}
            {campo("numeroSerie", "Nº de série")}
            {campo("patrimonio", "Patrimônio / TAG")}
            {campo("capacidade", "Capacidade", { exemplo: "Ex: 12.000 BTU/h" })}
            <FormField label="Data da troca" error={erros.dataTroca}><InputData aria-label="Data da troca" value={f.dataTroca} onChange={(v) => set("dataTroca", v)} /></FormField>
            <FormField label="Garantia até" error={erros.garantiaAte}><InputData aria-label="Garantia até" value={f.garantiaAte} onChange={(v) => set("garantiaAte", v)} /></FormField>
            {campo("motivo", "Motivo", { exemplo: "Ex: compressor queimado" })}
          </div>
          {previa?.etiqueta && (
            <label className="flex items-start gap-2 text-sm text-ink cursor-pointer">
              <input type="checkbox" checked={levar} onChange={(ev) => setLevar(ev.target.checked)} className="mt-0.5 w-4 h-4 rounded border-surface-border text-primary-600" data-levar-etiqueta />
              Passar a etiqueta {previa.etiqueta} para o novo
            </label>
          )}
          {erro && <p role="alert" className="text-sm text-atrasado-texto">{erro}</p>}
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAberto(false)}>Cancelar</Button>
            <Button type="button" onClick={salvar} disabled={salvando || !previa} data-confirmar-troca>{salvando ? "Trocando…" : "Trocar"}</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
