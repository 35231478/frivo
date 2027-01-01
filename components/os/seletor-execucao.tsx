"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { Dica } from "@/components/ui/dica";
import { BuscaSelect } from "@/components/ui/busca-select";
import { CampoCtx } from "@/components/ui/campo-contexto";
import { rotuloVeiculo, sufixoStatusVeiculo, sugerirVeiculo, type VeiculoResumo } from "@/lib/veiculo-sugestao";
import { useModulos } from "@/components/providers/modulos-provider";
import type { EquipesDoContrato } from "@/lib/contratos/equipe-preventiva";
import { MSG_EQUIPE_SEM_EXECUTOR_TELA, MSG_SEM_EXECUTOR_TELA } from "@/lib/atividade-equipe";
import {
  SeletorTecnicos, VALOR_TECNICOS_VAZIO, corpoTecnicos, equipesDoValor, valorDaAtividade, valorDaEquipe,
  type Conhecidos, type EquipeOpcao, type TecnicoOpcao, type ValorTecnicos,
} from "@/components/os/seletor-tecnicos";

/** Quem executa (equipe e/ou colaboradores) + o veículo desta atividade. */
export interface ValorExecucao extends ValorTecnicos { veiculoId: string | null }

export const VALOR_EXECUCAO_VAZIO: ValorExecucao = { ...VALOR_TECNICOS_VAZIO, veiculoId: null };

export interface OpcoesExecucao {
  tecnicos: (TecnicoOpcao & { veiculoId?: string | null })[];
  equipes: EquipeOpcao[];
  veiculos: VeiculoResumo[];
  carregando: boolean;
  adicionarTecnico: (t: TecnicoOpcao) => void;
  /** UX-8 (Y6): anota no estado a competência habilitada inline (o técnico passa a aparecer na lista) */
  marcarCompetencia: (tecnicoId: string, tipoOsId: string) => void;
}

/** Carrega colaboradores (com competências e veículo padrão), equipes ativas e veículos — uma vez. */
export function useOpcoesExecucao(ativo = true): OpcoesExecucao {
  const [tecnicos, setTecnicos] = useState<OpcoesExecucao["tecnicos"]>([]);
  const [equipes, setEquipes] = useState<EquipeOpcao[]>([]);
  const [veiculos, setVeiculos] = useState<VeiculoResumo[]>([]);
  const [carregando, setCarregando] = useState(true);
  useEffect(() => {
    if (!ativo) return;
    const json = (url: string) => fetch(url).then((r) => (r.ok ? r.json() : [])).then((d) => (Array.isArray(d) ? d : [])).catch(() => []);
    Promise.all([json("/api/tecnicos"), json("/api/equipes?resumo=1"), json("/api/veiculos?resumo=1")])
      .then(([t, e, v]) => { setTecnicos(t); setEquipes(e); setVeiculos(v); })
      .finally(() => setCarregando(false));
  }, [ativo]);
  return {
    tecnicos, equipes, veiculos, carregando,
    adicionarTecnico: (t) => setTecnicos((l) => [...l, t]),
    marcarCompetencia: (tecnicoId, tipoOsId) => setTecnicos((l) => l.map((t) =>
      t.id === tecnicoId ? { ...t, competencias: [...(t.competencias ?? []), { id: tipoOsId }] } : t)),
  };
}

export function valorExecucaoDaAtividade(a: any): ValorExecucao {
  return { ...valorDaAtividade(a), veiculoId: a?.veiculo?.id ?? a?.veiculoId ?? null };
}

/** Corpo para a API: técnicos/equipe + veículo (null = sem veículo). */
export function corpoExecucao(v: ValorExecucao) {
  return { ...corpoTecnicos(v), veiculoId: v.veiculoId };
}

export const temExecutor = (v: ValorTecnicos) => v.tecnicoIds.length > 0;

/** O aviso de quem falta: com a equipe já escolhida, "Escolha uma equipe" contradiz a tela */
export const msgSemExecutor = (v: ValorTecnicos) => (equipesDoValor(v).length ? MSG_EQUIPE_SEM_EXECUTOR_TELA : MSG_SEM_EXECUTOR_TELA);
export const ehMsgSemExecutor = (m: string) => m === MSG_SEM_EXECUTOR_TELA || m === MSG_EQUIPE_SEM_EXECUTOR_TELA;

