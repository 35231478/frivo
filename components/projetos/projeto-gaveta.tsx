"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { ClienteCombobox } from "@/components/ui/cliente-combobox";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { toast } from "@/components/ui/avisos";
import { numeroDigitado, type ErrosDeCampo } from "@/lib/forms/erros";
import { FORMAS_RECEBIMENTO, LABEL_FORMA_RECEBIMENTO, MSG_CLIENTE, MSG_FIM_ANTES, MSG_TITULO, MSG_VALOR } from "@/lib/projetos/regras";

export interface ProjetoFormDados {
  id?: string;
  titulo: string; descricao: string | null; clienteId: string; clienteNome?: string | null; unidadeId: string | null; responsavelId: string | null;
  dataInicio: string | null; dataFim: string | null; valorFechado: number | null; formaRecebimento: string | null; recebimentoObs: string | null;
  incluiSabado: boolean; incluiDomingo: boolean;
}
const VAZIO: ProjetoFormDados = {
  titulo: "", descricao: null, clienteId: "", unidadeId: null, responsavelId: null, dataInicio: null, dataFim: null,
  valorFechado: null, formaRecebimento: null, recebimentoObs: null, incluiSabado: false, incluiDomingo: false,
};
const valorParaTexto = (v: number | null) => (v === null ? "" : v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

/**
 * A gaveta do cadastro do projeto — a mesma para criar (botão "Novo projeto" da lista) e editar (cabeçalho da obra).
 * Valor fechado e forma de recebimento só ficam guardados na O-1 (a planilha de custos e o recebimento vêm depois).
 */
export function ProjetoGaveta({ aberto, onFechar, inicial, usuarios }: {
  aberto: boolean; onFechar: () => void; inicial?: ProjetoFormDados | null; usuarios: { id: string; nome: string }[];
}) {
  const router = useRouter();
  const editando = !!inicial?.id;
  const [f, setF] = useState<ProjetoFormDados>(inicial ?? VAZIO);
  const [valorTexto, setValorTexto] = useState(valorParaTexto(inicial?.valorFechado ?? null));
  const [unidades, setUnidades] = useState<{ id: string; nome: string }[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [alterado, setAlterado] = useState(false);
  const erros = useErrosDoFormulario();

  useEffect(() => {
    if (!aberto) return;
    setF(inicial ?? VAZIO); setValorTexto(valorParaTexto(inicial?.valorFechado ?? null)); setAlterado(false); erros.limparTudo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto]);

  useEffect(() => {
    if (!aberto || !f.clienteId) { setUnidades([]); return; }
    fetch(`/api/unidades?clienteId=${encodeURIComponent(f.clienteId)}`).then((r) => (r.ok ? r.json() : [])).then((l) => setUnidades(Array.isArray(l) ? l : [])).catch(() => setUnidades([]));
  }, [aberto, f.clienteId]);

  const mudar = <K extends keyof ProjetoFormDados>(k: K, v: ProjetoFormDados[K]) => { setF((a) => ({ ...a, [k]: v })); setAlterado(true); };

  async function salvar() {
    const faltando: ErrosDeCampo = {};
    if (!f.titulo.trim()) faltando.titulo = MSG_TITULO;
    if (!f.clienteId) faltando.clienteId = MSG_CLIENTE;
    if (f.dataInicio && f.dataFim && f.dataFim < f.dataInicio) faltando.dataFim = MSG_FIM_ANTES;
    const valor = valorTexto.trim() ? numeroDigitado(valorTexto) : null;
    if (valorTexto.trim() && (valor === null || valor < 0)) faltando.valorFechado = MSG_VALOR;
    if (!erros.validar(faltando)) return;
    setSalvando(true);
    try {
      const corpo = { ...f, valorFechado: valor, descricao: f.descricao || null, recebimentoObs: f.recebimentoObs || null, formaRecebimento: f.formaRecebimento || null };
      const res = await fetch(editando ? `/api/projetos/${inicial!.id}` : "/api/projetos", {
        method: editando ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) { erros.erroDaApi(d ?? {}, "Não foi possível salvar o projeto."); return; }
      onFechar();
      if (editando) { toast(d?.mudou === false ? "Nada mudou." : "Projeto salvo."); router.refresh(); }
      else { toast(`Projeto ${d.numero} criado.`); router.push(`/projetos/${d.id}`); }
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setSalvando(false); }
  }

  return (
    <ErrosDoFormulario valor={erros}>
      <Drawer
        aberto={aberto} onFechar={onFechar} alteracoesNaoSalvas={alterado} titulo={editando ? "Editar projeto" : "Novo projeto"}
        rodape={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
            <Button onClick={salvar} loading={salvando} data-salvar-projeto>{editando ? "Salvar" : "Criar projeto"}</Button>
          </div>
        }
      >
        <form ref={erros.ref} noValidate onSubmit={(e) => { e.preventDefault(); void salvar(); }} className="space-y-4" data-gaveta-projeto>
          {erros.temErros && <ResumoDeErros />}
          <FormField label="Título" required name="titulo">
            <Input value={f.titulo} onChange={(e) => mudar("titulo", e.target.value)} maxLength={160} placeholder="Ex.: Climatização do edifício-sede" data-campo-titulo />
          </FormField>
          <FormField label="Cliente" required name="clienteId" valor={f.clienteId}>
            <ClienteCombobox value={f.clienteId} initialLabel={inicial?.clienteNome ?? undefined}
              onChange={(id) => { setF((a) => ({ ...a, clienteId: id, unidadeId: a.clienteId === id ? a.unidadeId : null })); setAlterado(true); }} />
          </FormField>
          <FormField label="Local" name="unidadeId">
            <Select value={f.unidadeId ?? ""} onChange={(e) => mudar("unidadeId", e.target.value || null)} disabled={!f.clienteId} aria-label="Local da obra" data-campo-local>
              <option value="">{f.clienteId ? (unidades.length ? "Escolha o local" : "Cliente sem locais cadastrados") : "Escolha o cliente antes"}</option>
              {unidades.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
            </Select>
          </FormField>
          <FormField label="Responsável" name="responsavelId">
            <Select value={f.responsavelId ?? ""} onChange={(e) => mudar("responsavelId", e.target.value || null)} aria-label="Responsável pela obra" data-campo-responsavel>
              <option value="">Sem responsável</option>
              {usuarios.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
            </Select>
          </FormField>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Início previsto" name="dataInicio" formato="data">
              <InputData value={f.dataInicio ?? ""} onChange={(v) => mudar("dataInicio", v || null)} aria-label="Início previsto" />
            </FormField>
            <FormField label="Fim previsto" name="dataFim" formato="data">
              <InputData value={f.dataFim ?? ""} onChange={(v) => mudar("dataFim", v || null)} aria-label="Fim previsto" />
            </FormField>
          </div>
          <fieldset className="space-y-2" data-campo-fim-de-semana>
            <legend className="text-sm font-medium text-ink">OS da obra</legend>
            <label className="flex items-center gap-2 text-sm text-ink min-h-[44px] sm:min-h-0">
              <input type="checkbox" checked={f.incluiSabado} onChange={(e) => mudar("incluiSabado", e.target.checked)} className="w-4 h-4 rounded border-surface-border" data-inclui-sabado />
              Incluir sábado
            </label>
            <label className="flex items-center gap-2 text-sm text-ink min-h-[44px] sm:min-h-0">
              <input type="checkbox" checked={f.incluiDomingo} onChange={(e) => mudar("incluiDomingo", e.target.checked)} className="w-4 h-4 rounded border-surface-border" data-inclui-domingo />
              Incluir domingo
            </label>
          </fieldset>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Valor fechado (R$)" name="valorFechado" formato="valor">
              <Input inputMode="decimal" value={valorTexto} onChange={(e) => { setValorTexto(e.target.value.replace(/[^\d.,]/g, "")); setAlterado(true); }} placeholder="0,00" data-campo-valor />
            </FormField>
            <FormField label="Forma de recebimento" name="formaRecebimento">
              <Select value={f.formaRecebimento ?? ""} onChange={(e) => mudar("formaRecebimento", e.target.value || null)} aria-label="Forma de recebimento" data-campo-recebimento>
                <option value="">Não definida</option>
                {FORMAS_RECEBIMENTO.map((x) => <option key={x} value={x}>{LABEL_FORMA_RECEBIMENTO[x]}</option>)}
              </Select>
            </FormField>
          </div>
          <FormField label="Observação do recebimento" name="recebimentoObs">
            <Textarea value={f.recebimentoObs ?? ""} onChange={(e) => mudar("recebimentoObs", e.target.value)} rows={2} maxLength={1000} placeholder="Ex.: 10% de entrada e o saldo por medição mensal" />
          </FormField>
          <FormField label="Descrição" name="descricao">
            <Textarea value={f.descricao ?? ""} onChange={(e) => mudar("descricao", e.target.value)} rows={3} maxLength={4000} placeholder="Escopo da obra" />
          </FormField>
        </form>
      </Drawer>
    </ErrosDoFormulario>
  );
}

/** O botão "Novo projeto" da lista, com a gaveta */
export function NovoProjetoBotao({ usuarios }: { usuarios: { id: string; nome: string }[] }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAberto(true)} data-novo-projeto
        className="basis-full sm:basis-auto inline-flex items-center justify-center gap-2 bg-primary-500 hover:bg-primary-600 text-white px-4 py-2.5 rounded-lg text-sm font-semibold shadow-sm">
        <Plus className="w-4 h-4" aria-hidden /> Novo projeto
      </button>
      <ProjetoGaveta aberto={aberto} onFechar={() => setAberto(false)} usuarios={usuarios} />
    </>
  );
}
