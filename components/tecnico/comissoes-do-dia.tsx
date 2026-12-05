"use client";

import { useEffect, useRef, useState } from "react";
import { ATALHO_DIA } from "@/components/tecnico/atalho-dia";
import { formatarMoeda } from "@/lib/utils";
import { horaBR } from "@/lib/fuso";
import { useTecnico, irPara } from "@/components/tecnico/contexto";
import { estadoDaAtividade } from "@/lib/tecnico/offline/estado";
import { buscarComPrazo } from "@/lib/tecnico/buscar-com-prazo";
import { CHAVE_TOTAIS, PEDIDO_DO_APP, aReceber, chaveTotais, totalAguardandoEnvio, type TotaisGuardados } from "@/lib/tecnico/comissao";

export const INTERVALO_EXTRATO_MS = 5 * 60_000;

/** O último extrato conhecido DESTA pessoa, guardado no aparelho (o card abre sem sinal) — A11 */
function lerGuardados(chave: string): (TotaisGuardados & { ativo: boolean }) | null {
  try {
    localStorage.removeItem(CHAVE_TOTAIS); // a cópia antiga, sem dono: não se sabe de quem é
    const t = localStorage.getItem(chave); return t ? JSON.parse(t) : null;
  } catch { return null; }
}
function guardar(chave: string, t: TotaisGuardados & { ativo: boolean }) {
  try { localStorage.setItem(chave, JSON.stringify(t)); } catch { /* aparelho sem espaço: o card segue com o que tem */ }
}

/**
 * A12 (auditoria 05/12): conta os envios confirmados (a fila do aparelho diminuiu). Depois de um envio, o "aguardando
 * envio" some do card; o extrato é pedido de novo NA HORA (sem esperar os 5 minutos), senão o valor parecia cair.
 */
export function useEnviosConfirmados(): number {
  const { estado } = useTecnico();
  const [n, setN] = useState(0);
  const antes = useRef(estado.pendentes);
  useEffect(() => {
    if (estado.pendentes < antes.current) setN((x) => x + 1);
    antes.current = estado.pendentes;
  }, [estado.pendentes]);
  return n;
}

/**
 * Os totais de comissão da pessoa, um jeito só para o card do Meu dia e a linha "Comissões" do Perfil: o último
 * extrato guardado no aparelho (abre sem sinal) e, com sinal, o do servidor — no máximo a cada 5 minutos (o Meu dia
 * abre muitas vezes por dia; a conta do servidor não precisa rodar a cada uma), ou logo depois de um envio confirmado.
 * null = ainda não sabe.
 */
export function useTotaisComissao(): (TotaisGuardados & { ativo: boolean }) | null {
  const { usuario } = useTecnico();
  const chave = chaveTotais(usuario.id);
  const envios = useEnviosConfirmados();
  const enviosVistos = useRef(envios);
  const [totais, setTotais] = useState<(TotaisGuardados & { ativo: boolean }) | null>(() => (typeof window === "undefined" ? null : lerGuardados(chave)));
  useEffect(() => {
    const depoisDeEnvio = envios !== enviosVistos.current;
    enviosVistos.current = envios;
    const ultimo = lerGuardados(chave);
    if (!depoisDeEnvio && ultimo && Date.now() - new Date(ultimo.em).getTime() < INTERVALO_EXTRATO_MS) return;
    let vivo = true;
    // N1: pedido do app — com "Exibir dados do cliente" desligado, o extrato chega ao aparelho sem o cliente
    buscarComPrazo("/api/perfil/comissoes", PEDIDO_DO_APP).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (!vivo || !d) return;
      const t = { ativo: !!d.ativo, prevista: d.totais?.prevista ?? 0, liberada: d.totais?.liberada ?? 0, paga: d.totais?.paga ?? 0, em: new Date().toISOString() };
      setTotais(t);
      guardar(chave, t);
    }).catch(() => { /* sem sinal: fica o guardado */ });
    return () => { vivo = false; };
  }, [chave, envios]);
  return totais;
}

/**
 * COM-2B — "Comissões" no Meu dia (atalho da linha QR · Despesa · Comissões): o que a pessoa tem A RECEBER (prevista +
 * liberada ainda não paga: `aReceber`) e, AO VIVO, o que ela já garantiu no aparelho e ainda não subiu (equipamento
 * feito e completo → "+ R$ aguardando envio"). A paga fica no extrato do Perfil. Só o dela: nunca
 * custo, margem ou o valor dos colegas. Sem sinal, mostra o último extrato guardado. Some quando a empresa não paga
 * comissão. Tocar abre o extrato no Perfil.
 */
export function ComissoesDoDia() {
  const { motor, estado } = useTecnico();
  const totais = useTotaisComissao();
  const [aguardando, setAguardando] = useState(0);

  // O que está no aparelho e ainda não subiu: o retrato de cada atividade + a fila (a mesma conta da tela da OS)
  useEffect(() => {
    if (!motor) return;
    let vivo = true;
    void Promise.all([motor.banco.retratos(), motor.banco.fila()]).then(([retratos, fila]) => {
      if (!vivo) return;
      const comComissao = retratos.filter((g) => g.retrato.comissao);
      setAguardando(totalAguardandoEnvio(comComissao.map((g) => ({
        equipamentos: estadoDaAtividade(g.retrato, fila.filter((o) => o.atividadeId === g.atividadeId)).equipamentos,
        comissao: g.retrato.comissao,
      }))));
    });
    return () => { vivo = false; };
  }, [motor, estado.versao]);

  if (!totais?.ativo) return null;
  // Atalho da linha do Meu dia: o que tem a receber e, ao vivo, o que ainda não subiu. A paga fica no extrato do Perfil.
  const valor = aReceber(totais);
  return (
    <button type="button" onClick={() => irPara({ ver: "perfil", sec: "comissoes" })} data-comissoes-dia
      aria-label={`Minhas comissões: ${formatarMoeda(valor)} a receber${aguardando > 0 ? `, mais ${formatarMoeda(aguardando)} aguardando envio` : ""}. Atualizado às ${horaBR(new Date(totais.em))}`}
      className={ATALHO_DIA}>
      {/* O valor no lugar do ícone e "a receber" no lugar do rótulo: a ação mostra o número (sem pílula) */}
      <span className="block text-base font-bold text-ink tabular-nums truncate max-w-full" data-total-comissao="a-receber">{formatarMoeda(valor)}</span>
      <span className="block text-xs font-medium text-ink-muted" aria-hidden>a receber</span>
      {aguardando > 0 && (
        <span key={aguardando} className="anim-comissao block text-[11px] font-semibold text-success-700 tabular-nums truncate max-w-full" data-aguardando-envio>
          + {formatarMoeda(aguardando)}
        </span>
      )}
    </button>
  );
}