/**
 * Aplica a sugestão de quem executa (Princípio 9): a equipe entra com os membros aptos, o
 * colaborador entra como responsável — e o veículo é puxado do jeito de sempre. Devolve null
 * quando o sugerido não está mais na lista (inativado, ou sem competência no tipo escolhido):
 * aí a tela não oferece a sugestão em vez de oferecer um atalho que não funciona.
 */
export function aplicarExecutor(
  exec: { tipo: "tecnico" | "equipe"; id: string },
  opcoes: OpcoesExecucao,
  tipoOsId: string,
): ValorExecucao | null {
  const veiculoDe = (id: string) => opcoes.tecnicos.find((t) => t.id === id)?.veiculoId ?? null;
  if (exec.tipo === "equipe") {
    const eq = opcoes.equipes.find((e) => e.id === exec.id);
    if (!eq) return null;
    const base = valorDaEquipe(eq, opcoes.tecnicos, tipoOsId);
    if (!temExecutor(base)) return null;
    return { ...base, veiculoId: sugerirVeiculo(base, opcoes.veiculos, veiculoDe).veiculoId };
  }
  const t = opcoes.tecnicos.find((x) => x.id === exec.id);
  if (!t) return null;
  if (tipoOsId && !(t.competencias ?? []).some((c) => c.id === tipoOsId)) return null;
  const base: ValorTecnicos = { tecnicoIds: [t.id], responsavelId: t.id, equipeId: null };
  return { ...base, veiculoId: sugerirVeiculo(base, opcoes.veiculos, veiculoDe).veiculoId };
}

/**
 * A empresa com UM colaborador só (quem trabalha sozinho): a visita sem ninguém já vem com ele. Com dois ou mais, ou
 * com alguém já escolhido, nada muda.
 */
export function useExecutorUnico(ligado: boolean, opcoes: OpcoesExecucao, tipoOsId: string, valor: ValorExecucao, aplicar: (v: ValorExecucao) => void) {
  const vazio = !temExecutor(valor);
  const feito = useRef(false);
  useEffect(() => {
    if (!ligado) { feito.current = false; return; }
    if (opcoes.carregando || feito.current) return;
    feito.current = true;
    if (!vazio || opcoes.tecnicos.length !== 1) return;
    const unico = aplicarExecutor({ tipo: "tecnico", id: opcoes.tecnicos[0].id }, opcoes, tipoOsId);
    if (unico) aplicar(unico);
  }, [ligado, opcoes, tipoOsId, vazio, aplicar]);
}

/**
 * Seleção OBRIGATÓRIA de quem executa (reaproveita o SeletorTecnicos: equipe, colaboradores,
 * cadastro rápido e competências) + veículo puxado automaticamente e editável só nesta OS:
 * equipe → veículo da equipe; colaborador(es) → veículo padrão do responsável; sem vínculo → vazio.
 */
