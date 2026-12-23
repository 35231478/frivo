import { PageHeader } from "@/components/ui/page-header";
import { EmailTemplatesClient } from "@/components/config/email-templates-client";

export function TelaEmailTemplates() {
  return (
    <div >
      <PageHeader title="Modelos de e-mail" description="Remetente, assunto e corpo dos e-mails automáticos" backHref="/configuracoes/email" />
      <div className="bg-white rounded-card border border-surface-border p-4 sm:p-6">
        <EmailTemplatesClient />
      </div>
    </div>
  );
}
