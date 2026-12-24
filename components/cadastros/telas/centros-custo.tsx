"use client";

import { CadastroPadrao, CampoCadastroForm, type GrupoFormProps } from "@/components/cadastros/cadastro-padrao";
import { StatusPill } from "@/components/ui/status-pill";
import { plural } from "@/lib/texto/plural";

/** Código e Nome lado a lado, como no Conta Azul */
function InformacoesGerais({ campos, valores, mudar, bloqueado }: GrupoFormProps) {
  return (
    <div className="grid sm:grid-cols-[180px_minmax(0,1fr)] gap-x-4 gap-y-3">
      {campos.map((c) => <CampoCadastroForm key={c.key} campo={c} valores={valores} mudar={mudar} bloqueado={bloqueado(c)} />)}
    </div>
  );
}

interface Uso { receitas: number; despesas: number; contratos: number }
/** "3 receitas, 12 despesas e 1 contrato": tudo o que usa o centro (antes, só as contas a pagar) */
export function textoDoUso(u?: Uso): string {
  const partes = u ? [
    u.receitas && plural(u.receitas, "receita", "receitas"), u.despesas && plural(u.despesas, "despesa", "despesas"), u.contratos && plural(u.contratos, "contrato", "contratos"),
  ].filter(Boolean) : [];
  return partes.length > 1 ? `${partes.slice(0, -1).join(", ")} e ${partes.at(-1)}` : String(partes[0] ?? "—");
}

/**
 * Centros de custo no desenho do Conta Azul: Código, Nome e Situação, os três blocos de situação colados na tabela,
 * "Ações ▾" na linha e o cadastro em tela cheia. Nome único na empresa; em uso, inativa em vez de excluir.
 */
export function CentrosCustoTela({ titulo, voltar }: { titulo?: string; voltar?: string }) {
  return (
    <CadastroPadrao
      entidade="centros-custo" titulo={titulo} voltar={voltar} padraoCa
      ajuda="Onde a despesa é alocada (obra, frota, administrativo): aparece em toda conta a pagar e no rateio." grupos={{ "Informações gerais": InformacoesGerais }}
      celula={(col, c) => {
        if (col === "uso") return textoDoUso(c.uso);
        if (col === "codigo") return c.codigo ? <span className="tabular-nums">{c.codigo}</span> : <span className="text-ink-subtle max-sm:hidden">—</span>;
        if (col === "nome") return <span className="font-medium">{c.nome}</span>;
        if (col === "situacao") return <StatusPill tom={c.ativo ? "ok" : "previsto"} tamanho="sm">{c.ativo ? "Ativo" : "Inativo"}</StatusPill>;
        return undefined;
      }}
    />
  );
}
