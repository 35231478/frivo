"use client";

import { useGravarConfig } from "@/lib/ao-mesmo-tempo/gravar";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { VoltarAoPadrao } from "@/components/config/voltar-ao-padrao";
import { Button } from "@/components/ui/button";
import { RodapeAcoes } from "@/components/ui/rodape-acoes";
import { RodapeTelaCheia } from "@/components/ui/tela-cheia";
import { Dica } from "@/components/ui/dica";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/avisos";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { SeletorCategoria } from "@/components/financeiro/seletor-categoria";
import { plural } from "@/lib/texto/plural";
import { chaveCategoria } from "@/lib/financeiro/plano-categorias";
import { DEFINICAO, DESTINOS_ENCARGO, ITENS_FOLHA, MAX_DIAS_AVISO, PAGO_EM, ROTULO_DESTINO, ROTULO_PAGO_EM, destinoDoEncargo, type ConfigFolha, type ConfigItem, type DestinoEncargo, type ItemFolha, type PagoEm } from "@/lib/folha/financeiro";

/** O que da folha vira conta a pagar, com a categoria, o centro, o fornecedor e o vencimento de cada item. Ajustado uma vez */
export function ConfigurarLancamentoFolha({ inicial, padrao, encargos, simples }: {
  inicial: ConfigFolha; /** O que o sistema sugere para a empresa */ padrao: ConfigFolha; /** Os nomes nos modelos de encargos */ encargos: string[]; /** Simples ou MEI */ simples: boolean;
}) {
  const router = useRouter();
  const [cfg, setCfg] = useState(inicial);
  const gravar = useGravarConfig("/api/folha/financeiro/configuracao", cfg);
  const [salvando, setSalvando] = useState(false);
  const mudar = (i: ItemFolha, p: Partial<ConfigItem>) => setCfg((c) => ({ ...c, itens: { ...c.itens, [i]: { ...c.itens[i], ...p } } }));

  async function salvar() {
    setSalvando(true);
    try {
      const r = await gravar(cfg);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
      toast("Salvo.");
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setSalvando(false); }
  }

  return (
    <div className="space-y-4" data-config-folha>
      <section className="card p-4" data-aviso-folha>
        <FormField label="Avisar no sino antes do vencimento do salário" className="max-w-xs">
          <Select value={cfg.diasAviso} onChange={(e) => setCfg((c) => ({ ...c, diasAviso: Number(e.target.value) }))} data-dias-aviso>
            <option value={0}>Não avisar</option>
            {Array.from({ length: MAX_DIAS_AVISO }, (_, i) => <option key={i} value={i + 1}>{plural(i + 1, "dia", "dias")}</option>)}
          </Select>
        </FormField>
      </section>
      {simples && (
        <p className="rounded-lg border border-surface-border bg-white px-3 py-2.5 text-sm text-ink" data-aviso-simples>
          Simples: no Anexo III, o INSS patronal já está no DAS. No Anexo IV, ligue o item INSS.
        </p>
      )}
      {ITENS_FOLHA.map((i) => {
        const c = cfg.itens[i], d = DEFINICAO[i];
        return (
          <section key={i} className="card p-4" data-item-folha={i}>
            <label className="flex items-center gap-2 text-sm font-semibold text-ink cursor-pointer">
              <input type="checkbox" checked={c.conta} onChange={(e) => mudar(i, { conta: e.target.checked })} className="w-4 h-4" data-vira-conta />
              {d.rotulo}
              {!c.conta && <span className="text-xs font-normal text-ink-muted">Só informação</span>}
            </label>
            {c.conta && (
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <FormField label="Categoria"><SeletorCategoria tipo="DESPESA" valor={c.categoriaId} vazio="Sem categoria" onChange={(v) => mudar(i, { categoriaId: v || null })} /></FormField>
                <FormField label="Centro de custo"><SeletorCadastro entidade="centros-custo" valor={c.centroCustoId} vazio="Sem centro de custo" onChange={(v) => mudar(i, { centroCustoId: v || null })} /></FormField>
                {d.grupo === "BENEFICIOS" && (
                  <FormField label="Pago em">
                    <Select value={c.pagoEm ?? "CARTAO"} onChange={(e) => mudar(i, { pagoEm: e.target.value as PagoEm })} data-pago-em={i}>
                      {PAGO_EM.map((x) => <option key={x} value={x}>{ROTULO_PAGO_EM[x]}</option>)}
                    </Select>
                  </FormField>
                )}
                {d.grupo !== "PESSOAS" && (
                  <FormField label="Fornecedor"><SeletorCadastro entidade="fornecedores" valor={c.fornecedorId} vazio={d.favorecido || "Não definido"} onChange={(v) => mudar(i, { fornecedorId: v || null })} /></FormField>
                )}
                <FormField label="Vencimento" dica="Sem expediente bancário no dia, o vencimento antecipa para o dia útil anterior.">
                  <div className="flex gap-2">
                    <Input type="number" inputMode="numeric" min={1} max={31} value={c.vencimento.dia || ""} aria-label="Dia" className="w-16 shrink-0"
                      onChange={(e) => mudar(i, { vencimento: { ...c.vencimento, dia: Math.trunc(Number(e.target.value)) || 0 } })} />
                    <Select value={`${c.vencimento.tipo}_${c.vencimento.mes}`} aria-label="Contagem do dia"
                      onChange={(e) => { const [tipo, mes] = e.target.value.split("_") as ["DIA" | "UTIL", "MESMO" | "SEGUINTE"]; mudar(i, { vencimento: { ...c.vencimento, tipo, mes } }); }}>
                      <option value="DIA_SEGUINTE">Dia do mês seguinte</option>
                      <option value="UTIL_SEGUINTE">Dia útil do mês seguinte</option>
                      <option value="DIA_MESMO">Dia do mês trabalhado</option>
                      <option value="UTIL_MESMO">Dia útil do mês trabalhado</option>
                    </Select>
                  </div>
                </FormField>
              </div>
            )}
          </section>
        );
      })}

      <section className="card p-4" data-horas-extras>
        <h2 className="flex items-center gap-1 text-sm font-semibold text-ink">Horas extras e bônus <Dica rotulo="Horas extras e bônus" texto="Vão na mesma conta do salário, cada um na categoria dele." /></h2>
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormField label="Categoria das horas extras"><SeletorCategoria tipo="DESPESA" valor={cfg.categoriaHoraExtraId} vazio="A do salário" onChange={(v) => setCfg((c) => ({ ...c, categoriaHoraExtraId: v || null }))} /></FormField>
          <FormField label="Categoria do bônus"><SeletorCategoria tipo="DESPESA" valor={cfg.categoriaBonusId} vazio="A do salário" onChange={(v) => setCfg((c) => ({ ...c, categoriaBonusId: v || null }))} /></FormField>
        </div>
      </section>

      {encargos.length > 0 && (
        <section className="card p-4" data-encargos-guia>
          <h2 className="flex items-center gap-1 text-sm font-semibold text-ink">Guia de cada encargo <Dica rotulo="Guia de cada encargo" texto="Os percentuais ficam em Encargos. As provisões são só informação: a conta é criada no pagamento." /></h2>
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {encargos.map((nome) => (
              <FormField key={nome} label={nome}>
                <Select value={destinoDoEncargo(nome, cfg)} data-encargo={nome}
                  onChange={(e) => setCfg((c) => ({ ...c, encargos: { ...c.encargos, [chaveCategoria(nome)]: e.target.value as DestinoEncargo } }))}>
                  {DESTINOS_ENCARGO.map((d) => <option key={d} value={d}>{ROTULO_DESTINO[d]}</option>)}
                </Select>
              </FormField>
            ))}
          </div>
        </section>
      )}

      <RodapeTelaCheia><RodapeAcoes><VoltarAoPadrao aplicar={() => setCfg(padrao)} /><Button onClick={salvar} loading={salvando} data-salvar-config-folha>Salvar</Button></RodapeAcoes></RodapeTelaCheia>
    </div>
  );
}
