"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { useTecnico } from "@/components/tecnico/contexto";
import { DICA_GRAVACOES_DE_OUTRO, gravacoesDeOutros, textoGravacoesDeOutro, type GravacoesDeOutro } from "@/lib/tecnico/offline/outros-no-aparelho";
import { chaveDiaBR, chaveHojeBR, horaBR } from "@/lib/fuso";
import { agoraAcertado } from "@/lib/tecnico/relogio";
import {
  CHAVE_SAIDAS, dicaOutroAparelho, dispensarSaida, juntarSaidas, textoOutroAparelho, textoSaida, type FaixasSaida, type SaidaDoDia,
} from "@/lib/tecnico/saiu-do-dia";

/**
 * D9 — as faixas "Saiu do seu dia: OS-N (cancelada/reagendada pelo escritório)". As novas (vindas do Meu dia) juntam
 * às guardadas no aparelho; cada uma fica até o técnico tocar em "Entendi" (também sem sinal; somem na virada do dia).
 */
export function FaixasSaiuDoDia({ hoje, novas }: { hoje: string; novas: SaidaDoDia[] | undefined }) {
  const { motor } = useTecnico();
  const [g, setG] = useState<FaixasSaida | null>(null);
  const chaveNovas = (novas ?? []).map((s) => s.atividadeId).join(",");
  useEffect(() => {
    if (!motor) return;
    let vivo = true;
    void (async () => {
      const atual = await motor.banco.ler<FaixasSaida>(CHAVE_SAIDAS).catch(() => null);
      const junto = juntarSaidas(atual, hoje, novas ?? []);
      if (chaveNovas || atual?.dia !== hoje) await motor.banco.gravar(CHAVE_SAIDAS, junto).catch(() => {});
      if (vivo) setG(junto);
    })();
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as novas mudam pela lista de ids
  }, [motor, hoje, chaveNovas]);
  if (!g?.itens.length) return null;
  async function entendi(id: string) {
    const n = dispensarSaida(g!, id);
    setG(n);
    await motor?.banco.gravar(CHAVE_SAIDAS, n).catch(() => {});
  }
  return (
    <div className="space-y-2" data-saiu-do-dia>
      {g.itens.map((s) => (
        // Varredura g1-57: sem o ícone de enfeite (o X do "Entendi" é do botão)
        <div key={s.atividadeId} role="status" className="rounded-card bg-surface-alt border border-surface-border pl-4 pr-1 py-1 flex items-center gap-3" data-saida={s.atividadeId} data-motivo-saida={s.motivo}>
          <p className="flex-1 min-w-0 text-sm font-semibold text-ink">{textoSaida(s)}</p>
          <button type="button" onClick={() => void entendi(s.atividadeId)} data-entendi-saida
            className="min-h-[44px] px-3 text-sm font-semibold text-ink inline-flex items-center gap-1 shrink-0"><X className="w-4 h-4" aria-hidden /> Entendi</button>
        </div>
      ))}
    </div>
  );
}

const CHAVE_VISTO = "outroAparelhoVisto";

/**
 * D11 — no aparelho NOVO: o outro aparelho deu notícia de gravação sem enviar. Fica até "Entendi" (uma notícia mais nova
 * do outro aparelho volta a avisar).
 */
export function AvisoOutroAparelho({ outro }: { outro: { pendentes: number; em: string; umAparelho: boolean } | null | undefined }) {
  const { motor } = useTecnico();
  const [visto, setVisto] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (!motor) return;
    void motor.banco.ler<string>(CHAVE_VISTO).catch(() => null).then((v) => setVisto(v ?? null));
  }, [motor]);
  if (!outro || visto === undefined || visto === outro.em) return null;
  async function entendi() {
    setVisto(outro!.em);
    await motor?.banco.gravar(CHAVE_VISTO, outro!.em).catch(() => {});
  }
  const quando = (iso: string) => `${chaveDiaBR(iso) === chaveHojeBR(0, agoraAcertado()) ? "hoje" : new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" })} às ${horaBR(iso)}`;
  // Varredura g1-57: aviso neutro (é informação, não falha), sem ícone e curto; o resto no (i)
  return (
    <div role="alert" className="rounded-card bg-surface-alt border border-surface-border pl-4 pr-1 py-1 flex items-center gap-2" data-outro-aparelho={outro.pendentes}>
      <p className="flex-1 min-w-0 text-sm font-semibold text-ink" data-texto-outro-aparelho>
        {textoOutroAparelho(outro)}{" "}
        <Dica rotulo="Outro celular" lado="esquerda" texto={dicaOutroAparelho(outro, quando)} className="align-middle" />
      </p>
      <button type="button" onClick={() => void entendi()} data-entendi-outro-aparelho className="shrink-0 min-h-[44px] px-3 text-sm font-semibold text-ink inline-flex items-center gap-1"><X className="w-4 h-4" aria-hidden /> Entendi</button>
    </div>
  );
}

/**
 * Troca de técnico no mesmo celular (3ª rodada): este aparelho ainda guarda gravações de OUTRA pessoa, que só sobem
 * com a sessão dela. Fica até elas subirem (sem "Entendi"): quem pegou o celular não refaz nem conclui por cima.
 */
export function AvisoGravacoesDeOutros() {
  const { usuario } = useTecnico();
  const [outros, setOutros] = useState<GravacoesDeOutro[]>([]);
  useEffect(() => {
    let vivo = true;
    void gravacoesDeOutros(usuario.id).then((l) => { if (vivo) setOutros(l); });
    return () => { vivo = false; };
  }, [usuario.id]);
  if (!outros.length) return null;
  return (
    <>
      {outros.map((o) => (
        <div key={o.usuarioId} role="alert" className="rounded-card bg-surface-alt border border-surface-border px-4 py-2.5" data-gravacoes-de-outro={o.pendentes}>
          <p className="text-sm font-semibold text-ink">
            {textoGravacoesDeOutro(o)}{" "}
            <Dica rotulo="Gravações de outra pessoa" lado="esquerda" texto={DICA_GRAVACOES_DE_OUTRO} className="align-middle" />
          </p>
        </div>
      ))}
    </>
  );
}
