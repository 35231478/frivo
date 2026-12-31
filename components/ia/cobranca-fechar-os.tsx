"use client";

import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { SeletorCategoria } from "@/components/financeiro/seletor-categoria";
import { FormField } from "@/components/ui/form-field";
import { InputData } from "@/components/ui/input-data";
import { Select } from "@/components/ui/select";
import { dividirEmParcelas, FORMAS_DA_PARCELA, MAX_PARCELAS, rotuloParcelamento } from "@/lib/financeiro/parcelas";
import { dataValida, valorDaFatura, type DadosDaCobranca, type FormularioFechar } from "@/lib/ia/fechar-os";
import { formatarDiaCivil } from "@/lib/os/prazos";
import { formatarMoeda, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";

/**
 * O passo Faturar do "Fechar a OS falando": os campos da conta a receber com os nomes e na ordem da Nova receita. O
 * valor é o da OS. O perfil sem Contas a receber vê só o parcelamento e o vencimento, como no Faturar da OS.
 */
export function CobrancaFecharOs({ f, onChange, travado }: { f: FormularioFechar; onChange: (f: FormularioFechar) => void; travado: boolean }) {
  const c = f.cobranca;
  const mudar = (x: Partial<DadosDaCobranca>) => c && onChange({ ...f, cobranca: { ...c, ...x } });
  const total = valorDaFatura(f), parcelado = f.parcelas > 1;
  const plano = parcelado && total && dataValida(f.vencimento) ? dividirEmParcelas(total, f.parcelas, f.vencimento) : null;
  const vencimento = parcelado ? "1º vencimento" : "Vencimento";
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-3 py-1.5" data-cobranca-fechar>
      {c && (
        <FormField label="Data de competência" required>
          <InputData aria-label="Data de competência" value={c.dataCompetencia} onChange={(dataCompetencia) => mudar({ dataCompetencia })} disabled={travado} />
        </FormField>
      )}
      <div>
        <p className="mb-1.5 text-sm font-medium text-ink">Valor</p>
        <p className="flex min-h-10 items-center font-semibold tabular-nums text-ink" data-valor-fatura>{total === null ? "A definir" : formatarMoeda(total)}</p>
      </div>
      {c && (
        <FormField label="Categoria" required>
          <SeletorCategoria tipo="RECEITA" valor={c.categoriaId} onChange={(categoriaId) => mudar({ categoriaId })} semCriar disabled={travado} />
        </FormField>
      )}
      <FormField label="Parcelamento" required>
        <Select value={String(f.parcelas)} disabled={travado} data-parcelamento onChange={(e) => onChange({ ...f, parcelas: Number(e.target.value) })}>
          {Array.from({ length: MAX_PARCELAS }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{rotuloParcelamento(n === 1 ? "AVISTA" : n)}</option>)}
        </Select>
      </FormField>
      <FormField label={vencimento} required>
        <InputData aria-label={vencimento} value={f.vencimento} onChange={(v) => onChange({ ...f, vencimento: v })} disabled={travado} />
      </FormField>
      {c && (
        <>
          <FormField label="Forma de pagamento">
            <Select value={c.formaPagamento ?? ""} disabled={travado} data-forma-fechar onChange={(e) => mudar({ formaPagamento: e.target.value || null })}>
              <option value="">Selecione</option>
              {FORMAS_DA_PARCELA.map((x) => <option key={x} value={x}>{LABELS_FORMA_PAGAMENTO[x]}</option>)}
            </Select>
          </FormField>
          <FormField label="Conta de recebimento">
            <SeletorCadastro entidade="contas-bancarias" valor={c.contaBancariaId ?? ""} onChange={(v) => mudar({ contaBancariaId: v || null })} vazio="Selecione" semCriar disabled={travado} />
          </FormField>
        </>
      )}
      {plano && (
        <p className="col-span-full text-ink-muted" data-plano-fechar>
          {plano[0].valor === plano[1].valor ? `${plano.length} parcelas de ${formatarMoeda(plano[0].valor)}` : `1ª parcela de ${formatarMoeda(plano[0].valor)}, demais de ${formatarMoeda(plano[1].valor)}`}. Última em {formatarDiaCivil(plano[plano.length - 1].vencimento)}.
        </p>
      )}
    </div>
  );
}
