"use client";

import { ChevronDown, FilePlus2, Package, Plus, ScanLine, Wrench } from "lucide-react";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { StatusPill } from "@/components/ui/status-pill";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { URL_OS_A_FATURAR } from "@/lib/os/a-faturar";
import { PARAM_RECEITA_PRODUTO } from "@/lib/financeiro/lancamento";

const NOVA = "/financeiro/contas-receber/nova";

/**
 * NOVA RECEITA ▾, como no Conta Azul (pergunta 9, Edione 09/12, 23:25). Cada opção leva a um lugar que existe:
 *  - Preencher com a ajuda da IA (com o módulo Frivo IA), a primeira e com a etiqueta Novidade, como lá: a Nova receita
 *    com o Ler documento aberto (XML da nota, foto ou PDF do documento; prova de 22/12, linha 60);
 *  - Receita de serviço: a fila "OS a faturar", de onde sai o Faturar da OS (a venda de serviço com nota);
 *  - Receita de produto: o formulário com a categoria de venda de produtos (o Frivo não emite nota de produto);
 *  - Receita diversa: o formulário da Nova receita.
 */
export function BotaoNovaReceita() {
  const { pode } = usePermissoes();
  const veOs = pode("ordens", "visualizar");
  const comIa = useModulos().tem("frivoIa");
  return (
    <MenuAcoes rotulo="Nova receita" semIcones largura="min-w-60" ocupado={false} dadosGatilho={{ "data-nova-receita": "" }}
      classeGatilho="inline-flex items-center gap-2 bg-primary-500 hover:bg-primary-600 text-white px-4 py-2 rounded-lg text-sm font-semibold transition-all shadow-sm hover:shadow"
      gatilho={<><Plus className="w-4 h-4" aria-hidden /> <span>Nova<span className="max-sm:sr-only"> receita</span></span> <ChevronDown className="w-4 h-4" /></>}>
      {() => (
        <>
          {comIa && (
            <ItemMenu id="receita-ia" icone={ScanLine} href={`${NOVA}?ler=1`}>
              Preencher com a ajuda da IA<StatusPill tom="acento" tamanho="sm" className="ml-auto">Novidade</StatusPill>
            </ItemMenu>
          )}
          <ItemMenu id="receita-servico" icone={Wrench} href={URL_OS_A_FATURAR}
            desabilitado={!veOs} motivo={veOs ? null : "Sem acesso às ordens de serviço."}>Receita de serviço</ItemMenu>
          <ItemMenu id="receita-produto" icone={Package} href={`${NOVA}?receita=${PARAM_RECEITA_PRODUTO}`}>Receita de produto</ItemMenu>
          <ItemMenu id="receita-diversa" icone={FilePlus2} href={NOVA}>Receita diversa</ItemMenu>
        </>
      )}
    </MenuAcoes>
  );
}
