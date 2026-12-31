"use client";

import { useRouter } from "next/navigation";
import { useGravarConfig } from "@/lib/ao-mesmo-tempo/gravar";
import { VoltarAoPadrao } from "@/components/config/voltar-ao-padrao";
import { PADRAO_FATURAR_MES } from "@/lib/config/padroes";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { toast } from "@/components/ui/avisos";
import { SomenteLeitura } from "@/components/config/permissao-config";
import { formatarData, formatarMoeda } from "@/lib/utils";
import { lerCompetencia, rotuloCompetencia, soGeraNoMesQueVem, type ResumoAutomatico } from "@/lib/faturamento/faturar-mes";

interface Config { corte: number; auto: boolean; dia: number }

const DIAS = Array.from({ length: 28 }, (_, i) => i + 1);

/** A última geração automática numa linha: quando, a competência e o que saiu (ou o motivo de não ter saído) */
export function textoDaUltima(u: { em: string; resumo: ResumoAutomatico }): string {
  const comp = lerCompetencia(u.resumo.competencia);
  const quando = `${formatarData(u.em)}, ${comp ? rotuloCompetencia(comp) : u.resumo.competencia}`;
  if (u.resumo.erro) return `${quando}: ${u.resumo.erro}`;
  if (!u.resumo.faturas) return `${quando}: nada a faturar.`;
  const fat = `${u.resumo.faturas} ${u.resumo.faturas === 1 ? "fatura" : "faturas"}, ${formatarMoeda(u.resumo.total)}`;
  const fora = u.resumo.fora ? `; ${u.resumo.fora} ${u.resumo.fora === 1 ? "item ficou" : "itens ficaram"} de fora` : "";
  return `${quando}: ${fat}${fora}.`;
}

export function FaturarMesConfigClient({ inicial, ligadoPor, responsavelSemAcesso = null, ultima, podeEditar }: {
  inicial: Config; ligadoPor: string | null; ultima: { em: string; resumo: ResumoAutomatico } | null; podeEditar: boolean;
  /** C-2: quem ligou e não pode mais (inativo ou sem Financeiro › Medições): a tela avisa e o Salvar passa para quem salvou */
  responsavelSemAcesso?: string | null;
}) {
  const router = useRouter();
  const [cfg, setCfg] = useState<Config>(inicial);
  const gravar = useGravarConfig("/api/configuracoes/faturar-mes", cfg);
  const [salvando, setSalvando] = useState(false);
  const [assumiu, setAssumiu] = useState(false);
  const mudar = (p: Partial<Config>) => setCfg((c) => ({ ...c, ...p }));
  const desab = !podeEditar || salvando;
  // Ligar ou trocar o dia com o dia já passado: a rotina só gera no mês que vem, e a tela diz antes de salvar
  const mesQueVem = cfg.auto && (!inicial.auto || inicial.dia !== cfg.dia) && soGeraNoMesQueVem(cfg.dia, ultima?.resumo.competencia ?? null);

  async function salvar() {
    setSalvando(true);
    try {
      const r = await gravar(cfg);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast(j.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
      toast(mesQueVem ? `Salvo. A próxima geração é no dia ${cfg.dia} do mês que vem.` : cfg.auto ? `Salvo. As faturas saem sozinhas no dia ${cfg.dia}.` : "Salvo.");
      router.refresh();
      if (cfg.auto && responsavelSemAcesso) setAssumiu(true);
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setSalvando(false); }
  }

  return (
    <div className="space-y-5" data-config-faturar-mes>
      {!podeEditar && <SomenteLeitura permissao="Financeiro › Faturamento de contratos" />}

      <section className="card p-4 space-y-3" data-secao="corte">
        <h3 className="font-semibold text-ink">Dia de corte</h3>
        <label className="flex flex-wrap items-center gap-3 text-sm text-ink">
          <span>Até o dia</span>
          <Select value={String(cfg.corte)} onChange={(e) => mudar({ corte: Number(e.target.value) })} disabled={desab} className="w-24" aria-label="Dia de corte" data-campo="corte">
            {DIAS.map((d) => <option key={d} value={d}>{d}</option>)}
          </Select>
          <span>o Faturar o mês abre no mês anterior.</span>
        </label>
      </section>

      <section className="card p-4 space-y-3" data-secao="automatico">
        <ToggleSwitch checked={cfg.auto} onChange={(v) => mudar({ auto: v })} disabled={desab} label="Gerar as faturas sozinho"
          description="Todo mês, no dia escolhido, fatura o mês que acabou com tudo o que vem marcado." />
        {cfg.auto && (
          <label className="flex flex-wrap items-center gap-3 text-sm text-ink" data-dia-gerar>
            <span>No dia</span>
            <Select value={String(cfg.dia)} onChange={(e) => mudar({ dia: Number(e.target.value) })} disabled={desab} className="w-24" aria-label="Dia de gerar" data-campo="dia">
              {DIAS.map((d) => <option key={d} value={d}>{d}</option>)}
            </Select>
            <span>de cada mês</span>
          </label>
        )}
        {mesQueVem && (
          <p className="text-sm text-atencao-texto" data-so-mes-que-vem>A próxima geração é no dia {cfg.dia} do mês que vem. Neste mês, as faturas saem só pelo Faturar o mês.</p>
        )}
        {cfg.auto && inicial.auto && ligadoPor && <p className="text-sm text-ink-muted" data-ligado-por>As faturas saem em nome de {ligadoPor}.</p>}
        {cfg.auto && inicial.auto && responsavelSemAcesso && !assumiu && (
          <p className="text-sm text-atrasado" data-responsavel-sem-acesso>
            {responsavelSemAcesso} não pode mais responder pela geração (inativo ou sem Financeiro › Faturamento de contratos) e as faturas não saem.
            {podeEditar ? " Salve para elas saírem em seu nome." : ""}
          </p>
        )}
        {assumiu && <p className="text-sm text-ink-muted" data-ligado-por>As faturas saem em seu nome.</p>}
        {ultima && <p className="text-sm text-ink-muted" data-ultima-geracao>Última geração: {textoDaUltima(ultima)}</p>}
      </section>

      {podeEditar && (
        <div className="flex flex-wrap justify-end gap-2">
          <VoltarAoPadrao aplicar={() => mudar({ corte: PADRAO_FATURAR_MES.faturarMesCorte, auto: PADRAO_FATURAR_MES.faturarMesAuto, dia: PADRAO_FATURAR_MES.faturarMesDia })} />
          <Button onClick={salvar} loading={salvando} data-salvar-faturar-mes>Salvar</Button>
        </div>
      )}
    </div>
  );
}
