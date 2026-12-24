"use client";

import { useEffect, useState } from "react";
import { CartoesHistorico } from "@/components/historico/historico-view";
import { SkeletonLista } from "@/components/listagem/listagem-ui";
import { TabelaPro, type ColunaPro } from "@/components/listagem/tabela-pro";
import { Button } from "@/components/ui/button";
import { FormField, FormSection } from "@/components/ui/form-field";
import { InputData } from "@/components/ui/input-data";
import { InputHora } from "@/components/ui/input-hora";
import { ErroAoCarregar, PrimeiraVez } from "@/components/ui/sem-dado";
import type { LinhaHistorico } from "@/lib/financeiro/historico";
import { PLANILHA } from "@/lib/planilha";
import type { DiaDeUso, QuemEstava } from "@/lib/veiculos/uso";
import { cn, formatarData } from "@/lib/utils";

interface Dados { dias: number; uso: DiaDeUso[]; alteracoes: LinhaHistorico[] }
const COLUNAS: ColunaPro[] = [
  { id: "dia", titulo: "Data", largura: 120, obrigatoria: true, classe: "whitespace-nowrap" },
  { id: "nome", titulo: "Colaborador", minimo: 160, classe: "truncate" },
  { id: "horario", titulo: "Horário", largura: 140, classe: "whitespace-nowrap" },
  { id: "os", titulo: "OS", largura: 220, classe: "truncate" },
  { id: "km", titulo: "Hodômetro", largura: 130, alinhar: "direita" },
];
const horario = (l: DiaDeUso) => (l.ate && l.ate !== l.das ? `${l.das} às ${l.ate}` : l.das);
const km = (l: DiaDeUso) => (l.km === null ? "—" : `${l.km.toLocaleString("pt-BR")} km`);

/** A aba Histórico do veículo: quem estava com ele num dia e hora, o uso por dia e as alterações do cadastro */
export function HistoricoVeiculo({ veiculoId }: { veiculoId: string }) {
  const [dados, setDados] = useState<Dados | null>(null);
  const [dias, setDias] = useState(60);
  const [erro, setErro] = useState(false);
  const [vez, setVez] = useState(0);
  useEffect(() => {
    let vivo = true;
    setErro(false);
    fetch(`/api/veiculos/${veiculoId}/historico?dias=${dias}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Dados) => { if (vivo) setDados(d); }).catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, [veiculoId, dias, vez]);

  return (
    <div className="space-y-8" data-historico-veiculo>
      <QuemEstavaNoDia veiculoId={veiculoId} />
      <FormSection title="Uso por dia" dica={`Checklists e OS executadas com o veículo nos últimos ${dias} dias.`}>
        {erro ? <ErroAoCarregar oque="o histórico" onTentar={() => setVez((v) => v + 1)} /> : !dados ? <SkeletonLista linhas={4} /> : (
          <>
            {!dados.uso.length ? <PrimeiraVez compacto frase={`Nenhum uso registrado em ${dados.dias} dias.`} /> : (
              <div className="border border-surface-border rounded-lg overflow-hidden">
                <TabelaPro tela="uso-do-veiculo" colunas={COLUNAS} quebra="sm" atributos={{ "data-uso-veiculo": true }}
                  linhas={dados.uso.map((l) => ({
                    id: l.id, atributos: { "data-uso": l.id }, titulos: { nome: l.nome, os: l.os.join(", ") },
                    celulas: {
                      dia: <span className={PLANILHA.data}>{formatarData(l.dia)}</span>, nome: <span className="text-ink">{l.nome}</span>, horario: <span className="tabular-nums">{horario(l)}</span>,
                      os: l.os.length ? l.os.join(", ") : <span className="text-ink-subtle">—</span>, km: <span className="tabular-nums">{km(l)}</span>,
                    },
                  }))}
                  cartoes={
                    <ul className="divide-y divide-surface-border" data-cartoes-uso>
                      {dados.uso.map((l) => (
                        <li key={l.id} className="px-3 py-2.5 text-sm">
                          <div className="flex items-center justify-between gap-3"><span className="font-medium text-ink truncate">{l.nome}</span><span className="shrink-0 tabular-nums text-ink-muted">{formatarData(l.dia)}</span></div>
                          <div className="flex items-center justify-between gap-3 text-xs text-ink-muted tabular-nums"><span className="truncate">{[horario(l), ...l.os].join(" · ")}</span><span className="shrink-0">{km(l)}</span></div>
                        </li>
                      ))}
                    </ul>
                  } />
              </div>
            )}
            {dias < 365 && <Button type="button" variant="secondary" onClick={() => setDias(365)} data-uso-ano>Mostrar 12 meses</Button>}
          </>
        )}
      </FormSection>
      <FormSection title="Alterações" dica="Status, responsável, equipe, veículo padrão e placa.">
        {dados && (dados.alteracoes.length ? <CartoesHistorico linhas={dados.alteracoes} semMargem /> : <PrimeiraVez compacto frase="Nenhuma alteração registrada." />)}
      </FormSection>
    </div>
  );
}

function QuemEstavaNoDia({ veiculoId }: { veiculoId: string }) {
  const [dia, setDia] = useState("");
  const [hora, setHora] = useState("");
  const [r, setR] = useState<{ quem: QuemEstava | null } | null>(null);
  const [erro, setErro] = useState("");
  const [vendo, setVendo] = useState(false);
  async function consultar() {
    if (!dia || !hora) { setErro("Informe a data e a hora."); return; }
    setErro(""); setVendo(true);
    try {
      const res = await fetch(`/api/veiculos/${veiculoId}/historico?em=${dia}T${hora}`, { cache: "no-store" });
      const j = await res.json().catch(() => null);
      if (!res.ok) { setErro(j?.erro ?? "Consulta não concluída. Tente de novo."); return; }
      setR(j);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setVendo(false); }
  }
  const mudar = (f: () => void) => { f(); setR(null); setErro(""); };
  return (
    <FormSection title="Quem estava com o veículo" dica="Usa o checklist do dia e as OS executadas com o veículo.">
      <div className="flex flex-wrap items-end gap-3">
        <FormField label="Data" className="w-44"><InputData value={dia} onChange={(v) => mudar(() => setDia(v))} /></FormField>
        <FormField label="Hora" className="w-28"><InputHora aria-label="Hora" value={hora} onChange={(v) => mudar(() => setHora(v))} /></FormField>
        <Button type="button" variant="secondary" loading={vendo} onClick={consultar} data-consultar-quem>Consultar</Button>
      </div>
      {erro && <p role="alert" className="text-sm text-atrasado-texto">{erro}</p>}
      {r && (
        <p role="status" className={cn("text-sm rounded-lg px-3 py-2", r.quem?.certeza === "uso" ? "bg-ok-claro text-ok-texto" : "bg-atencao-claro text-atencao-texto")} data-quem-estava={r.quem?.tecnicoId ?? ""}>
          {r.quem ? <><strong>{r.quem.nome}</strong> · {r.quem.motivo}</> : "Nenhum uso registrado e nenhum responsável no cadastro."}
        </p>
      )}
    </FormSection>
  );
}
