import Link from "next/link";
import type { DadosBloco } from "@/lib/dashboard/visao-geral-server";
import { Painel } from "@/components/dashboard/ui";
import { Rs } from "@/components/dashboard/valores";
import { PrimeiraVez } from "@/components/ui/sem-dado";
import { hrefVencidasDoCliente, URL_INADIMPLENTES } from "@/lib/financeiro/inadimplentes";

/**
 * Quem deve mais: o cliente, o maior atraso e o saldo vencido, que abre as contas dele. Um painel como Contas
 * financeiras e os gráficos, desligado por padrão (lib/dashboard/blocos): cada pessoa liga em Personalizar.
 */
export function SecaoInadimplentes({ d }: { d: DadosBloco["inadimplentes"] }) {
  return (
    <Painel id="inadimplentes" titulo="Maiores inadimplentes" link={d.clientes > 0 ? { rotulo: `Ver todos (${d.clientes})`, href: URL_INADIMPLENTES } : null}>
      {d.clientes === 0 ? <PrimeiraVez compacto frase="Nenhuma conta vencida." /> : (
        <ul className="-my-2.5 divide-y divide-surface-linha">
          {d.maiores.map((c) => {
            const corpo = (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-ink sm:truncate">{c.nome}</span>
                  <span className="block text-xs text-ink-muted">{c.dias} {c.dias === 1 ? "dia" : "dias"} de atraso</span>
                </span>
                <Rs valor={c.valor} className="text-sm text-ink" />
              </>
            );
            return (
              <li key={c.clienteId ?? "sem-cliente"} className="py-2.5">
                {c.clienteId
                  ? <Link href={hrefVencidasDoCliente(c.clienteId)} data-numero-painel="inadimplente" className="flex items-center gap-3 hover:bg-surface-alt -mx-2 px-2 rounded-md">{corpo}</Link>
                  : <div className="flex items-center gap-3">{corpo}</div>}
              </li>
            );
          })}
        </ul>
      )}
    </Painel>
  );
}
