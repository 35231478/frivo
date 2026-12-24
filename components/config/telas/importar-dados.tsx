import Link from "next/link";
import { ClipboardCheck } from "lucide-react";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { PageHeader } from "@/components/ui/page-header";
import { ImportarDadosClient } from "@/components/config/importar-dados-client";

/** Configurações › Empresa › Importar dados: todas as planilhas num lugar só (cada uma segue também no seu cadastro) */
export function TelaImportarDados() {
  return (
    <div>
      <PageHeader
        title="Importar dados"
        description="Planilhas de cadastros e de lançamentos"
        dica="Cada planilha tem um modelo para baixar e uma conferência antes de gravar. Clientes vêm primeiro: locais, contatos e equipamentos se ligam a eles pelo CNPJ ou CPF."
        backHref="/configuracoes?aba=empresa"
        actions={<Link href={hrefSecaoConfig("conferencia-mudanca")} scroll={false} className="btn-secondary inline-flex items-center gap-2 text-sm" data-abrir-conferencia><ClipboardCheck className="w-4 h-4" aria-hidden /> Conferência da mudança</Link>}
      />
      <ImportarDadosClient />
    </div>
  );
}
