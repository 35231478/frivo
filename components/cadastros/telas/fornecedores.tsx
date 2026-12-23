"use client";

import Link from "next/link";
import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";
import { ExcluirSemUso } from "@/components/cadastros/excluir-sem-uso";
import { formatarCpfCnpj, formatarTelefone } from "@/lib/utils";
import { plural } from "@/lib/texto/plural";
import { AnexosFornecedor } from "@/components/cadastros/anexos-fornecedor";
import { nomeExibido } from "@/lib/clientes/nome-exibido";

/** Com DDD (10 ou 11 números, DDD não começa com 0) sai "(62) 98888-7777"; outro (0800, +55…) fica como foi digitado */
const telefone = (v: string) => (/^[1-9]\d{9,10}$/.test(v.replace(/\D/g, "")) ? formatarTelefone(v) : v);

/**
 * Fornecedores no padrão: criar/editar/inativar/reativar, CNPJ/CPF único na empresa, impacto antes de inativar; os
 * anexos no fim da gaveta (na visualização só consulta; a edição, que só abre para quem edita, envia e tira).
 */
export function FornecedoresTela() {
  return (
    <CadastroPadrao
      entidade="fornecedores"
      acoesLinha={(item, recarregar) => <ExcluirSemUso entidade="fornecedores" item={item} recarregar={recarregar} />}
      ajuda="Fornecedores das contas a pagar. Inativar um fornecedor o retira das contas novas; as existentes permanecem vinculadas. O CNPJ/CPF é único na empresa."
      celula={(col, f) => {
        if (col === "documento") return f.documento ? <span className="tabular-nums">{formatarCpfCnpj(f.documento)}</span> : "—";
        // Frente F, item 5: ligado a um cliente (cadastro único), o nome leva à ficha dele com o perfil Fornecedor
        if (col === "nome" && f.cliente) {
          return (
            <span className="flex items-center gap-2 min-w-0">
              <span className="truncate font-medium text-ink">{f.nome}</span>
              <Link href={`/clientes/${f.cliente.id}`} onClick={(e) => e.stopPropagation()} title={`Também cliente: ${nomeExibido(f.cliente)}`}
                className="shrink-0 text-[10px] font-bold bg-primary-50 text-primary-700 px-2 py-0.5 rounded-full hover:underline" data-tambem-cliente={f.cliente.id}>
                Também cliente
              </Link>
            </span>
          );
        }
        if (col === "contato") {
          // O telefone com DDD formatado, como o CNPJ ao lado (o cadastro grava só os números)
          const partes = [f.telefone ? telefone(f.telefone) : null, f.email].filter(Boolean);
          return partes.length ? <span className="text-ink-muted">{partes.join(" · ")}</span> : "—";
        }
        if (col === "uso") return f._count?.contasPagar ? plural(f._count.contasPagar, "conta", "contas") : "—";
        return undefined;
      }}
      secaoRegistro={(f, modo) => <AnexosFornecedor fornecedorId={f.id} somenteLeitura={modo === "visualizar"} />}
    />
  );
}
