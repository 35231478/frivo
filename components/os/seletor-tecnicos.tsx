"use client";

import { Fragment, useEffect, useId, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { AlertTriangle, Check, ChevronDown, Loader2, Plus, Search, Users, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ehDigitacao, seguirParaOProximo } from "@/components/ui/proximo-campo";
import { BuscaSelect } from "@/components/ui/busca-select";
import { AvatarTecnico } from "@/components/ui/avatar-tecnico";
import { CadastroRapidoModal, usePodeCriar } from "@/components/ui/select-cadastro-rapido";
import { TECNICO } from "@/components/cadastro-rapido/definicoes";
import { toast } from "@/components/ui/avisos";
import { CampoCtx, useCampo } from "@/components/ui/campo-contexto";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { ETIQUETA_RESERVA, ETIQUETA_TITULAR, type EquipesDoContrato } from "@/lib/contratos/equipe-preventiva";

/** `avatar`: o endereço da foto (lib/colaborador/foto-server), quando a lista traz */
export interface TecnicoOpcao { id: string; nome: string; telefone?: string | null; competencias?: { id: string }[]; avatar?: string | null }
/** Quem já está na atividade, com o nome que ela trouxe: aparece antes de a lista de colaboradores carregar */
export type Conhecidos = Record<string, { nome: string; avatar?: string | null }>;
export interface EquipeOpcao { id: string; nome: string; cor: string; liderId: string | null; membroIds: string[] }
/**
 * `equipeId` é a 1ª equipe; A9: `equipeIds` lista TODAS as escolhidas (ausente = só a `equipeId`). A atividade vai para
 * todos os membros de todas elas.
 */
export interface ValorTecnicos { tecnicoIds: string[]; responsavelId: string | null; equipeId: string | null; equipeIds?: string[] }

/** O Field mostra "Outros colaboradores (n/10)". Aqui o 10 é só referência: passar dele é aceito, e a contagem segue sem ele */
const OUTROS_ESPERADOS = 10;
export const VALOR_TECNICOS_VAZIO: ValorTecnicos = { tecnicoIds: [], responsavelId: null, equipeId: null };

/** A9: as equipes escolhidas, a `equipeId` primeiro, sem repetir */
export const equipesDoValor = (v: Pick<ValorTecnicos, "equipeId" | "equipeIds">): string[] =>
  [...new Set([v.equipeId, ...(v.equipeIds ?? [])].filter((x): x is string => !!x))];

const comEquipes = (v: ValorTecnicos, ids: string[]): ValorTecnicos => {
  const { equipeIds: _antes, ...resto } = v;
  return { ...resto, equipeId: ids[0] ?? null, ...(ids.length > 1 && { equipeIds: ids }) };
};

/**
 * A9: SOMA uma equipe ao que já está escolhido (os membros aptos entram, sem repetir). Sem ninguém ainda, é a própria
 * equipe (o líder como responsável); com gente, o responsável continua.
 */
export function somarEquipe(v: ValorTecnicos, eq: EquipeOpcao, tecnicos: TecnicoOpcao[], tipoOsId?: string): ValorTecnicos {
  const daEquipe = valorDaEquipe(eq, tecnicos, tipoOsId);
  if (!v.tecnicoIds.length && !equipesDoValor(v).length) return daEquipe;
  const ids = [...new Set([...v.tecnicoIds, ...daEquipe.tecnicoIds])];
  return comEquipes({ ...v, tecnicoIds: ids, responsavelId: v.responsavelId ?? daEquipe.responsavelId }, [...equipesDoValor(v), eq.id]);
}

/**
 * A9: TIRA uma equipe: saem os membros dela que não são de outra equipe que continua (quem é de duas equipes fica).
 * O responsável que sair passa ao primeiro que ficou.
 */
export function tirarEquipe(v: ValorTecnicos, equipeId: string, equipes: EquipeOpcao[]): ValorTecnicos {
  const restantes = equipesDoValor(v).filter((id) => id !== equipeId);
  const membros = (id: string) => { const e = equipes.find((x) => x.id === id); return e ? [e.liderId, ...e.membroIds].filter(Boolean) as string[] : []; };
  const ficam = new Set(restantes.flatMap(membros));
  const saem = new Set(membros(equipeId).filter((m) => !ficam.has(m)));
  const ids = v.tecnicoIds.filter((t) => !saem.has(t));
  return comEquipes({ ...v, tecnicoIds: ids, responsavelId: v.responsavelId && ids.includes(v.responsavelId) ? v.responsavelId : ids[0] ?? null }, restantes);
}

/**
 * O "quem executa" de uma equipe: os membros cadastrados e aptos no tipo de OS, com o líder como
 * responsável (ou o primeiro apto). Fora do componente para o seletor e a sugestão de abertura
 * caírem exatamente no mesmo resultado.
 */
export function valorDaEquipe(eq: EquipeOpcao, tecnicos: TecnicoOpcao[], tipoOsId?: string): ValorTecnicos {
  const porId = new Map(tecnicos.map((t) => [t.id, t]));
  const apto = (id: string) => !tipoOsId || (porId.get(id)?.competencias ?? []).some((c) => c.id === tipoOsId);
  const todos = [...new Set([eq.liderId, ...eq.membroIds].filter(Boolean) as string[])].filter((m) => porId.has(m));
  const aptos = todos.filter(apto);
  const resp = eq.liderId && aptos.includes(eq.liderId) ? eq.liderId : aptos[0] ?? null;
  return { tecnicoIds: aptos, responsavelId: resp, equipeId: eq.id };
}

/** QA-36: quem está na atividade sem a competência no tipo de OS (os que travam o salvar), na ordem da escolha */
export function semCompetenciaNoTipo(v: Pick<ValorTecnicos, "tecnicoIds">, tecnicos: TecnicoOpcao[], tipoOsId?: string): TecnicoOpcao[] {
  if (!tipoOsId) return [];
  const porId = new Map(tecnicos.map((t) => [t.id, t]));
  return v.tecnicoIds.map((id) => porId.get(id)).filter((t): t is TecnicoOpcao => !!t && !(t.competencias ?? []).some((c) => c.id === tipoOsId));
}

/** QA-36: a mensagem única de quem não tem a competência (no seletor ao escolher; no campo ao tentar salvar) */
export const msgSemCompetencia = (nomes: string[]) => `Sem competência neste tipo de OS: ${nomes.join(", ")}. Remova ou troque o tipo de OS.`;

/** Valor inicial a partir de uma atividade já salva (responsável + demais + equipe). */
export function valorDaAtividade(a: any): ValorTecnicos {
  const resp = a?.tecnico?.id ?? a?.tecnicoId ?? null;
  const outros = (a?.tecnicosEquipe ?? []).map((t: any) => t.tecnico?.id ?? t.tecnicoId).filter(Boolean);
  const base: ValorTecnicos = { tecnicoIds: [resp, ...outros].filter(Boolean), responsavelId: resp, equipeId: a?.equipe?.id ?? a?.equipeId ?? null };
  // A9: as outras equipes escolhidas (a lista vem em `equipes`)
  const todas = (a?.equipes ?? []).map((e: any) => e.equipe?.id ?? e.equipeId).filter(Boolean) as string[];
  return todas.length > 1 ? comEquipes(base, equipesDoValor({ equipeId: base.equipeId, equipeIds: todas })) : base;
}

/** Os nomes que a própria atividade já traz (o responsável e os outros colaboradores) */
export function conhecidosDaAtividade(a: any): Conhecidos {
  const pessoas = [a?.tecnico, ...(a?.tecnicosEquipe ?? []).map((t: any) => t.tecnico && { id: t.tecnicoId, ...t.tecnico })];
  return Object.fromEntries(pessoas.filter((p) => p?.id && p.nome).map((p) => [p.id, { nome: p.nome as string, avatar: p.avatar ?? null }]));
}

/**
 * Corpo para a API (POST/PUT da atividade). A9: com duas equipes ou mais, `equipeIds` com todas; com uma ou nenhuma,
 * o formato de sempre (o servidor lê a `equipeId` sozinha como a lista inteira)
 */
export function corpoTecnicos(v: ValorTecnicos) {
  const equipeIds = equipesDoValor(v);
  return { tecnicoIds: v.tecnicoIds, responsavelId: v.responsavelId, equipeId: v.equipeId, ...(equipeIds.length > 1 && { equipeIds }) };
}

/**
 * Técnicos da atividade num CAMPO SÓ de busca: digitar acha equipes (pelo nome ou por um integrante) e
 * colaboradores. Escolher uma EQUIPE preenche os membros, com o líder como responsável; escolher um
 * colaborador o adiciona. O cadastro rápido (#9/#10) fica no rodapé da lista.
 * Respeita a competência: com tipo de OS, só entra quem tem competência nele.
 */
export function SeletorTecnicos({ tecnicos, equipes, tipoOsId, valor, onChange, carregando, onTecnicoCriado, onCompetencia, conhecidos, cartoes = false, jaTrocando = false, enxuto = false, doContrato }: {
  tecnicos: TecnicoOpcao[];
  equipes: EquipeOpcao[];
  tipoOsId: string;
  valor: ValorTecnicos;
  onChange: (v: ValorTecnicos) => void;
  carregando?: boolean;
  onTecnicoCriado?: (t: TecnicoOpcao) => void;
  /** UX-8 (Y6): competência habilitada inline — o pai anota no estado para o técnico aparecer */
  onCompetencia?: (tecnicoId: string) => void;
  /** Os nomes que a atividade já trouxe (enquanto a lista carrega, e de quem foi inativado depois) */
  conhecidos?: Conhecidos;
  /** Editar atividade, como no Field: a equipe, o cartão do responsável ("Trocar") e a lista dos outros colaboradores */
  cartoes?: boolean;
  /** Com `cartoes`: a lista do responsável já nasce aberta (a pessoa acabou de tocar em "Trocar técnico") */
  jaTrocando?: boolean;
  /** Nova OS, como no Field: uma linha curta e o atalho de habilitar só ao pedir */
  enxuto?: boolean;
  /** A equipe e a reserva do contrato da OS: no topo da lista, com a etiqueta */
  doContrato?: EquipesDoContrato | null;
}) {
  const podeGerenciar = usePodeCriar(TECNICO.permissao);
  const [habilitando, setHabilitando] = useState(false);

  async function habilitarCompetencia(tecnicoId: string) {
    if (!tecnicoId || !tipoOsId) return;
    setHabilitando(true);
    try {
      const r = await fetch(`/api/tecnicos/${tecnicoId}/competencias`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tipoOsId }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível habilitar a competência. Tente de novo.", "erro"); return; }
      onCompetencia?.(tecnicoId);
      // Integrante da equipe escolhida que tinha ficado de fora: habilitado, entra na atividade
      if (foraDaEquipe.includes(tecnicoId)) adicionar(tecnicoId);
      toast("Colaborador habilitado neste tipo de OS.", "sucesso");
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setHabilitando(false); }
  }
  const porId = useMemo(() => new Map(tecnicos.map((t) => [t.id, t])), [tecnicos]);
  const pessoa = (id: string) => porId.get(id) ?? conhecidos?.[id];
  // Enquanto a lista não chega, ninguém é acusado de não ter a competência
  const temCompetencia = (id: string) => !tipoOsId || (!!carregando && !porId.has(id)) || (porId.get(id)?.competencias ?? []).some((c) => c.id === tipoOsId);
  // A9: todas as equipes escolhidas (as ativas, que estão na lista)
  const escolhidas = equipesDoValor(valor);
  const equipesSel = escolhidas.map((id) => equipes.find((e) => e.id === id)).filter((e): e is EquipeOpcao => !!e);
  // A equipe desta atividade foi inativada depois: ela não entra mais na lista (só ativas), mas o
  // vínculo continua — o seletor diz isso em vez de parecer que não há equipe nenhuma.
  const equipeInativada = !carregando && escolhidas.length > 0 && equipesSel.length < escolhidas.length;

  function usarEquipe(id: string) {
    // "Sem equipe": tira as equipes e mantém as pessoas
    if (!id) { onChange(comEquipes(valor, [])); return; }
    // A equipe já escolhida sai (com os membros que não são de outra escolhida); a nova SOMA (A9)
    if (escolhidas.includes(id)) { onChange(tirarEquipe(valor, id, equipes)); return; }
    const eq = equipes.find((e) => e.id === id);
    if (!eq) return;
    onChange(somarEquipe(valor, eq, tecnicos, tipoOsId));
  }
  function adicionar(id: string) {
    if (!id || valor.tecnicoIds.includes(id)) return;
    onChange({ ...valor, tecnicoIds: [...valor.tecnicoIds, id], responsavelId: valor.responsavelId ?? id });
  }
  function remover(id: string) {
    const ids = valor.tecnicoIds.filter((t) => t !== id);
    onChange({ ...valor, tecnicoIds: ids, responsavelId: valor.responsavelId === id ? ids[0] ?? null : valor.responsavelId });
  }

  // Membros das equipes escolhidas que ficaram de fora por falta de competência
  const foraDaEquipe = [...new Set(equipesSel.flatMap((e) => [e.liderId, ...e.membroIds].filter(Boolean) as string[]))]
    .filter((m) => porId.has(m) && !temCompetencia(m) && !valor.tecnicoIds.includes(m));
  const semCompetencia = semCompetenciaNoTipo(valor, tecnicos, tipoOsId);
  // Quem não aparece por falta de competência no tipo de OS (para não parecer que "não há técnicos")
  const ocultos = tipoOsId ? tecnicos.filter((t) => !temCompetencia(t.id) && !valor.tecnicoIds.includes(t.id)) : [];
  const ocultosCompetencia = ocultos.length;
  // QA-36: o atalho de habilitar começa por quem trava a atividade (escolhido e sem a competência), depois os ocultos
  const opcoesHabilitar = [
    ...semCompetencia.map((t) => ({ value: t.id, label: `${t.nome} (nesta atividade)` })),
    ...ocultos.filter((t) => foraDaEquipe.includes(t.id)).map((t) => ({ value: t.id, label: `${t.nome} (da equipe escolhida)` })),
    ...ocultos.filter((t) => !foraDaEquipe.includes(t.id)).map((t) => ({ value: t.id, label: t.nome })),
  ];
  // QA-36: com o campo já acusando o erro (ao salvar), a mensagem fica só lá; aqui ela aparece ao escolher
  const campoComErro = !!useCampo()?.invalido;

  const [trocando, setTrocando] = useState(jaTrocando);
  const [adicionando, setAdicionando] = useState(false);
  const [verCompetencias, setVerCompetencias] = useState(false);
  const criar = async (v: Record<string, string>) => {
    // Já habilita no tipo de OS da atividade (senão o filtro de competência o esconderia)
    const t = await TECNICO.criar(v, tipoOsId || undefined);
    onTecnicoCriado?.({ id: t.id, nome: t.nome, competencias: tipoOsId ? [{ id: tipoOsId }] : [] });
    return { value: t.id, label: t.nome };
  };
  // Lista vazia porque todos os aptos já estão na atividade: não é "nenhum cadastrado"
  const textoVazio = valor.tecnicoIds.length && tecnicos.some((t) => valor.tecnicoIds.includes(t.id))
    ? (tipoOsId ? "Todos os colaboradores habilitados neste tipo de OS já estão na atividade" : "Todos os colaboradores já estão na atividade")
    : (ocultos.length ? "Nenhum colaborador habilitado neste tipo de OS" : "Nenhum técnico cadastrado");
  const contexto = tipoOsId ? "habilitado neste tipo de OS" : undefined;
  const nomeDe = (id: string) => porId.get(id)?.nome;
  // As do contrato no alto, mesmo sem ninguém apto no tipo de OS: o aviso vem na opção, antes de escolher e de salvar
  const noTopo: NoTopo[] = ([[doContrato?.equipe, ETIQUETA_TITULAR], [doContrato?.reserva, ETIQUETA_RESERVA]] as const).flatMap(([e, etiqueta]): NoTopo[] => {
    if (!e) return [];
    if (e.tipo === "tecnico") return porId.has(e.id) && !valor.tecnicoIds.includes(e.id) ? [{ tipo: "colaborador", id: e.id, etiqueta, semApto: !temCompetencia(e.id) }] : [];
    const eq = equipes.find((x) => x.id === e.id);
    return eq ? [{ tipo: "equipe", id: e.id, etiqueta, semApto: !!tipoOsId && !carregando && !valorDaEquipe(eq, tecnicos, tipoOsId).tecnicoIds.length }] : [];
  });

  /** "Trocar": o escolhido entra no lugar do responsável, que sai da atividade */
  function trocarResponsavel(id: string) {
    const antes = valor.responsavelId;
    const outros = valor.tecnicoIds.filter((t) => t !== antes && t !== id);
    onChange({ ...valor, tecnicoIds: [id, ...outros], responsavelId: id });
    setTrocando(false);
  }

  // Quem trava a atividade (escolhido sem a competência, ou equipe em que ninguém a tem) abre o atalho: é a saída do erro
  const equipeVazia = equipesSel.length > 0 && !valor.tecnicoIds.length;
  const mostrarAtalho = !enxuto || verCompetencias || semCompetencia.length > 0 || equipeVazia;
  const habilitar = opcoesHabilitar.length > 0 && (
    <div data-ocultos-competencia className="text-[11px] text-ink-muted space-y-1.5">
      {ocultosCompetencia > 0 && enxuto && (
        <p className="flex items-center gap-1 flex-wrap">
          {ocultosCompetencia} {ocultosCompetencia > 1 ? "colaboradores" : "colaborador"} sem competência neste tipo de OS
          <Dica rotulo="Competência" texto="Quem não tem a competência não aparece na lista. Ela também se habilita em Colaboradores › Competências." />
          {podeGerenciar && onCompetencia && !mostrarAtalho && (
            <button type="button" onClick={() => setVerCompetencias(true)} className="font-semibold text-acento hover:underline" data-abrir-habilitar>Habilitar</button>
          )}
        </p>
      )}
      {ocultosCompetencia > 0 && !enxuto && (
        <p>
          {ocultosCompetencia} colaborador{ocultosCompetencia > 1 ? "es" : ""} fora da lista: este tipo de OS não está marcado em{" "}
          <a href="/colaboradores" target="_blank" rel="noreferrer" className="font-semibold text-primary-600 hover:underline">Colaboradores › Habilidades</a>.
        </p>
      )}
      {/* Y6: saída INLINE — habilita a competência sem abandonar o formulário (quem pode gerenciar colaboradores).
          Fora do contexto do campo: o erro de "quem executa" não pinta este atalho de vermelho */}
      {mostrarAtalho && podeGerenciar && onCompetencia && (
        <CampoCtx.Provider value={null}>
          <BuscaSelect
            rotulo="Habilitar um colaborador neste tipo de OS" atributos={{ "data-habilitar-competencia": "" }}
            value="" disabled={habilitando} onChange={(v) => void habilitarCompetencia(v)}
            placeholder={habilitando ? "Habilitando…" : "＋ Habilitar um colaborador…"}
            className="[&>button]:border-dashed [&>button]:border-primary-300 [&>button]:text-primary-700 [&>button]:text-xs [&>button]:font-semibold"
            options={opcoesHabilitar}
          />
        </CampoCtx.Provider>
      )}
    </div>
  );
  const avisos = (
    <>
      {foraDaEquipe.length > 0 && (
        <p data-fora-equipe className="flex items-start gap-1.5 text-xs text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-2.5 py-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          Ficaram de fora, sem habilitação neste tipo de OS: {foraDaEquipe.map((id) => porId.get(id)?.nome).join(", ")}.
        </p>
      )}
      {semCompetencia.length > 0 && !campoComErro && (
        <p data-sem-competencia className="flex items-start gap-1.5 text-xs text-atrasado-texto bg-atrasado-claro border border-atrasado/20 rounded-lg px-2.5 py-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          {msgSemCompetencia(semCompetencia.map((t) => t.nome))}
        </p>
      )}
    </>
  );

  if (cartoes) {
    const resp = valor.responsavelId;
    const outros = valor.tecnicoIds.filter((id) => id !== resp);
    const aptos = tecnicos.filter((t) => temCompetencia(t.id));
    const mostrarCompetencias = verCompetencias || semCompetencia.length > 0 || equipeVazia;
    return (
      <div className="space-y-4" data-seletor-tecnicos data-atribuicao-cartoes>
        {(carregando || equipes.length > 0 || escolhidas.length > 0) && (
          <div className="space-y-1">
            <p className="text-xs font-semibold text-ink-muted">Equipe</p>
            <BuscaQuemExecuta so="equipe" equipes={equipes} colaboradores={[]} nomeDe={nomeDe} valor={valor} inativada={equipeInativada} carregando={carregando}
              textoVazio="Nenhuma equipe cadastrada" noTopo={noTopo} onEquipe={usarEquipe} onColaborador={adicionar} contexto={contexto} criar={criar} />
          </div>
        )}

        <div className="space-y-1">
          <p className="text-xs font-semibold text-ink-muted flex items-center gap-1">
            Responsável
            {tipoOsId && <Dica rotulo="Colaboradores da lista" lado="direita" texto="Só aparecem colaboradores habilitados neste tipo de OS." />}
          </p>
          {resp && (
            <div data-cartao-responsavel={resp}
              className={cn("flex items-center gap-3 rounded-lg border px-3 py-2.5", temCompetencia(resp) ? "border-surface-border bg-white" : "border-atrasado/40 bg-atrasado-claro")}>
              <PessoaDaAtividade pessoa={pessoa(resp)} telefone={porId.get(resp)?.telefone} carregando={carregando} tamanho={36} />
              <Button type="button" variant="secondary" size="sm" onClick={() => setTrocando((v) => !v)} aria-expanded={trocando} data-trocar-responsavel>Trocar</Button>
            </div>
          )}
          {(!resp || trocando) && (
            <BuscaQuemExecuta key={resp ?? "sem"} so="colaborador" abrirJa={trocando} onFechado={() => setTrocando(false)}
              rotulo="Responsável: pesquisar colaborador" placeholder="Escolher o responsável…" equipes={[]} colaboradores={aptos.filter((t) => t.id !== resp)}
              nomeDe={nomeDe} valor={valor} carregando={carregando} textoVazio={textoVazio} noTopo={noTopo} onEquipe={usarEquipe} onColaborador={trocarResponsavel} contexto={contexto} criar={criar} />
          )}
        </div>

        {resp && (
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-ink-muted" data-titulo-outros>Outros colaboradores ({outros.length}{outros.length <= OUTROS_ESPERADOS ? `/${OUTROS_ESPERADOS}` : ""})</p>
            {outros.length > 0 && (
              <ul className="divide-y divide-surface-linha rounded-lg border border-surface-border bg-white" data-outros-colaboradores>
                {outros.map((id) => {
                  const nome = pessoa(id)?.nome ?? "Colaborador";
                  return (
                    <li key={id} data-tecnico-chip={id} className={cn("flex items-center gap-2 px-3 py-2", !temCompetencia(id) && "bg-atrasado-claro")}>
                      <PessoaDaAtividade pessoa={pessoa(id)} carregando={carregando} tamanho={28} />
                      <button type="button" onClick={() => onChange({ ...valor, responsavelId: id })} aria-label={`Tornar ${nome} responsável`} data-tornar-responsavel
                        className="shrink-0 text-xs font-medium px-1.5 py-1 rounded text-ink-muted hover:text-ink hover:bg-surface-alt max-lg:min-h-11">
                        Tornar responsável
                      </button>
                      <button type="button" onClick={() => remover(id)} title="Remover" aria-label={`Remover ${nome}`}
                        className="shrink-0 p-1 rounded text-ink-subtle hover:text-atrasado max-lg:min-w-11 max-lg:min-h-11 max-lg:inline-flex max-lg:items-center max-lg:justify-center">
                        <X className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {adicionando ? (
              <BuscaQuemExecuta so="colaborador" abrirJa onFechado={() => setAdicionando(false)} rotulo="Outros colaboradores: pesquisar colaborador" placeholder="Pesquisar colaborador…"
                equipes={[]} colaboradores={aptos.filter((t) => !valor.tecnicoIds.includes(t.id))} nomeDe={nomeDe} valor={valor} carregando={carregando} textoVazio={textoVazio}
                noTopo={noTopo} onEquipe={usarEquipe} onColaborador={adicionar} contexto={contexto} criar={criar} />
            ) : (
              <button type="button" onClick={() => setAdicionando(true)} data-adicionar-colaboradores
                className="inline-flex items-center gap-1 text-sm font-semibold text-acento hover:underline max-lg:min-h-11">
                <Plus className="w-4 h-4" aria-hidden="true" /> Adicionar colaboradores
              </button>
            )}
          </div>
        )}

        {/* A competência só ocupa a tela quando trava o salvar; fora isso, fica atrás do link */}
        {mostrarCompetencias ? habilitar : ocultosCompetencia > 0 && (
          <button type="button" onClick={() => setVerCompetencias(true)} className="block text-xs font-medium text-ink-muted underline-offset-2 hover:underline max-lg:min-h-11" data-ver-competencias>
            Colaborador fora da lista
          </button>
        )}
        {avisos}
      </div>
    );
  }

  return (
    <div className="space-y-2.5" data-seletor-tecnicos>
      <BuscaQuemExecuta
        equipes={equipes} nomeDe={nomeDe} valor={valor} inativada={equipeInativada} carregando={carregando}
        colaboradores={tecnicos.filter((t) => !valor.tecnicoIds.includes(t.id) && temCompetencia(t.id))}
        textoVazio={textoVazio}
        noTopo={noTopo} onEquipe={usarEquipe} onColaborador={adicionar} contexto={contexto} criar={criar}
      />

      {valor.tecnicoIds.length > 0 && (
        <ul className="flex flex-wrap gap-1.5 max-lg:gap-y-3" data-tecnicos-escolhidos>
          {/* Celular: o X e o Tornar responsável com 44 px de toque (a margem negativa segura a altura do chip) e mais
              folga entre as linhas; no computador, igual */}
          {valor.tecnicoIds.map((id) => {
            const t = pessoa(id); const resp = valor.responsavelId === id; const apto = temCompetencia(id);
            return (
              <li key={id} data-tecnico-chip={id} data-responsavel={resp || undefined}
                className={cn("inline-flex items-center gap-1.5 pl-1 pr-1.5 py-1 rounded-full border text-sm",
                  !apto ? "border-atrasado/40 bg-atrasado-claro text-atrasado-texto" : resp ? "border-atencao/40 bg-atencao-claro text-ink" : "border-surface-border bg-white text-ink")}>
                {t || !carregando ? <>
                  <AvatarTecnico nome={t?.nome ?? "Colaborador"} fotoUrl={t?.avatar} size={22} />
                  <span className="break-words" title={t?.nome}>{t?.nome ?? "Colaborador"}</span>
                </> : <EsqueletoPessoa tamanho={22} />}
                {/* O responsável: selo de texto; com mais de um escolhido, os outros podem passar a ser */}
                {resp
                  ? valor.tecnicoIds.length > 1 && <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-atencao/15 text-atencao-texto" data-selo-responsavel>Responsável</span>
                  : (
                    <button type="button" onClick={() => onChange({ ...valor, responsavelId: id })} aria-label={`Tornar ${t?.nome} responsável`} data-tornar-responsavel
                      className="text-[11px] font-medium px-1.5 py-0.5 rounded text-ink-muted hover:text-ink hover:bg-surface-alt max-lg:min-h-11 max-lg:-my-2 max-lg:inline-flex max-lg:items-center">
                      Tornar responsável
                    </button>
                  )}
                <button type="button" onClick={() => remover(id)} title="Remover" aria-label={`Remover ${t?.nome}`} className="p-0.5 rounded text-ink-subtle hover:text-atrasado max-lg:min-w-11 max-lg:min-h-11 max-lg:-my-2 max-lg:-mr-1 max-lg:inline-flex max-lg:items-center max-lg:justify-center"><X className="w-3.5 h-3.5" /></button>
              </li>
            );
          })}
        </ul>
      )}

      {/* QA-44: nada de "Obrigatório" antes de tentar salvar (o asterisco do rótulo diz isso; a falta acusa no campo ao salvar) */}
      {(valor.tecnicoIds.length > 1 || (tipoOsId && !enxuto)) && (
        <p className="text-[11px] text-ink-subtle" data-dica-quem-executa>
          {valor.tecnicoIds.length > 1
            ? "Todos podem executar e concluir a atividade; o responsável responde por ela."
            : "Apenas colaboradores habilitados neste tipo de OS."}
        </p>
      )}
      {habilitar}
      {avisos}
    </div>
  );
}

/** Enquanto o nome não chega: a forma de uma pessoa (nunca um nome provisório) */
function EsqueletoPessoa({ tamanho }: { tamanho: number }) {
  return (
    <span className="inline-flex items-center gap-2 animate-pulse" aria-label="Carregando" role="status" data-esqueleto-pessoa>
      <span className="rounded-full bg-surface-border shrink-0" style={{ width: tamanho, height: tamanho }} />
      <span className="h-3 w-24 rounded bg-surface-border" />
    </span>
  );
}

/** A foto, o nome e, no responsável, o telefone */
function PessoaDaAtividade({ pessoa: p, telefone, carregando, tamanho }: { pessoa?: { nome: string; avatar?: string | null }; telefone?: string | null; carregando?: boolean; tamanho: number }) {
  if (!p && carregando) return <span className="flex-1 min-w-0"><EsqueletoPessoa tamanho={tamanho} /></span>;
  const nome = p?.nome ?? "Colaborador";
  return (
    <span className="flex-1 min-w-0 flex items-center gap-2.5">
      <AvatarTecnico nome={nome} fotoUrl={p?.avatar} size={tamanho} title="" />
      <span className="min-w-0">
        <span className="block text-sm font-medium text-ink break-words" data-nome-pessoa>{nome}</span>
        {telefone && <span className="block text-xs text-ink-muted">{telefone}</span>}
      </span>
    </span>
  );
}

/** Líder primeiro, depois os demais (sem repetir), só quem está na lista de colaboradores. */
export function integrantesDaEquipe(e: EquipeOpcao, nomeDe: (id: string) => string | undefined): string[] {
  return [...new Set([e.liderId, ...e.membroIds].filter(Boolean) as string[])]
    .map((id) => nomeDe(id)).filter((n): n is string => !!n);
}

const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Uma opção que sobe para o topo da lista: a equipe (ou o colaborador) do contrato e a reserva */
interface NoTopo { tipo: "equipe" | "colaborador"; id: string; etiqueta: string; semApto: boolean }
type DoContrato = { doContrato?: Pick<NoTopo, "etiqueta" | "semApto"> };
type OpcaoQuem =
  | { tipo: "sem-equipe"; id: ""; nome: string; doContrato?: undefined }
  | ({ tipo: "equipe"; id: string; nome: string; integrantes: string[]; cor: string | null } & DoContrato)
  | ({ tipo: "colaborador"; id: string; nome: string } & DoContrato);

/**
 * QUEM EXECUTA num campo só: o botão abre a lista com a BUSCA já focada; digitar filtra as equipes (pelo nome
 * ou por um integrante) e os colaboradores. Cada equipe mostra, discretos embaixo, os integrantes. Teclado:
 * setas andam, Enter escolhe, Esc fecha e devolve o foco ao botão. "Novo colaborador" no rodapé (cadastro
 * rápido, com o texto digitado como nome). Sem equipe nem colaborador para oferecer: o aviso com "Cadastrar agora".
 */
function BuscaQuemExecuta({ equipes, colaboradores, noTopo, nomeDe, valor, inativada, carregando, textoVazio, onEquipe, onColaborador, contexto, criar, so, abrirJa = false, onFechado, rotulo, placeholder: textoDoCampo }: {
  equipes: EquipeOpcao[];
  /** Os colaboradores que ainda podem entrar (aptos no tipo de OS e fora da atividade) */
  colaboradores: TecnicoOpcao[];
  /** As do contrato, na ordem: a equipe e a reserva */
  noTopo?: NoTopo[];
  nomeDe: (id: string) => string | undefined;
  valor: ValorTecnicos;
  /** A equipe escolhida foi inativada: o botão avisa (ela não está entre as opções) */
  inativada?: boolean;
  carregando?: boolean;
  textoVazio: string;
  onEquipe: (id: string) => void;
  onColaborador: (id: string) => void;
  contexto?: string;
  criar: (v: Record<string, string>) => Promise<{ value: string; label: string }>;
  /** Editar atividade: um campo só de equipes, ou só de colaboradores */
  so?: "equipe" | "colaborador";
  /** Já nasce aberto, com a busca focada ("Trocar", "Adicionar colaboradores") */
  abrirJa?: boolean;
  /** Fechou (escolheu, Esc ou clique fora) */
  onFechado?: () => void;
  rotulo?: string;
  placeholder?: string;
}) {
  const podeCriar = usePodeCriar(TECNICO.permissao) && so !== "equipe";
  const [aberto, setAberto] = useState(abrirJa);
  const [busca, setBusca] = useState("");
  const [ativo, setAtivo] = useState(0);
  const [cadastro, setCadastro] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const botaoRef = useRef<HTMLButtonElement>(null);
  const buscaRef = useRef<HTMLInputElement>(null);
  const listaRef = useRef<HTMLUListElement>(null);
  const idLista = useId();

  // A9: as equipes escolhidas (uma ou mais)
  const escolhidas = so === "colaborador" ? [] : equipesDoValor(valor);
  const equipesSel = escolhidas.map((id) => equipes.find((e) => e.id === id)).filter((e): e is EquipeOpcao => !!e);
  const temEquipe = escolhidas.length > 0;
  const chaveTopo = (noTopo ?? []).map((t) => `${t.tipo}:${t.id}:${t.semApto}`).join("|");
  const todas = useMemo<OpcaoQuem[]>(() => {
    const topo = (noTopo ?? []).filter((t) => !so || t.tipo === so), subiu = (tipo: NoTopo["tipo"], id: string) => topo.some((t) => t.tipo === tipo && t.id === id);
    const daEquipe = (e: EquipeOpcao) => ({ tipo: "equipe" as const, id: e.id, nome: e.nome, integrantes: integrantesDaEquipe(e, nomeDe), cor: e.cor });
    return [
    ...(temEquipe ? [{ tipo: "sem-equipe" as const, id: "" as const, nome: valor.tecnicoIds.length ? "Sem equipe (colaboradores avulsos)" : "Nenhuma equipe" }] : []),
    ...topo.flatMap((t): OpcaoQuem[] => {
      const doContrato = { etiqueta: t.etiqueta, semApto: t.semApto };
      if (t.tipo === "colaborador") return [{ tipo: "colaborador", id: t.id, nome: nomeDe(t.id) ?? "Colaborador", doContrato }];
      const e = equipes.find((x) => x.id === t.id);
      return e ? [{ ...daEquipe(e), doContrato }] : [];
    }),
    ...equipes.filter((e) => !subiu("equipe", e.id)).map(daEquipe),
    ...colaboradores.filter((t) => !subiu("colaborador", t.id)).map((t) => ({ tipo: "colaborador" as const, id: t.id, nome: t.nome })),
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [equipes, colaboradores, nomeDe, temEquipe, valor.tecnicoIds.length, chaveTopo, so]);
  const opcoes = useMemo(() => {
    const q = semAcento(busca.trim());
    if (!q) return todas;
    return todas.filter((o) => o.tipo !== "sem-equipe" && semAcento(`${o.nome} ${o.tipo === "equipe" ? o.integrantes.join(" ") : ""}`).includes(q));
  }, [todas, busca]);

  useEffect(() => {
    if (!aberto) return;
    function fora(e: MouseEvent) { if (ref.current && !ref.current.contains(e.target as Node)) { setAberto(false); onFechado?.(); } }
    document.addEventListener("mousedown", fora);
    buscaRef.current?.focus();
    buscaRef.current?.setSelectionRange(busca.length, busca.length);
    listaRef.current?.parentElement?.scrollIntoView?.({ block: "nearest" });
    return () => document.removeEventListener("mousedown", fora);
  }, [aberto]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (aberto) listaRef.current?.querySelector(`[data-indice="${ativo}"]`)?.scrollIntoView?.({ block: "nearest" });
  }, [aberto, ativo]);

  /** `letra`: a primeira digitada com a lista fechada, que já pesquisa */
  function abrir(letra = "") {
    setBusca(letra);
    setAtivo(letra ? 0 : Math.max(0, todas.findIndex((o) => o.tipo === "equipe" && escolhidas.includes(o.id))));
    setAberto(true);
  }
  function fechar(foco = true) {
    // O botão fica escondido com a lista aberta, e escondido não recebe foco: a tela atualiza antes
    if (foco) { flushSync(() => { setAberto(false); setBusca(""); }); botaoRef.current?.focus(); } else { setAberto(false); setBusca(""); }
    onFechado?.();
  }
  /** Pelo Enter, o foco segue para o próximo campo; pelo mouse e pelo toque, fica neste */
  function escolher(o: OpcaoQuem | undefined, peloTeclado = false) {
    if (!o) return;
    if (o.tipo === "colaborador") onColaborador(o.id); else onEquipe(o.id);
    fechar();
    if (peloTeclado) seguirParaOProximo(ref.current);
  }
  const noNovo = podeCriar && ativo === opcoes.length;
  // O foco volta ao campo antes de a janela abrir: é para ele que ela devolve ao fechar
  function cadastrarNovo() { const nome = busca.trim(); fechar(); setCadastro(nome); }
  function teclas(e: React.KeyboardEvent) {
    // A última parada das setas é o "Novo colaborador" do pé, para quem pode criar
    const ultimo = opcoes.length - (podeCriar ? 0 : 1);
    if (e.key === "ArrowDown") { e.preventDefault(); setAtivo((i) => Math.min(ultimo, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setAtivo((i) => Math.max(0, i - 1)); }
    else if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) { e.preventDefault(); if (noNovo) cadastrarNovo(); else escolher(opcoes[ativo], true); }
    else if (e.key === "Escape") { e.preventDefault(); fechar(); }
    else if (e.key === "Tab") fechar();
  }

  if (!carregando && !inativada && todas.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-surface-border bg-surface-page px-3 py-2.5 text-sm flex items-center justify-between gap-3 flex-wrap" data-seletor-equipe>
        <span className="text-ink-muted" data-vazio-seletor>{textoVazio}</span>
        {podeCriar && (
          <button type="button" onClick={() => setCadastro("")} className="inline-flex items-center gap-1 font-semibold text-primary-600 hover:text-primary-700">
            <Plus className="w-4 h-4" /> Cadastrar agora
          </button>
        )}
        <ModalNovoColaborador nome={cadastro} contexto={contexto} criar={criar} onFechar={() => setCadastro(null)} onCriado={onColaborador} />
      </div>
    );
  }

  // A9: com várias equipes, os nomes juntos e os integrantes de todas (sem repetir quem é de duas)
  const nIntegrantes = new Set(equipesSel.flatMap((e) => integrantesDaEquipe(e, nomeDe))).size;
  const equipeSel = equipesSel.length ? { nome: equipesSel.map((e) => e.nome).join(" + ") } : null;
  const oQue = so === "equipe" ? "equipe" : so === "colaborador" ? "colaborador" : "equipe ou colaborador";
  const placeholder = textoDoCampo ?? (so ? `Escolher ${oQue}…` : valor.tecnicoIds.length ? "Adicionar equipe ou colaborador…" : "Pesquisar equipe ou colaborador…");
  let grupoAnterior = "";
  return (
    <div ref={ref} className="relative" data-seletor-equipe data-busca-executor>
      {/* Fechado: o botão mostra a escolha. Aberto: no MESMO lugar, a caixa de pesquisa (um campo só) */}
      <button
        ref={botaoRef} type="button" aria-label={rotulo ?? `Quem executa: pesquisar ${oQue}`} aria-haspopup="listbox" aria-expanded={aberto}
        hidden={aberto}
        onClick={() => (aberto ? fechar(false) : abrir())}
        onKeyDown={(e) => { if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !aberto) { e.preventDefault(); abrir(); } else if (!aberto && ehDigitacao(e)) { e.preventDefault(); abrir(e.key); } }}
        className={cn("w-full flex items-center justify-between gap-2 bg-white border rounded-lg px-3 py-2.5 text-sm text-left transition-all",
          "focus:outline-none focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10",
          equipeSel ? "border-primary-300 bg-primary-50/40" : "border-surface-campo", aberto && "hidden")}
      >
        <span className="flex items-center gap-2 min-w-0">
          {equipeSel ? <Users className="w-4 h-4 shrink-0 text-ink-subtle" aria-hidden="true" /> : <Search className="w-4 h-4 shrink-0 text-ink-subtle" aria-hidden="true" />}
          {equipeSel ? (
            <span className="truncate text-ink" data-equipe-escolhida>
              {equipeSel.nome}<span className="text-ink-muted"> · {nIntegrantes} {nIntegrantes === 1 ? "integrante" : "integrantes"}</span>
            </span>
          ) : inativada
            ? <span className="truncate text-atencao-texto" data-equipe-inativada>Equipe inativada (mantida nesta atividade)</span>
            : <span className="truncate text-ink-subtle">{placeholder}</span>}
        </span>
        {carregando ? <Loader2 className="w-4 h-4 text-ink-subtle animate-spin shrink-0" aria-hidden="true" /> : <ChevronDown className="w-4 h-4 text-ink-subtle shrink-0" aria-hidden="true" />}
      </button>

      {aberto && (
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-subtle pointer-events-none" aria-hidden="true" />
          <input
            ref={buscaRef} value={busca} onChange={(e) => { setBusca(e.target.value); setAtivo(0); }} onKeyDown={teclas}
            role="combobox" aria-expanded aria-controls={idLista} aria-autocomplete="list"
            aria-activedescendant={opcoes[ativo] ? `${idLista}-${ativo}` : undefined}
            aria-label={rotulo ?? `Pesquisar ${oQue}`} placeholder={`Pesquisar ${oQue}…`} data-busca-quem-executa
            className="w-full bg-white border border-primary-500 ring-4 ring-primary-500/10 rounded-lg pl-9 pr-3 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus:outline-none"
          />
        </div>
      )}
      {aberto && (
        <div className="absolute z-40 left-0 right-0 top-full mt-1 bg-white border border-surface-border rounded-lg shadow-card-hover overflow-hidden">
          <ul ref={listaRef} id={idLista} role="listbox" aria-label="Equipes e colaboradores" className="max-h-72 overflow-y-auto py-1">
            {opcoes.length === 0 && <li role="presentation" className="px-3 py-3 text-xs text-ink-subtle italic">{carregando ? "Carregando…" : `Nenhuma equipe ou colaborador para “${busca.trim()}”.`}</li>}
            {opcoes.map((o, i) => {
              const escolhida = o.tipo === "equipe" ? escolhidas.includes(o.id) : false;
              const grupo = o.doContrato ? "Do contrato" : o.tipo === "colaborador" ? "Colaboradores" : o.tipo === "equipe" ? "Equipes" : "";
              const cabecalho = grupo && grupo !== grupoAnterior ? grupo : "";
              grupoAnterior = grupo || grupoAnterior;
              return (
                <Fragment key={`${o.tipo}-${o.id}`}>
                  {cabecalho && <li role="presentation" className="px-3 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle" data-grupo-quem-executa>{cabecalho}</li>}
                  <li
                    id={`${idLista}-${i}`} role="option" aria-selected={escolhida} data-indice={i}
                    {...(o.tipo === "colaborador" ? { "data-opcao-colaborador": o.id } : { "data-opcao-equipe": o.id || "sem-equipe" })}
                    onMouseEnter={() => setAtivo(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => escolher(o)}
                    className={cn("flex items-start gap-2 px-3 py-2 cursor-pointer text-sm",
                      i === ativo && "bg-primary-50", escolhida ? "text-primary-700 font-medium" : o.tipo === "sem-equipe" ? "text-ink-muted" : "text-ink")}
                  >
                    {o.tipo === "colaborador" ? <AvatarTecnico nome={o.nome} size={20} />
                      : o.tipo === "equipe" && o.cor ? <span className="w-2 h-2 mt-1.5 rounded-full shrink-0" style={{ backgroundColor: o.cor }} aria-hidden="true" />
                      : <span className="w-2 shrink-0" aria-hidden="true" />}
                    <span className="flex-1 min-w-0">
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="truncate">{o.nome}</span>
                        {o.doContrato && <span className="shrink-0 text-[11px] font-semibold px-1.5 py-0.5 rounded bg-primary-50 text-primary-700" data-etiqueta-contrato>{o.doContrato.etiqueta}</span>}
                      </span>
                      {o.doContrato?.semApto && <span className="block text-xs font-normal text-atencao-texto" data-sem-apto>Sem habilitação neste tipo de OS</span>}
                      {o.tipo === "equipe" && o.integrantes.length > 0 && (
                        <span className="block truncate text-xs font-normal text-ink-muted" data-integrantes title={o.integrantes.join(", ")}>
                          {o.integrantes.join(", ")}
                        </span>
                      )}
                    </span>
                    {escolhida && <Check className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />}
                  </li>
                </Fragment>
              );
            })}
          </ul>
          {podeCriar && (
            <button
              type="button" onClick={cadastrarNovo} data-novo-colaborador data-opcao-ativa={noNovo || undefined}
              className={cn(noNovo && "!bg-primary-50", "w-full flex items-center gap-2 px-3 py-2.5 max-lg:min-h-11 text-sm font-semibold text-primary-600 hover:bg-primary-50 border-t border-surface-border bg-surface-page")}
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              {busca.trim() && opcoes.length === 0 ? `Cadastrar “${busca.trim()}”` : "Novo colaborador"}
            </button>
          )}
        </div>
      )}
      <ModalNovoColaborador nome={cadastro} contexto={contexto} criar={criar} onFechar={() => setCadastro(null)} onCriado={onColaborador} />
    </div>
  );
}

/** O cadastro rápido de colaborador (o mesmo mini-cadastro dos outros seletores), já com o nome digitado. */
function ModalNovoColaborador({ nome, contexto, criar, onFechar, onCriado }: {
  /** null = fechado; texto = aberto com esse nome */
  nome: string | null;
  contexto?: string;
  criar: (v: Record<string, string>) => Promise<{ value: string; label: string }>;
  onFechar: () => void;
  onCriado: (id: string) => void;
}) {
  return (
    <CadastroRapidoModal
      aberto={nome !== null} onFechar={onFechar} titulo="Novo técnico" contexto={contexto}
      campos={TECNICO.campos} criar={criar} linkCadastroCompleto={TECNICO.link} valoresIniciais={nome ? { nome } : {}}
      onCriado={(o) => { onFechar(); onCriado(o.value); }}
    />
  );
}
