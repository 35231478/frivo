"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { CadastroRapidoModal, EditarNoContexto, usePodeCriar, type OpcaoCadastro } from "@/components/ui/select-cadastro-rapido";
import { EQUIPAMENTO, UNIDADE } from "@/components/cadastro-rapido/definicoes";
import { Plus, Search, X, Check, Trash2, HardDrive, AlertTriangle, Camera, ListChecks } from "lucide-react";
import { cn, formatarData } from "@/lib/utils";
import { GarantiaSelo } from "@/components/equipamentos/selos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { situacaoEquipamento, type EquipamentoTela } from "@/components/os/execucao-equipamento";
import { SeletorEquipamentos, rotuloEquipLista } from "@/components/os/seletor-equipamentos";
import { textoFaltas, type ResultadoConclusao } from "@/lib/execucao/pendencias";
import { confirmar } from "@/components/ui/avisos";
import { useLotes, VerMaisLote } from "@/components/ui/em-lotes";
import { variosLocais } from "@/lib/listagem/em-lotes";
import { LIMITE_LISTA } from "@/lib/os/ficha/os-grande";
import { equipamentoBateBusca } from "@/lib/tecnico/abas-os";
import { ordemNoApp } from "@/lib/tecnico/equipamento-na-lista";
import { PerguntaDesvincularOs, RemovidosDaAtividade, oQueExisteNoEscritorio } from "@/components/os/desvincular-equipamento";
import { nadaLancado, type OQueExiste } from "@/lib/tecnico/desvincular";
import type { RemovidoNaTela } from "@/lib/execucao/desvincular-equipamento";
import { ErroAoCarregar, SemResultado } from "@/components/ui/sem-dado";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { progressoDoFormulario } from "@/lib/formularios/perguntas";

interface Props {
  osId: string;
  atividadeId: string;
  clienteId?: string;
  unidadeId?: string | null;
}

interface ExecucaoResumo {
  bloqueada: boolean; equipamentos: EquipamentoTela[]; conclusao: ResultadoConclusao;
  /** GER-05: os dias de aviso da garantia da empresa */
  avisoGarantiaDias?: number;
}

/**
 * Detalhe da OS → atividade: os equipamentos ATENDIDOS nela, cada um com a situação do checklist do
 * tipo dele (o mesmo que a execução mostra), e o vínculo por lista da unidade (com cadastro rápido).
 */
