"use client";

import { useEffect, useState } from "react";
import { Check, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { Drawer } from "@/components/ui/drawer";
import { salvarCadastro, type EditorCadastroProps } from "@/components/cadastros/cadastro-padrao";
import { REGIMES, REGIME_LABEL, somaPercentuais, type Regime } from "@/lib/folha/calculo";
import { lerValor } from "@/lib/folha/validacao";

type ItemEdicao = { nome: string; percentual: string };
const paraEdicao = (itens: unknown): ItemEdicao[] =>
  (Array.isArray(itens) ? itens : []).map((i: any) => ({ nome: String(i?.nome ?? ""), percentual: String(i?.percentual ?? "").replace(".", ",") }));

/** Editor de modelo de encargos (CadastroPadrao › modelos-encargos): nome, tipo de contrato, padrão e percentuais. */
export function EditorModeloEncargos({ item, copiaDe, aberto, onFechar, onSalvo }: EditorCadastroProps) {
  const [nome, setNome] = useState("");
  const [regime, setRegime] = useState<Regime>("CLT");
  const [padrao, setPadrao] = useState(false);
  const [itens, setItens] = useState<ItemEdicao[]>([]);
  const erros = useErrosDoFormulario();
  const { limparTudo } = erros;
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    limparTudo();
    const base = item ?? copiaDe;
    setNome(item?.nome ?? (copiaDe ? `${copiaDe.nome} (cópia)` : "")); setRegime((base?.regime as Regime) ?? "CLT"); setPadrao(!!item?.padrao);
    setItens(base ? paraEdicao(base.itens) : [{ nome: "", percentual: "" }]);
  }, [aberto, item, copiaDe, limparTudo]);

  const upd = (i: number, k: keyof ItemEdicao, v: string) => setItens((xs) => xs.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const total = somaPercentuais(itens.map((i) => ({ nome: i.nome, percentual: Number(lerValor(i.percentual)) || 0 })));

  async function salvar() {
    const usado = (i: ItemEdicao) => !!(i.nome.trim() || i.percentual.trim());
    const validos = itens.filter(usado);
    const foraDaFaixa = (i: ItemEdicao) => { const v = lerValor(i.percentual); return v == null || Number.isNaN(v) || v < 0 || v > 100; };
    // Tudo o que falta de uma vez, cada erro no seu campo; a linha toda vazia não conta
    if (!erros.validar({
      ...(!nome.trim() && { nome: "Informe o nome do modelo." }),
      ...Object.fromEntries(itens.flatMap((i, k) => (!usado(i) ? [] : [
        ...(!i.nome.trim() ? [[`nome-${k}`, "Informe o nome do encargo."]] : []),
        ...(foraDaFaixa(i) ? [[`percentual-${k}`, "De 0 a 100."]] : []),
      ]))),
    })) return;
    setSalvando(true);
    const r = await salvarCadastro("modelos-encargos", item?.id ?? null, {
      nome: nome.trim(), regime, padrao, itens: validos.map((i) => ({ nome: i.nome.trim(), percentual: i.percentual })),
    }, item);
    setSalvando(false);
    if (!r.ok) { erros.erroDaApi(r); return; }
    onSalvo(r.item);
  }

  return (
    <Drawer
      aberto={aberto} onFechar={onFechar}
      titulo={item ? `Editar ${item.nome}` : "Novo modelo de encargos"}
      rodape={<>
        <Button type="button" variant="secondary" onClick={onFechar}>Cancelar</Button>
        <Button type="button" loading={salvando} onClick={salvar}><Check className="w-4 h-4" /> Salvar</Button>
      </>}
    >
      <ErrosDoFormulario valor={erros}>
      <div ref={erros.ref} className="space-y-4">
        <ResumoDeErros />
        {item && !item.ativo && <p className="text-sm bg-atencao-claro border border-atencao/20 text-atencao-texto rounded-lg px-3 py-2">Modelo inativo: não aparece para novas escolhas até ser reativado.</p>}
        <FormGrid>
          <FormField label="Nome" name="nome" required><Input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} /></FormField>
          <FormField label="Tipo de contrato">
            <Select value={regime} onChange={(e) => setRegime(e.target.value as Regime)}>
              {REGIMES.map((r) => <option key={r} value={r}>{REGIME_LABEL[r]}</option>)}
            </Select>
          </FormField>
        </FormGrid>
        <label className="flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={padrao} onChange={(e) => setPadrao(e.target.checked)} className="w-4 h-4 rounded border-surface-border text-primary-600" />
          Padrão para {REGIME_LABEL[regime]} (usado por quem não escolheu outro modelo)
        </label>
        <div className="space-y-2">
          <p className="text-sm font-semibold text-ink">Encargos (% sobre salário + adicionais + horas extras)</p>
          {itens.map((i, idx) => (
            <div key={idx} className="flex items-start gap-2">
              <FormField label="Nome do encargo" name={`nome-${idx}`} rotuloOculto className="flex-1 min-w-0">
                <Input value={i.nome} onChange={(e) => upd(idx, "nome", e.target.value)} placeholder="Ex.: FGTS" aria-label="Nome do encargo" />
              </FormField>
              <FormField label="Percentual" name={`percentual-${idx}`} rotuloOculto className="w-28 shrink-0">
              <div className="relative">
                <Input value={i.percentual} onChange={(e) => upd(idx, "percentual", e.target.value)} inputMode="decimal" placeholder="0,00" className="pr-7" aria-label="Percentual" />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-ink-subtle">%</span>
              </div>
              </FormField>
              <button type="button" onClick={() => { limparTudo(); setItens((xs) => xs.filter((_, j) => j !== idx)); }} className="p-2 text-atrasado hover:text-atrasado-texto" aria-label="Excluir encargo"><Trash2 className="w-4 h-4" /></button>
            </div>
          ))}
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => setItens((xs) => [...xs, { nome: "", percentual: "" }])} className="text-sm text-primary-600 hover:underline inline-flex items-center gap-1"><Plus className="w-3.5 h-3.5" /> Adicionar encargo</button>
            <span className="text-sm font-semibold tabular-nums text-ink">Total: {total.toLocaleString("pt-BR")}%</span>
          </div>
        </div>
      </div>
      </ErrosDoFormulario>
    </Drawer>
  );
}
