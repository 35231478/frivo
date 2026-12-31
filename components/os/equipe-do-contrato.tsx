"use client";

import { useEffect, useRef, useState } from "react";
import { aplicarExecutor, temExecutor, VALOR_EXECUCAO_VAZIO, type OpcoesExecucao, type ValorExecucao } from "@/components/os/seletor-execucao";
import { equipesDoValor } from "@/components/os/seletor-tecnicos";
import { lerEquipesDoContrato, type EquipeDaOs, type EquipesDoContrato } from "@/lib/contratos/equipe-preventiva";

const NADA: EquipesDoContrato = { equipe: null, reserva: null, tipos: [] };

/**
 * A equipe e a reserva do contrato, para o topo de Quem executa. `de`: por onde o contrato é achado (a OS já aberta e o
 * plano da ocorrência não trazem o contrato para a tela). null = sem contrato, ou a resposta ainda não chegou
 */
export function useEquipesDoContrato(id: string | null | undefined, de: "contratoId" | "osId" | "pmocId" = "contratoId"): EquipesDoContrato | null {
  const pedido = id ? `${de}=${encodeURIComponent(id)}` : "";
  // A resposta vale para o contrato em que foi pedida; enquanto a nova não chega, nada muda
  const [resposta, setResposta] = useState<{ pedido: string; dados: EquipesDoContrato }>({ pedido: "", dados: NADA });
  useEffect(() => {
    if (!pedido) return;
    let vivo = true;
    fetch(`/api/contratos/equipe-da-os?${pedido}`)
      .then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((d) => { if (vivo) setResposta({ pedido, dados: lerEquipesDoContrato(d) }); });
    return () => { vivo = false; };
  }, [pedido]);
  return pedido && resposta.pedido === pedido ? resposta.dados : null;
}

const porque = (e: EquipeDaOs) => (e.ativa === false ? "cadastro inativo" : "sem colaborador apto neste tipo de OS");

/**
 * A OS já vem com a Equipe da preventiva do contrato e o veículo dela, nos tipos de OS com "Usar a equipe do contrato"
 * (Nova OS e aceite da solicitação); se ela não pode, com a reserva. Preenche o que está vazio ou o que ela mesma
 * preencheu: a escolha da pessoa fica. Trocou o contrato ou o tipo, o que veio do contrato acompanha; o tipo que não usa
 * (corretiva) volta a ficar livre, e as duas só aparecem no topo do seletor (`doContrato`).
 */
export function useEquipeDoContrato({ contratoId, tipoOsId, opcoes, valor, aplicar }: {
  contratoId: string; tipoOsId: string; opcoes: OpcoesExecucao; valor: ValorExecucao; aplicar: (v: ValorExecucao) => void;
}): { texto: string | null; doContrato: EquipesDoContrato | null } {
  const doContrato = useEquipesDoContrato(contratoId);
  const chave = contratoId && tipoOsId ? `${contratoId}|${tipoOsId}` : "";
  const tratada = useRef("");
  const posta = useRef("");
  const dela = !!posta.current && JSON.stringify(valor) === posta.current;
  const pronta = !opcoes.carregando && (!chave || !!doContrato);
  const usa = !!chave && !!doContrato?.tipos.includes(tipoOsId);
  const titular = usa ? doContrato!.equipe : null, reserva = usa ? doContrato!.reserva : null;
  const daTitular = pronta && titular ? aplicarExecutor(titular, opcoes, tipoOsId) : null;
  const daReserva = pronta && titular && !daTitular && reserva ? aplicarExecutor(reserva, opcoes, tipoOsId) : null;
  const sugestao = daTitular ?? daReserva;
  useEffect(() => {
    if (!pronta || tratada.current === chave) return;
    tratada.current = chave;
    if (temExecutor(valor) || equipesDoValor(valor).length) { if (!dela) return; }
    if (sugestao) { posta.current = JSON.stringify(sugestao); aplicar(sugestao); }
    else if (dela) { posta.current = ""; aplicar(VALOR_EXECUCAO_VAZIO); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pronta, chave]);

  // A lista de colaboradores que não chegou não prova que ninguém é apto: nada é dito
  if (!pronta || !titular || !opcoes.tecnicos.length) return { texto: null, doContrato };
  if (!sugestao) return { texto: `Do contrato: ${titular.nome}, ${porque(titular)}.`, doContrato };
  if (!dela) return { texto: null, doContrato };
  return { texto: daTitular ? `Do contrato: ${titular.nome}` : `Reserva do contrato: ${reserva!.nome}. ${titular.nome}: ${porque(titular)}.`, doContrato };
}

/** A linha embaixo de quem executa: de onde veio a equipe */
export const LinhaDoContrato = ({ texto }: { texto: string | null }) => (texto ? <p className="mt-1 text-xs text-ink-muted" data-equipe-do-contrato>{texto}</p> : null);
