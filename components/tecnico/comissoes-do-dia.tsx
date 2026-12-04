"use client";

import { useEffect, useState } from "react";
import { Percent } from "lucide-react";
import { ATALHO_DIA, ICONE_ATALHO } from "@/components/tecnico/atalho-dia";
import { formatarMoeda } from "@/lib/utils";
import { horaBR } from "@/lib/fuso";
import { useTecnico, irPara } from "@/components/tecnico/contexto";
import { estadoDaAtividade } from "@/lib/tecnico/offline/estado";
import { CHAVE_TOTAIS, aReceber, totalAguardandoEnvio, type TotaisGuardados } from "@/lib/tecnico/comissao";

export const INTERVALO_EXTRATO_MS = 5 * 60_000;

/** O último extrato conhecido, guardado no aparelho (o card abre sem sinal) */
function lerGuardados(): (TotaisGuardados & { ativo: boolean }) | null {
  try { const t = localStorage.getItem(CHAVE_TOTAIS); return t ? JSON.parse(t) : null; } catch { return null; }
}
function guardar(t: TotaisGuardados & { ativo: boolean }) {
  try { localStorage.setItem(CHAVE_TOTAIS, JSON.stringify(t)); } catch { /* aparelho sem espaço: o card segue com o que tem */ }
}

/**
 * Os totais de comissão da pessoa, um jeito só para o card do Meu dia e a linha "Comissões" do Perfil: o último
 * extrato guardado no aparelho (abre sem sinal) e, com sinal, o do servidor — no máximo a cada 5 minutos (o Meu dia
 * abre muitas vezes por dia; a conta do servidor não precisa rodar a cada uma). null = ainda não sabe.
 */
export function useTotaisComissao(): (TotaisGuardados & { ativo: boolean }) | null {
  const [totais, setTotais] = useState<(TotaisGuardados & { ativo: boolean }) | null>(() => (typeof window === "undefined" ? null : lerGuardados()));
  useEffect(() => {
    const ultimo = lerGuardados();
    if (ultimo && Date.now() - new Date(ultimo.em).getTime() < INTERVALO_EXTRATO_MS) return;
    let vivo = true;
    fetch("/api/perfil/comissoes").then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (!vivo || !d) return;
      const t = { ativo: !!d.ativo, prevista: d.totais?.prevista ?? 0, liberada: d.totais?.liberada ?? 0, paga: d.totais?.paga ?? 0, em: new Date().toISOString() };
      setTotais(t);
      guardar(t);
    }).catch(() => { /* sem sinal: fica o guardado */ });
    return () => { vivo = false; };
  }, []);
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
      <Percent className={ICONE_ATALHO} aria-hidden />
      <span>Comissões</span>
      <span className="block text-xs font-medium text-ink-muted tabular-nums truncate max-w-full" data-total-comissao="a-receber">{formatarMoeda(valor)}</span>
      <span className="block text-[11px] leading-none text-ink-muted" aria-hidden>a receber</span>
      {aguardando > 0 && (
        <span key={aguardando} className="anim-comissao absolute -top-2 right-1 rounded-full bg-success-600 px-1.5 py-0.5 text-[11px] font-bold text-white tabular-nums" data-aguardando-envio>
          + {formatarMoeda(aguardando)}
        </span>
      )}
    </button>
  );
}