export function SeletorExecucao({ opcoes, tipoOsId, valor, onChange, erro, conhecidos, cartoes, jaTrocando, enxuto, doContrato }: {
  opcoes: OpcoesExecucao;
  tipoOsId: string;
  valor: ValorExecucao;
  onChange: (v: ValorExecucao) => void;
  /** Destaca a falta de executor (ao tentar salvar sem escolher). */
  erro?: boolean;
  /** Os nomes que a atividade já traz (conhecidosDaAtividade): nada de nome provisório enquanto a lista carrega */
  conhecidos?: Conhecidos;
  /** Editar atividade: cartão do responsável e lista dos outros colaboradores */
  cartoes?: boolean;
  /** Com `cartoes`: a lista do responsável já nasce aberta */
  jaTrocando?: boolean;
  /** Nova OS: a competência numa linha só, com o atalho de habilitar atrás de um clique (a Agenda segue como está) */
  enxuto?: boolean;
  /** A equipe e a reserva do contrato da OS, no topo da lista com a etiqueta. Só informa: nada vem marcado por aqui */
  doContrato?: EquipesDoContrato | null;
}) {
  // CAMPO-PONTE (Loja de Módulos): quem executa é do núcleo; o veículo é da Frota. Frota
  // desligada: o campo some da OS (e nada é sugerido). O veículo já gravado na atividade fica.
  const temFrota = useModulos().tem("veiculos");
  const veiculoDe = useMemo(() => new Map(opcoes.tecnicos.map((t) => [t.id, t.veiculoId ?? null])), [opcoes.tecnicos]);
  const sugestao = sugerirVeiculo(valor, opcoes.veiculos, (id) => veiculoDe.get(id));

  function mudarTecnicos(t: ValorTecnicos) {
    // Trocou a equipe ou o responsável → puxa o veículo de novo (dá para trocar depois)
    const mudou = t.equipeId !== valor.equipeId || t.responsavelId !== valor.responsavelId;
    const veiculoId = mudou ? sugerirVeiculo(t, opcoes.veiculos, (id) => veiculoDe.get(id)).veiculoId : valor.veiculoId;
    onChange({ ...t, veiculoId });
  }

  const equipe = opcoes.equipes.find((e) => e.id === valor.equipeId);
  const responsavel = opcoes.tecnicos.find((t) => t.id === valor.responsavelId);
  const veiculoSel = opcoes.veiculos.find((v) => v.id === valor.veiculoId);
  const listaVeiculos = opcoes.veiculos.filter((v) => v.status === "ATIVO" || v.id === valor.veiculoId);
  const origem = !valor.veiculoId
    ? (sugestao.veiculoId ? "Sem veículo nesta OS." : temExecutor(valor) ? (valor.equipeId ? "A equipe não tem veículo vinculado (opcional)." : "Sem veículo padrão vinculado (opcional).") : null)
    : valor.veiculoId === sugestao.veiculoId && sugestao.origem === "equipe" ? `Puxado da equipe ${equipe?.nome ?? ""}.`
    : valor.veiculoId === sugestao.veiculoId && sugestao.origem === "colaborador" ? `Veículo padrão de ${responsavel?.nome ?? "colaborador"}.`
    : "Escolhido para esta OS (não altera o vínculo padrão).";

  return (
    <div className="space-y-3" data-seletor-execucao>
      <div className={cn("rounded-lg", erro && !temExecutor(valor) && "ring-2 ring-atrasado/40 ring-offset-2")} data-erro-executor={erro && !temExecutor(valor) ? "" : undefined}>
        <SeletorTecnicos
          tecnicos={opcoes.tecnicos} equipes={opcoes.equipes} tipoOsId={tipoOsId} valor={valor} onChange={mudarTecnicos}
          carregando={opcoes.carregando} onTecnicoCriado={opcoes.adicionarTecnico} onCompetencia={(id) => opcoes.marcarCompetencia(id, tipoOsId)}
          conhecidos={conhecidos} cartoes={cartoes} jaTrocando={jaTrocando} enxuto={enxuto} doContrato={doContrato}
        />
      </div>
      {temFrota && (
      <div data-seletor-veiculo>
        {/* O mesmo desenho dos outros rótulos do formulário, com a explicação na ⓘ */}
        <div className="flex items-center gap-1 mb-1.5"><span className="text-sm font-medium text-ink">Veículo</span><Dica rotulo="Veículo" texto="Preenchido com o veículo de quem executa. Pode ser trocado nesta OS." lado="direita" /></div>
        {/* Frota cresce: o seletor com busca da casa (digitar filtra placa e modelo). Fora do contexto do campo "quem
            executa": o erro dele não pinta o veículo de vermelho (QA-36) */}
        <CampoCtx.Provider value={null}>
          <BuscaSelect
            rotulo="Veículo" value={valor.veiculoId ?? ""} onChange={(v) => onChange({ ...valor, veiculoId: v || null })}
            placeholder="Sem veículo" atributos={{ "data-campo-veiculo": "" }}
            options={listaVeiculos.map((v) => ({ value: v.id, label: `${rotuloVeiculo(v)}${sufixoStatusVeiculo(v.status)}` }))}
          />
        </CampoCtx.Provider>
        {origem && <p className="text-xs text-ink-muted mt-1" data-origem-veiculo>
          {origem}
          {sugestao.veiculoId && valor.veiculoId !== sugestao.veiculoId && (veiculoSel || !valor.veiculoId) && (
            <button type="button" className="ml-1 font-semibold text-primary-600 hover:text-primary-700"
              onClick={() => onChange({ ...valor, veiculoId: sugestao.veiculoId })}>Usar o padrão</button>
          )}
        </p>}
      </div>
      )}
    </div>
  );
}
