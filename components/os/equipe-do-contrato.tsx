"use client";

import { useEffect, useRef, useState } from "react";
import { aplicarExecutor, temExecutor, VALOR_EXECUCAO_VAZIO, type OpcoesExecucao, type ValorExecucao } from "@/components/os/seletor-execucao";
import { equipesDoValor } from "@/components/os/seletor-tecnicos";
import { ehEquipeDaOs, type EquipeDaOs } from "@/lib/contratos/equipe-preventiva";

/**
 * A OS já vem com a Equipe da preventiva do contrato e o veículo dela, nos tipos de OS com "Usar a equipe do contrato"
 * (Nova OS e aceite da solicitação). Preenche o que está vazio ou o que ela mesma preencheu: a escolha da pessoa fica.
 * Trocou o contrato ou o tipo, o que veio do contrato acompanha; o tipo que não usa (corretiva) volta a ficar livre.
 */
export function useEquipeDoContrato({ contratoId, tipoOsId, opcoes, valor, aplicar }: {
  contratoId: string; tipoOsId: string; opcoes: OpcoesExecucao; valor: ValorExecucao; aplicar: (v: ValorExecucao) => void;
}): string | null {
  const chave = contratoId && tipoOsId ? `${contratoId}|${tipoOsId}` : "";
  // A resposta vale para o contrato e o tipo em que foi pedida; enquanto a nova não chega, nada muda
  const [resposta, setResposta] = useState<{ chave: string; equipe: EquipeDaOs | null }>({ chave: "", equipe: null });
  const tratada = useRef("");
  const posta = useRef("");
  useEffect(() => {
    if (!chave) { setResposta({ chave: "", equipe: null }); return; }
    let vivo = true;
    const [c, t] = chave.split("|");
    fetch(`/api/contratos/equipe-da-os?contratoId=${encodeURIComponent(c)}&tipoOsId=${encodeURIComponent(t)}`)
      .then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((d) => { if (vivo) setResposta({ chave, equipe: ehEquipeDaOs(d?.equipe) ? d.equipe : null }); });
    return () => { vivo = false; };
  }, [chave]);

  const dela = !!posta.current && JSON.stringify(valor) === posta.current;
  const pronta = resposta.chave === chave && !opcoes.carregando;
  const sugestao = pronta && resposta.equipe ? aplicarExecutor(resposta.equipe, opcoes, tipoOsId) : null;
  useEffect(() => {
    if (!pronta || tratada.current === chave) return;
    tratada.current = chave;
    if (temExecutor(valor) || equipesDoValor(valor).length) { if (!dela) return; }
    if (sugestao) { posta.current = JSON.stringify(sugestao); aplicar(sugestao); }
    else if (dela) { posta.current = ""; aplicar(VALOR_EXECUCAO_VAZIO); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pronta, chave]);

  if (!pronta || !resposta.equipe) return null;
  if (!sugestao) return `Do contrato: ${resposta.equipe.nome}, sem colaborador apto neste tipo de OS.`;
  return dela ? `Do contrato: ${resposta.equipe.nome}` : null;
}

/** A linha embaixo de quem executa: de onde veio a equipe */
export const LinhaDoContrato = ({ texto }: { texto: string | null }) => (texto ? <p className="mt-1 text-xs text-ink-muted" data-equipe-do-contrato>{texto}</p> : null);