export function AtividadeEquipamentos({ osId, atividadeId, clienteId, unidadeId }: Props) {
  const [execucao, setExecucao] = useState<ExecucaoResumo | null>(null);
  const [mostraAdd, setMostraAdd] = useState(false);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [versaoLista, setVersaoLista] = useState(0);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [falhou, setFalhou] = useState(false);
  const { pode } = usePermissoes();
  // Campo-ponte: sem o módulo Equipamentos some o vínculo (adicionar, lista da unidade, cadastro
  // rápido) — mas o que JÁ está vinculado continua aqui, com checklist e fotos. Razão é razão.
  const temEquipamentos = useModulos().tem("equipamentos");
  const podeVincular = temEquipamentos && (pode("ordens", "editar") || pode("ordens", "concluir"));
  const podeRemover = pode("ordens", "editar");
  // Cadastro rápido de equipamento (mesmo componente do cadastro inline)
  const podeCriarEquip = usePodeCriar(EQUIPAMENTO.permissao);
  const [novoEquip, setNovoEquip] = useState(false);
  const [unidadesCliente, setUnidadesCliente] = useState<OpcaoCadastro[] | null>(null);

  const base = `/api/ordens/${osId}/atividades/${atividadeId}`;
  const carregar = useCallback(() => {
    fetch(`${base}/execucao`).then((r) => (r.ok ? r.json() : Promise.reject())).then((d) => { setFalhou(false); setExecucao(d); }).catch(() => setFalhou(true));
  }, [base]);
  useEffect(() => { carregar(); }, [carregar]);

  async function abrirNovoEquip() {
    // OS sem endereço: o mini-cadastro pede a unidade do cliente
    if (!unidadeId && clienteId && !unidadesCliente) {
      const d = await fetch(`/api/unidades?clienteId=${clienteId}`).then((r) => r.json()).catch(() => []);
      setUnidadesCliente(Array.isArray(d) ? d.map(UNIDADE.opcao) : []);
    }
    setMostraAdd(true);
    setNovoEquip(true);
  }

  // A26: o equipamento já atendido (ou numa atividade em aberto) só entra de novo de propósito: "Atender de novo (refazer)"
  const [conflitos, setConflitos] = useState<string[]>([]);
  async function adicionar(refazer: string[] = []) {
    if (selecionados.size === 0) return;
    setSalvando(true); setErro(""); setConflitos([]);
    try {
      const res = await fetch(`${base}/equipamentos`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ equipamentoIds: [...selecionados], ...(refazer.length && { refazer }) }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErro(d.erro ?? "Não foi possível vincular. Tente de novo.");
        if (res.status === 409 && Array.isArray(d.conflitos)) setConflitos(d.conflitos.map((c: { equipamentoId: string }) => c.equipamentoId));
        return;
      }
      setSelecionados(new Set());
      setMostraAdd(false);
      carregar();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  // T5: o que foi apagado ao desvincular (recuperável até concluir a OS)
  const [removidos, setRemovidos] = useState<RemovidoNaTela[]>([]);
  const carregarRemovidos = useCallback(() => {
    fetch(`/api/ordens/${osId}/equipamentos-removidos`).then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setRemovidos((d.removidos as RemovidoNaTela[]).filter((x) => x.atividadeId === atividadeId))).catch(() => {});
  }, [osId, atividadeId]);
  useEffect(() => { carregarRemovidos(); }, [carregarRemovidos]);
  // T5: com registros no equipamento, a mesma pergunta do app (mover, apagar ou voltar)
  const [pergunta, setPergunta] = useState<{ e: EquipamentoTela; existe: OQueExiste } | null>(null);

  async function remover(vinculoId: string, titulo: string) {
    const e = equipamentos.find((q) => q.vinculoId === vinculoId);
    const existe = e ? oQueExisteNoEscritorio(e) : null;
    // Com registros, a pergunta vem do servidor (a contagem dele vale); sem nada, a confirmação da casa
    if (!existe || nadaLancado(existe)) {
      // auditoria 05/12, N10: confirmação da casa antes de tirar o equipamento da atividade
      const ok = await confirmar({
        titulo: "Tirar da atividade?",
        mensagem: `${titulo} sai dos equipamentos atendidos nesta atividade. O cadastro do equipamento continua.`,
        confirmarTexto: "Tirar", perigo: true,
      });
      if (!ok) return;
    }
    setErro("");
    const res = await fetch(`${base}/equipamentos/${vinculoId}`, { method: "DELETE" }).catch(() => null);
    if (!res) { setErro("Sem conexão. Tente de novo."); return; }
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      // O servidor achou registros (observação, material): a pergunta, com o que existe
      if (res.status === 409 && d.existe && e) { setPergunta({ e, existe: d.existe }); return; }
      setErro(d.erro ?? "Não foi possível remover. Tente de novo."); return;
    }
    carregar();
  }

  async function desvincularCom(e: EquipamentoTela, d: { modo: "apagar" } | { modo: "mover"; destinoId: string }): Promise<string | null> {
    const res = await fetch(`${base}/equipamentos/${e.vinculoId}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify(d) }).catch(() => null);
    if (!res) return "Sem conexão. Tente de novo.";
    if (!res.ok) return (await res.json().catch(() => ({}))).erro ?? "Não foi possível remover. Tente de novo.";
    setPergunta(null);
    carregar();
    carregarRemovidos();
    return null;
  }

  async function recuperar(removidoId: string) {
    setErro("");
    const res = await fetch(`/api/ordens/${osId}/equipamentos-removidos/${removidoId}`, { method: "POST" }).catch(() => null);
    if (!res) { setErro("Sem conexão. Tente de novo."); return; }
    if (!res.ok) { setErro((await res.json().catch(() => ({}))).erro ?? "Não foi possível recuperar. Tente de novo."); return; }
    carregar();
    carregarRemovidos();
  }

  const equipamentos = useMemo(() => execucao?.equipamentos ?? [], [execucao]);
  // Visita grande: pesquisa, 25 por vez e, em várias lojas, o local de cada um, uma loja depois da outra
  const grande = equipamentos.length > LIMITE_LISTA;
  const comLocal = useMemo(() => variosLocais(equipamentos.map((e) => e.equipamento.unidade)), [equipamentos]);
  const filtrados = useMemo(() => {
    const ordem = comLocal ? ordemNoApp(equipamentos) : equipamentos;
    return grande && busca.trim() ? ordem.filter((e) => equipamentoBateBusca(e.equipamento, busca)) : ordem;
  }, [equipamentos, comLocal, grande, busca]);
  const lotes = useLotes(filtrados.length, busca);
  const bloqueada = !!execucao?.bloqueada;
  // Módulo desligado e nada vinculado: o bloco inteiro some (nada de título órfão)
  if (!temEquipamentos && equipamentos.length === 0) return null;

  return (
    <div className="space-y-3" data-atividade-equipamentos>
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-ink-muted uppercase flex items-center gap-1.5">
          <HardDrive className="w-3.5 h-3.5" /> Equipamentos atendidos{grande && <span className="tabular-nums" data-total-equipamentos>({equipamentos.length})</span>}
        </p>
        {podeVincular && !bloqueada && !mostraAdd && clienteId && (
          <button onClick={() => setMostraAdd(true)} className="text-xs text-acento hover:text-acento-hover flex items-center gap-1" data-adicionar-equipamento>
            <Plus className="w-3 h-3" /> Adicionar
          </button>
        )}
      </div>

      {erro && (
        <p className="text-xs text-atrasado-texto bg-atrasado-claro border border-atrasado/20 rounded-lg px-2.5 py-2 flex items-start gap-1.5" data-erro-equipamentos>
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {erro}
        </p>
      )}
      {conflitos.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" data-refazer-equipamentos>
          <Button type="button" size="sm" variant="secondary" loading={salvando} onClick={() => adicionar(conflitos)} data-atender-de-novo>Atender de novo (refazer)</Button>
          <span className="text-xs text-ink-muted">Conta de novo no relatório e na comissão.</span>
        </div>
      )}

      {falhou && !execucao && <ErroAoCarregar compacto oque="os equipamentos da atividade" onTentar={carregar} />}
      {execucao && equipamentos.length === 0 && !mostraAdd && temEquipamentos && (
        <p className="text-xs text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-2.5 py-2 flex items-start gap-1.5" data-sem-equipamento>
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          Nenhum equipamento vinculado. A atividade pode ser aberta assim, mas só é concluída com pelo menos 1 equipamento atendido.
        </p>
      )}

      {grande && (
        <label className="relative block">
          <span className="sr-only">Pesquisar equipamento da visita</span>
          <Search className="w-3.5 h-3.5 text-ink-subtle absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden />
          <input type="search" value={busca} onChange={(ev) => setBusca(ev.target.value)} placeholder={comLocal ? "Pesquisar local, sala ou TAG" : "Pesquisar sala ou TAG"} data-busca-vinculados
            className="w-full rounded-lg border border-surface-border bg-white pl-8 pr-3 py-2 text-sm text-ink placeholder:text-ink-subtle focus:outline-none focus:ring-2 focus:ring-acento/30 focus:border-acento" />
        </label>
      )}
      {grande && filtrados.length === 0 && <SemResultado compacto busca={busca} rotulo="Limpar pesquisa" onLimpar={() => setBusca("")} data-vinculados-vazio />}

      <div className="space-y-1.5">
        {filtrados.slice(0, lotes.mostrados).map((e) => {
          const sit = situacaoEquipamento(e);
          const ativos = e.itens.filter((i) => i.ativo);
          const respondidos = ativos.filter((i) => e.respostas[i.id]?.status).length;
          const form = e.formulario ? progressoDoFormulario(e.formulario) : null;
          return (
            <div key={e.vinculoId} className="bg-white border border-surface-linha rounded-lg px-2.5 py-2" data-equipamento-vinculado={e.equipamento.id} data-situacao={sit.chave}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                  <span className="text-sm text-ink truncate">{e.equipamento.titulo}</span>
                  {e.equipamento.tipo && <span className="text-[10px] bg-surface-linha text-ink-muted px-1.5 py-0.5 rounded-full whitespace-nowrap">{e.equipamento.tipo.nome}</span>}
                  <span className={cn("text-[10px] font-medium px-1.5 py-0.5 rounded-full whitespace-nowrap", sit.classe)}>{sit.rotulo}</span>
                </div>
                <span className="flex items-center shrink-0">
                  {/* Referência: corrige o CADASTRO do equipamento (vale em todo lugar), mesmo com a atividade concluída */}
                  <EditarNoContexto id={e.equipamento.id} rotulo={`Editar o equipamento ${e.equipamento.titulo}`} edicao={EQUIPAMENTO.edicao(() => carregar())} />
                  {podeRemover && !bloqueada && (
                    <button onClick={() => remover(e.vinculoId, e.equipamento.titulo)} className="p-1 text-ink-subtle hover:text-atrasado shrink-0" title="Tirar da atividade" aria-label={`Tirar ${e.equipamento.titulo} da atividade`}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </span>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-ink-muted mt-1">
                {ativos.length ? (
                  <span className="flex items-center gap-1" data-progresso-checklist><ListChecks className="w-3 h-3" /> Checklist {respondidos}/{ativos.length}</span>
                ) : form ? (
                  <span className="flex items-center gap-1" data-progresso-formulario><ListChecks className="w-3 h-3" /> Formulário {form.feitas}/{form.total}</span>
                ) : (
                  <span className="text-atencao-texto" data-sem-checklist>Tipo sem checklist cadastrado</span>
                )}
                <span className="flex items-center gap-1"><Camera className="w-3 h-3" /> {e.fotos.length} foto{e.fotos.length === 1 ? "" : "s"}</span>
                {e.equipamento.tag && <span>TAG {e.equipamento.tag}</span>}
                {comLocal && e.equipamento.unidade && <span className="text-ink truncate" data-local-vinculado>{e.equipamento.unidade}</span>}
              </div>
              {/* Projetos O-5 (PR C): o equipamento instalado por uma obra mostra a obra e a garantia */}
              {e.equipamento.obra && (
                <div className="flex items-center gap-2 flex-wrap text-[11px] text-ink-muted mt-1" data-obra-equipamento={e.equipamento.obra.numero}>
                  <LinkSePode href={`/projetos/${e.equipamento.obra.id}`} className="text-acento hover:underline">Obra {e.equipamento.obra.numero}</LinkSePode>
                  {e.equipamento.garantiaAte && <span>garantia até {formatarData(e.equipamento.garantiaAte)}</span>}
                  <GarantiaSelo fim={e.equipamento.garantiaAte} avisoDias={execucao?.avisoGarantiaDias} />
                </div>
              )}
              {!e.feito && e.equipamento.ativo === false && <p className="text-[11px] text-atencao-texto mt-1" data-equip-inativo>Equipamento inativo no cadastro. Confirmar a visita.</p>}
              {e.feito && !e.completo && <p className="text-[11px] text-atencao-texto mt-1" data-faltas>Falta: {textoFaltas(e.faltas)}</p>}
            </div>
          );
        })}
        <VerMaisLote {...lotes} />
      </div>

      <RemovidosDaAtividade removidos={removidos} podeRecuperar={podeRemover && !bloqueada} onRecuperar={recuperar} />
      {pergunta && (
        <PerguntaDesvincularOs e={pergunta.e} existe={pergunta.existe} outros={equipamentos.filter((q) => q.vinculoId !== pergunta.e.vinculoId)}
          onFechar={() => setPergunta(null)} onEscolher={(d) => desvincularCom(pergunta.e, d)} />
      )}

      {mostraAdd && clienteId && temEquipamentos && (
        <div className="border border-frivo-200 bg-frivo-50/30 rounded-lg p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-frivo-800">Equipamentos {unidadeId ? "deste local" : "do cliente"}</span>
            <button onClick={() => { setMostraAdd(false); setSelecionados(new Set()); }} className="text-ink-muted hover:text-ink" aria-label="Fechar"><X className="w-4 h-4" /></button>
          </div>
          <SeletorEquipamentos
            clienteId={clienteId} unidadeId={unidadeId} versao={versaoLista}
            excluir={equipamentos.map((e) => e.equipamento.id)}
            marcados={selecionados} onChange={setSelecionados}
            vazio={podeCriarEquip && (
              <button type="button" onClick={abrirNovoEquip} className="ml-1 font-semibold text-acento hover:text-acento-hover inline-flex items-center gap-0.5">
                <Plus className="w-3 h-3" /> Cadastrar agora
              </button>
            )}
          />
          <div className="flex items-center justify-between gap-2">
            {podeCriarEquip ? (
              <button type="button" onClick={abrirNovoEquip} className="text-xs font-semibold text-acento hover:text-acento-hover inline-flex items-center gap-1">
                <Plus className="w-3 h-3" /> Novo equipamento
              </button>
            ) : <span />}
            <Button type="button" loading={salvando} onClick={() => adicionar()} disabled={selecionados.size === 0} className="h-7 text-xs px-3" data-vincular>
              <Check className="w-3.5 h-3.5" /> Adicionar {selecionados.size > 0 ? `(${selecionados.size})` : ""}
            </Button>
          </div>
        </div>
      )}

      <CadastroRapidoModal
        aberto={novoEquip}
        onFechar={() => setNovoEquip(false)}
        titulo="Novo equipamento"
        contexto={unidadeId ? "no local da OS" : "para este cliente"}
        campos={EQUIPAMENTO.campos(unidadeId ? undefined : unidadesCliente ?? [])}
        linkCadastroCompleto={EQUIPAMENTO.link}
        criar={async (v) => {
          const e = await EQUIPAMENTO.criar(unidadeId ?? "", v);
          return { value: e.id, label: rotuloEquipLista(e) };
        }}
        // Já aparece marcado na lista — falta só confirmar em "Adicionar"
        onCriado={(o) => { setNovoEquip(false); setVersaoLista((n) => n + 1); setSelecionados((p) => new Set(p).add(o.value)); }}
      />
    </div>
  );
}
