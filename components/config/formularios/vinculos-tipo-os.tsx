"use client";

/**
 * Formulários › Vínculos › Tipos de OS: o formulário respondido uma vez por atividade, sem equipamento, com a
 * obrigatoriedade ao iniciar, ao concluir e ao impedir. O app, a execução do escritório e o relatório leem daqui.
 */
import { useMemo, useState } from "react";
import { ClipboardList, Minus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { confirmar, toast } from "@/components/ui/avisos";
import { PrimeiraVez } from "@/components/ui/sem-dado";
import { erroDaResposta } from "@/components/config/permissao-config";
import { Interruptor } from "@/components/config/formularios/interruptor-vinculo";
import type { VinculoTipoOsTela } from "@/lib/formularios/vinculo-tipo-os";

type Flag = "obrigatorioIniciar" | "obrigatorioConcluir" | "obrigatorioImpedir";
const FLAGS: { id: Flag; rotulo: string }[] = [
  { id: "obrigatorioIniciar", rotulo: "Obrigatório ao iniciar" }, { id: "obrigatorioConcluir", rotulo: "Obrigatório ao concluir" }, { id: "obrigatorioImpedir", rotulo: "Obrigatório ao impedir" },
];
const SEM_CONEXAO = "Sem conexão. Tente de novo.";

export function VinculosTipoOs({ formId, podeGerenciar, vinculos, onMudar, tiposOs, incluindo, onIncluir }: {
  formId: string; podeGerenciar: boolean; vinculos: VinculoTipoOsTela[]; onMudar: (f: (l: VinculoTipoOsTela[]) => VinculoTipoOsTela[]) => void;
  tiposOs: { id: string; nome: string; ativo?: boolean }[];
  /** O quadro do "Vincular tipo" aberto (o botão fica ao lado das abas) */ incluindo: boolean; onIncluir: (aberto: boolean) => void;
}) {
  const [novo, setNovo] = useState("");
  const [gravando, setGravando] = useState<string | null>(null);
  const url = `/api/formularios/${formId}/tipos-os`;
  const usados = new Set(vinculos.map((v) => v.tipoOs.id));
  const livres = useMemo(() => tiposOs.filter((t) => t.ativo !== false && !vinculos.some((v) => v.tipoOs.id === t.id)), [tiposOs, vinculos]);

  async function mandar(id: string, endereco: string, metodo: string, corpo: unknown, reserva: string) {
    setGravando(id);
    const r = await fetch(endereco, { method: metodo, ...(corpo !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }) }).catch(() => null);
    setGravando(null);
    if (r?.ok) return r;
    toast(r ? await erroDaResposta(r, reserva) : SEM_CONEXAO, "erro");
    return null;
  }

  async function alterar(v: VinculoTipoOsTela, flag: Flag, valor: boolean) {
    // muda na tela na hora; se o servidor recusar, volta ao que era
    onMudar((l) => l.map((x) => (x.id === v.id ? { ...x, [flag]: valor } : x)));
    const r = await mandar(v.id, `${url}/${v.id}`, "PUT", { [flag]: valor }, "Não foi possível alterar o vínculo. Tente de novo.");
    if (!r) onMudar((l) => l.map((x) => (x.id === v.id ? v : x)));
  }

  async function excluir(v: VinculoTipoOsTela) {
    if (!(await confirmar({ titulo: "Desvincular tipo de OS", mensagem: `Sai das próximas atividades de ${v.tipoOs.nome}. As respostas dadas ficam.`, confirmarTexto: "Desvincular", perigo: true }))) return;
    if (!(await mandar(v.id, `${url}/${v.id}`, "DELETE", undefined, "Não foi possível desvincular. Tente de novo."))) return;
    onMudar((l) => l.filter((x) => x.id !== v.id));
    toast("Tipo de OS desvinculado.");
  }

  async function vincular() {
    if (!novo || usados.has(novo)) { toast("Escolha o tipo de OS.", "erro"); return; }
    const r = await mandar("novo", url, "POST", { tipoOsId: novo }, "Não foi possível vincular. Tente de novo.");
    if (!r) return;
    const v: VinculoTipoOsTela = await r.json();
    onMudar((l) => [...l, v].sort((a, b) => a.tipoOs.nome.localeCompare(b.tipoOs.nome, "pt-BR")));
    setNovo(""); onIncluir(false);
    toast("Tipo de OS vinculado.");
  }

  const botaoExcluir = (v: VinculoTipoOsTela) => podeGerenciar && (
    <button type="button" onClick={() => void excluir(v)} disabled={gravando === v.id} aria-label={`Desvincular ${v.tipoOs.nome}`} title="Desvincular" data-desvincular
      className="inline-flex items-center justify-center w-7 h-7 max-sm:w-11 max-sm:h-11 rounded-full bg-atrasado/10 text-atrasado hover:bg-atrasado/20"><Minus className="w-4 h-4" aria-hidden /></button>
  );
  const desligado = (v: VinculoTipoOsTela) => !podeGerenciar || gravando === v.id;

  return (
    <>
      {incluindo && (
        <div className="rounded-lg border border-surface-border p-3 space-y-2" data-novo-vinculo="TIPO_OS">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">Tipo de OS</span>
            <Select value={novo} onChange={(e) => setNovo(e.target.value)} data-novo-tipo-os>
              <option value="">Escolha</option>
              {livres.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </Select>
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => { setNovo(""); onIncluir(false); }}>Cancelar</Button>
            <Button type="button" size="sm" loading={gravando === "novo"} onClick={() => void vincular()} data-confirmar-vinculo>Vincular</Button>
          </div>
        </div>
      )}
      {!vinculos.length ? (
        <PrimeiraVez compacto icone={ClipboardList} frase="Nenhum tipo de OS vinculado." data-sem-vinculos="TIPO_OS" />
      ) : (
        <>
          <table className="hidden sm:table w-full text-sm border border-surface-border rounded-lg overflow-hidden" data-tabela-vinculos="TIPO_OS">
            <thead className="bg-surface-alt text-xs text-ink-muted">
              <tr>
                <th className="text-left font-medium px-3 py-2">Tipo de OS</th>
                {FLAGS.map((f) => <th key={f.id} className="text-left font-medium px-3 py-2 w-32">{f.rotulo}</th>)}
                {podeGerenciar && <th className="w-12"><span className="sr-only">Desvincular</span></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {vinculos.map((v) => (
                <tr key={v.id} data-vinculo={v.id}>
                  <td className="px-3 py-2 text-ink">{v.tipoOs.nome}</td>
                  {FLAGS.map((f) => (
                    <td key={f.id} className="px-3 py-2">
                      <Interruptor checked={v[f.id]} disabled={desligado(v)} onChange={(x) => void alterar(v, f.id, x)} rotulo={`${f.rotulo}, ${v.tipoOs.nome}`} dado={f.id} />
                    </td>
                  ))}
                  {podeGerenciar && <td className="px-2 py-2 text-right">{botaoExcluir(v)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="sm:hidden space-y-2" data-cartoes-vinculos="TIPO_OS">
            {vinculos.map((v) => (
              <li key={v.id} className="rounded-lg border border-surface-border p-3 space-y-2" data-vinculo-cartao={v.id}>
                <div className="flex items-center justify-between gap-2"><span className="text-sm font-medium text-ink">{v.tipoOs.nome}</span>{botaoExcluir(v)}</div>
                {FLAGS.map((f) => <ToggleSwitch key={f.id} checked={v[f.id]} disabled={desligado(v)} onChange={(x) => void alterar(v, f.id, x)} label={f.rotulo} />)}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
