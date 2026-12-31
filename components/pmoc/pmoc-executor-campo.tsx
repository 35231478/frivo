"use client";

import { useEffect, useState } from "react";
import { Select } from "@/components/ui/select";
import { rotuloEquipe } from "@/lib/atividade-equipe";

/**
 * PMOC B-1 — o campo "Quem executa as OS": um técnico OU uma equipe, numa lista só (um jeito só de escolher). Usado no
 * plano (o padrão) e no item do cronograma (troca o padrão). O valor é codificado: "t:<id>", "e:<id>" ou "" (nenhum).
 */
export type OpcoesExecutor = { tecnicos: { id: string; nome: string }[]; equipes: { id: string; nome: string }[] };

export const codificarExecutor = (e: { tecnicoId?: string | null; equipeId?: string | null }) =>
  e.tecnicoId ? `t:${e.tecnicoId}` : e.equipeId ? `e:${e.equipeId}` : "";
export const decodificarExecutor = (v: string) => ({
  tecnicoId: v.startsWith("t:") ? v.slice(2) : null,
  equipeId: v.startsWith("e:") ? v.slice(2) : null,
});

/**
 * Técnicos ativos e equipes ativas; com o tipo de OS, só os técnicos com a competência e só as equipes com alguém que a
 * tenha (QA-35: antes as equipes vinham todas e o erro só aparecia em outra aba)
 */
export function useOpcoesExecutor(tipoOsId?: string | null, ligado = true): OpcoesExecutor & { carregando: boolean; falhou: boolean } {
  const [o, setO] = useState<OpcoesExecutor>({ tecnicos: [], equipes: [] });
  const [carregando, setCarregando] = useState(ligado);
  const [falhou, setFalhou] = useState(false);
  useEffect(() => {
    if (!ligado) return;
    let vivo = true;
    setCarregando(true);
    // null: a lista não veio (sem rede, erro do servidor). Não prova que o gravado foi inativado
    const lista = (r: Response) => (r.ok ? r.json() : null);
    Promise.all([
      fetch(`/api/tecnicos${tipoOsId ? `?tipoOsId=${encodeURIComponent(tipoOsId)}` : ""}`).then(lista).catch(() => null),
      fetch(`/api/equipes?resumo=1${tipoOsId ? `&tipoOsId=${encodeURIComponent(tipoOsId)}` : ""}`).then(lista).catch(() => null),
    ]).then(([t, e]) => {
      if (!vivo) return;
      const nomes = (l: unknown) => (Array.isArray(l) ? l.map((x: { id: string; nome: string }) => ({ id: x.id, nome: x.nome })) : []);
      setO({ tecnicos: nomes(t), equipes: nomes(e) });
      setFalhou(t === null || e === null);
    }).finally(() => vivo && setCarregando(false));
    return () => { vivo = false; };
  }, [tipoOsId, ligado]);
  return { ...o, carregando, falhou };
}

export function CampoExecutor({ valor, onChange, opcoes, vazio, disabled, rotulo, atual }: {
  valor: string; onChange: (v: string) => void; opcoes: OpcoesExecutor & { carregando?: boolean; falhou?: boolean }; vazio: string; disabled?: boolean; rotulo: string;
  /** O que está gravado e não voltou na lista (inativado, sem competência): fica visível, marcado só depois de a lista chegar */
  atual?: { valor: string; nome: string } | null;
}) {
  const conhecido = !valor || opcoes.tecnicos.some((t) => `t:${t.id}` === valor) || opcoes.equipes.some((e) => `e:${e.id}` === valor);
  return (
    <Select aria-label={rotulo} value={valor} onChange={(e) => onChange(e.target.value)} disabled={disabled} data-campo-executor>
      <option value="">{vazio}</option>
      {!conhecido && atual?.valor === valor && <option value={valor}>{opcoes.carregando || opcoes.falhou ? atual.nome : `${atual.nome} (indisponível)`}</option>}
      {opcoes.tecnicos.length > 0 && (
        <optgroup label="Técnico">
          {opcoes.tecnicos.map((t) => <option key={t.id} value={`t:${t.id}`}>{t.nome}</option>)}
        </optgroup>
      )}
      {opcoes.equipes.length > 0 && (
        <optgroup label="Equipe">
          {opcoes.equipes.map((e) => <option key={e.id} value={`e:${e.id}`}>{rotuloEquipe(e.nome)}</option>)}
        </optgroup>
      )}
    </Select>
  );
}
