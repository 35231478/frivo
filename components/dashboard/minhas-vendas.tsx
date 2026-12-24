import Link from "next/link";
import { Painel } from "@/components/dashboard/ui";
import { formatarData, formatarMoeda } from "@/lib/utils";
import type { MinhasVendas } from "@/lib/orcamentos/minhas-vendas-server";

const quantas = (n: number) => `${n} ${n === 1 ? "venda" : "vendas"}`;

/** O mês de quem vende: o vendido, a comissão dessas vendas e as últimas aprovadas (lib/orcamentos/minhas-vendas-server) */
export function SecaoMinhasVendas({ d, mes, mesAnterior }: { d: MinhasVendas; mes: string; mesAnterior: string }) {
  const numero = (id: string, rotulo: string, valor: number, extra: string) => (
    <div className="min-w-0" data-numero-vendas={id}>
      <p className="text-[13px] text-ink-muted">{rotulo}</p>
      <p className="mt-0.5 font-display text-[22px] sm:text-[26px] font-medium leading-tight tabular-nums text-ink">{formatarMoeda(valor)}</p>
      <p className="mt-0.5 text-xs text-ink-muted">{extra}</p>
    </div>
  );
  return (
    <Painel id="minhas-vendas" titulo={`Minhas vendas em ${mes}`} link={d.comissao != null ? { rotulo: "Ver comissões", href: "/perfil?aba=comissoes" } : null}>
      <div className="grid grid-cols-2 gap-4">
        {numero("vendido", "Vendido", d.mes.valor, quantas(d.mes.quantidade))}
        {d.comissao != null
          ? numero("comissao", "Comissão", d.comissao, "Prevista nestas vendas")
          : numero("anterior", `Vendido em ${mesAnterior}`, d.anterior.valor, quantas(d.anterior.quantidade))}
      </div>
      {d.comissao != null && <p className="mt-3 text-xs text-ink-muted" data-mes-anterior>Em {mesAnterior}: {formatarMoeda(d.anterior.valor)}, {quantas(d.anterior.quantidade)}.</p>}
      {d.vendas.length > 0 && (
        <ul className="mt-4 divide-y divide-surface-linha border-t border-surface-linha" data-vendas-do-mes>
          {d.vendas.map((v) => (
            <li key={v.id}>
              <Link href={`/orcamentos/${v.id}`} className="flex min-h-11 items-center justify-between gap-3 py-2 hover:bg-surface-alt">
                <span className="min-w-0">
                  <span className="block truncate text-sm text-ink">{v.cliente}</span>
                  <span className="block truncate text-xs text-ink-muted">{v.codigo} · {formatarData(v.em)}</span>
                </span>
                <span className="shrink-0 text-right tabular-nums">
                  <span className="block text-sm font-medium text-ink">{formatarMoeda(v.valor)}</span>
                  {d.comissao != null && <span className="block text-xs text-ink-muted">Comissão {formatarMoeda(v.comissao)}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Painel>
  );
}
