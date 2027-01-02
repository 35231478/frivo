"use client";

import { comManter, nomeComSituacao, paraEscolher } from "@/lib/cadastros/manter";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Select } from "@/components/ui/select";
import type { LocalParaBuscar } from "@/lib/locais/busca";
import { localUnicoAtivo } from "@/lib/locais/unico";
import { SeletorLocal } from "@/components/ui/seletor-local";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { ClienteCombobox } from "@/components/ui/cliente-combobox";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { confirmar, toast } from "@/components/ui/avisos";
import { Dica } from "@/components/ui/dica";
import { AJUDA_TROCA, confirmacaoDaTroca, fraseDaCobranca, fraseMantida, ROTULO_TROCA, type CobrancaDoOrcamento } from "@/lib/projetos/troca-da-cobranca";
import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import { numeroDigitado, type ErrosDeCampo } from "@/lib/forms/erros";
import { MSG_CLIENTE, MSG_FIM_ANTES, MSG_TITULO, MSG_VALOR } from "@/lib/projetos/regras";

export interface ProjetoFormDados {
  id?: string;
  titulo: string; descricao: string | null; clienteId: string; clienteNome?: string | null; unidadeId: string | null; responsavelId: string | null;
  dataInicio: string | null; dataFim: string | null; valorFechado: number | null;
  /** PRJ-09: a obra que nasce do orçamento aprovado (só ao criar) */
  orcamentoId?: string | null;
}
const VAZIO: ProjetoFormDados = {
  titulo: "", descricao: null, clienteId: "", unidadeId: null, responsavelId: null, dataInicio: null, dataFim: null,
  valorFechado: null,
};
const oQueAbriu = (p: ProjetoFormDados | null | undefined) => (p ? {
  titulo: p.titulo, descricao: p.descricao, clienteId: p.clienteId, unidadeId: p.unidadeId, responsavelId: p.responsavelId,
  dataInicio: p.dataInicio, dataFim: p.dataFim, valorFechado: p.valorFechado,
} : null);
const valorParaTexto = (v: number | null) => (v === null ? "" : v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

/**
 * A gaveta do cadastro da obra — a mesma para criar (botão "Nova obra" da lista) e editar (cabeçalho da obra).
 * Obra mínima em dois minutos: título, cliente, local, responsável, período e valor fechado (a descrição só ao editar).
 * A forma de recebimento fica na aba Financeiro; sábado e domingo, ao programar as OS.
 */
export function ProjetoGaveta({ aberto, onFechar, inicial, usuarios, cobranca }: {
  aberto: boolean; onFechar: () => void; inicial?: ProjetoFormDados | null; usuarios: { id: string; nome: string; ativo?: boolean }[];
  /** Gerar obra: a cobrança que o orçamento já tem */
  cobranca?: CobrancaDoOrcamento | null;
}) {
  const router = useRouter();
  const editando = !!inicial?.id;
  const [f, setF] = useState<ProjetoFormDados>(inicial ?? VAZIO);
  const [valorTexto, setValorTexto] = useState(valorParaTexto(inicial?.valorFechado ?? null));
  const [unidades, setUnidades] = useState<LocalParaBuscar[]>([]);
  const [trocar, setTrocar] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [alterado, setAlterado] = useState(false);
  // A obra como esta gaveta a abriu (lib/ao-mesmo-tempo/cadastro): a tela por trás pode recarregar com ela aberta
  const [aoAbrir, setAoAbrir] = useState(() => oQueAbriu(inicial));
  const erros = useErrosDoFormulario();

  useEffect(() => {
    if (!aberto) return;
    setF(inicial ?? VAZIO); setAoAbrir(oQueAbriu(inicial)); setValorTexto(valorParaTexto(inicial?.valorFechado ?? null)); setAlterado(false); setTrocar(false); erros.limparTudo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto]);

  useEffect(() => {
    if (!aberto || !f.clienteId) { setUnidades([]); return; }
    fetch(comManter(`/api/unidades?clienteId=${encodeURIComponent(f.clienteId)}`, [inicial?.unidadeId])).then((r) => (r.ok ? r.json() : [])).then((l) => {
      const lista = Array.isArray(l) ? l : [];
      setUnidades(lista);
      // Obra nova (ou cliente trocado): o cliente com um local só já vem com ele
      if (f.clienteId !== inicial?.clienteId) setF((a) => (a.clienteId === f.clienteId && !a.unidadeId ? { ...a, unidadeId: localUnicoAtivo(lista) } : a));
    }).catch(() => setUnidades([]));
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
    const trocarFaturaId = !editando && trocar ? cobranca?.medicaoId : null;
    if (trocarFaturaId && !(await confirmar(confirmacaoDaTroca(cobranca!)))) return;
    setSalvando(true);
    try {
      const corpo = {
        titulo: f.titulo, descricao: f.descricao || null, clienteId: f.clienteId, unidadeId: f.unidadeId, responsavelId: f.responsavelId,
        dataInicio: f.dataInicio, dataFim: f.dataFim, valorFechado: valor,
        ...(!editando && f.orcamentoId ? { orcamentoId: f.orcamentoId } : {}),
        ...(trocarFaturaId ? { trocarFaturaId } : {}),
        ...(editando && { antes: aoAbrir }),
      };
      const res = await gravarConferindoMudanca(editando ? `/api/projetos/${inicial!.id}` : "/api/projetos", corpo, editando ? "PUT" : "POST");
      const d = await res.json().catch(() => null);
      if (!res.ok) { erros.erroDaApi(d ?? {}, "Não foi possível salvar a obra. Tente de novo."); return; }
      if (trocarFaturaId) toast("Cobrança passada para o plano da obra.");
      onFechar();
      if (editando) { toast(d?.mudou === false ? "Nada mudou." : "Obra salva."); router.refresh(); }
      else { toast(d.os ? `Obra ${d.numero} criada, com a ${d.os} ligada.` : `Obra ${d.numero} criada.`); router.push(`/projetos/${d.id}`); }
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setSalvando(false); }
  }

  return (
    <ErrosDoFormulario valor={erros}>
      <Drawer
        aberto={aberto} onFechar={onFechar} alteracoesNaoSalvas={alterado} titulo={editando ? "Editar obra" : "Nova obra"} tamanho="grande"
        rodape={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
            <Button onClick={salvar} loading={salvando} data-salvar-projeto>{editando ? "Salvar" : "Criar obra"}</Button>
          </div>
        }
      >
        <form ref={erros.ref} noValidate onSubmit={(e) => { e.preventDefault(); void salvar(); }} className="space-y-4" data-gaveta-projeto>
          {erros.temErros && <ResumoDeErros />}
          <FormGrid cols={4}>
            <FormField label="Título" required name="titulo" className="sm:col-span-2">
              <Input value={f.titulo} onChange={(e) => mudar("titulo", e.target.value)} maxLength={160} placeholder="Ex.: Climatização do edifício-sede" data-campo-titulo />
            </FormField>
            <FormField label="Cliente" required name="clienteId" valor={f.clienteId} className="sm:col-span-2">
              <ClienteCombobox soDoTipo value={f.clienteId} initialLabel={inicial?.clienteNome ?? undefined}
                onChange={(id) => { setF((a) => ({ ...a, clienteId: id, unidadeId: a.clienteId === id ? a.unidadeId : null })); setAlterado(true); }} />
            </FormField>
            <FormField label="Local" name="unidadeId" className="sm:col-span-2">
              <SeletorLocal value={f.unidadeId ?? ""} onChange={(v) => mudar("unidadeId", v || null)} locais={unidades} disabled={!f.clienteId} rotulo="Local da obra" atributos={{ "data-campo-local": "" }}
                vazio={f.clienteId ? (unidades.length ? "Escolha o local" : "Cliente sem locais cadastrados") : "Selecione um cliente primeiro"} />
            </FormField>
            <FormField label="Responsável" name="responsavelId" className="sm:col-span-2">
              <Select value={f.responsavelId ?? ""} onChange={(e) => mudar("responsavelId", e.target.value || null)} aria-label="Responsável pela obra" data-campo-responsavel>
                <option value="">Sem responsável</option>
                {paraEscolher(usuarios, inicial?.responsavelId).map((u) => <option key={u.id} value={u.id}>{nomeComSituacao(u)}</option>)}
              </Select>
            </FormField>
            <FormField label="Início previsto" name="dataInicio" formato="data">
              <InputData value={f.dataInicio ?? ""} onChange={(v) => mudar("dataInicio", v || null)} aria-label="Início previsto" />
            </FormField>
            <FormField label="Fim previsto" name="dataFim" formato="data">
              <InputData value={f.dataFim ?? ""} onChange={(v) => mudar("dataFim", v || null)} aria-label="Fim previsto" />
            </FormField>
            <FormField label="Valor fechado (R$)" name="valorFechado" formato="valor">
              <Input inputMode="decimal" value={valorTexto} onChange={(e) => { setValorTexto(e.target.value.replace(/[^\d.,]/g, "")); setAlterado(true); }} placeholder="0,00" data-campo-valor />
            </FormField>
          </FormGrid>
          {!editando && cobranca && (
            <div className="rounded-lg border border-surface-border px-3 py-2.5 text-sm space-y-1.5" data-cobranca-do-orcamento>
              <p className="text-ink">{fraseDaCobranca(cobranca)}</p>
              {cobranca.medicaoId ? (
                <div className="flex items-center gap-1">
                  <label className="flex items-center gap-2 min-h-[2.75rem] sm:min-h-0 cursor-pointer text-ink">
                    <input type="checkbox" checked={trocar} onChange={(e) => { setTrocar(e.target.checked); setAlterado(true); }} className="w-4 h-4 accent-primary-500" data-trocar-cobranca />
                    {ROTULO_TROCA}
                  </label>
                  <Dica texto={AJUDA_TROCA} rotulo={ROTULO_TROCA} />
                </div>
              ) : <p className="text-ink-muted" data-cobranca-mantida>{fraseMantida(cobranca.motivo!)}</p>}
            </div>
          )}
          {editando && (
            <FormField label="Descrição" name="descricao">
              <Textarea value={f.descricao ?? ""} onChange={(e) => mudar("descricao", e.target.value)} rows={3} maxLength={4000} placeholder="Escopo da obra" />
            </FormField>
          )}
        </form>
      </Drawer>
    </ErrosDoFormulario>
  );
}

/** O botão "Nova obra" da lista, com a gaveta */
export function NovoProjetoBotao({ usuarios }: { usuarios: { id: string; nome: string }[] }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAberto(true)} data-novo-projeto
        className="basis-full sm:basis-auto inline-flex items-center justify-center gap-2 bg-primary-500 hover:bg-primary-600 text-white px-4 py-2.5 rounded-lg text-sm font-semibold shadow-sm">
        <Plus className="w-4 h-4" aria-hidden /> Nova obra
      </button>
      <ProjetoGaveta aberto={aberto} onFechar={() => setAberto(false)} usuarios={usuarios} />
    </>
  );
}
