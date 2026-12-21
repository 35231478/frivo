# Robô: e-mails (capturados no simulador, nunca enviados)

Rodada **completo** de 2026-12-18 23:16 (UTC), 1 min. Gerado por `tests/robo/emails.mjs`: não editar à mão.

Nenhum e-mail sai: o robô sobe um simulador do Resend em localhost (o SDK fala com ele por `RESEND_BASE_URL`; o resto da rede segue bloqueado) e liga, só durante a suíte, uma configuração de e-mail de teste com chave falsa.

Os e-mails saem das ações de verdade (e-mail de teste, orçamento por e-mail, recuperação de senha do sistema e do portal, link da OS, confirmação do serviço, documento do PMOC e as rotinas de lembrete). Cada um é conferido: assunto e corpo sem variável sobrando nem valor vazado, acentos certos, os dados certos (número e valor do orçamento, número da OS, nome do PMOC) e cada link abre no próprio sistema, nunca 404 ou 500. Os e-mails capturados ficam no artefato (`emails/capturados.json`).

## Resumo

| Grupo | Verificações | ok | Achados |
|---|---|---|---|
| gatilhos | 10 | 10 | — |
| dados | 7 | 7 | — |
| e-mails | 7 | 6 | ROBO-03 |

## Achados

| Código | Severidade | Grupo | Etapa | O que aconteceu |
|---|---|---|---|---|
| ROBO-03 | Média | e-mails | documento do PMOC por e-mail: "PMOC PMOC 2026/2027 — Clínica Vitta — Polar Climatização" | palavra repetida no assunto: "PMOC PMOC" |

## Todas as verificações

### gatilhos

- ok · e-mail de teste (Configurações): 1 e-mail(s): "Teste de configuração — Frivo"
- ok · orçamento enviado por e-mail: 1 e-mail(s): "Orçamento Nº 2425 — Polar Climatização"
- ok · recuperação de senha (sistema): 1 e-mail(s): "Criar nova senha — Polar Climatização"
- ok · recuperação de senha (portal): 1 e-mail(s): "Nova senha do portal do cliente — Polar Climatização"
- ok · link da OS por e-mail: 1 e-mail(s): "Ordem de serviço OS-1181 — Polar Climatização"
- ok · confirmação do serviço (aceite): 1 e-mail(s): "Confirme o serviço da OS-1181 — Polar Climatização"
- ok · documento do PMOC por e-mail: 1 e-mail(s): "PMOC PMOC 2026/2027 — Clínica Vitta — Polar Climatização"
- ok · rotina /api/email/processar-lembretes: 0 lembrete(s)
- ok · rotina /api/cron/orcamentos-a-fazer: 0 lembrete(s)
- ok · rotina /api/cron/lembretes-pedido: 0 lembrete(s)

### dados

- ok · orçamento: número: "2425" no e-mail
- ok · orçamento: valor: "2.469,12" no e-mail
- ok · recuperação (sistema): destinatário: vai para quem pediu
- ok · recuperação (portal): destinatário: vai para quem pediu
- ok · link da OS: número da OS: "OS-1181" no e-mail
- ok · aceite: número da OS: "OS-1181" no e-mail
- ok · PMOC: nome do plano: "PMOC 2026/2027 — Clínica Vitta" no e-mail

### e-mails

- ok · e-mail de teste (Configurações): "Teste de configuração — Frivo": forma ok, 0 link(s) abrem
- ok · orçamento enviado por e-mail: "Orçamento Nº 2425 — Polar Climatização": forma ok, 1 link(s) abrem
- ok · recuperação de senha (sistema): "Criar nova senha — Polar Climatização": forma ok, 1 link(s) abrem
- ok · recuperação de senha (portal): "Nova senha do portal do cliente — Polar Climatização": forma ok, 1 link(s) abrem
- ok · link da OS por e-mail: "Ordem de serviço OS-1181 — Polar Climatização": forma ok, 1 link(s) abrem
- ok · confirmação do serviço (aceite): "Confirme o serviço da OS-1181 — Polar Climatização": forma ok, 1 link(s) abrem
- falhou **ROBO-03** · documento do PMOC por e-mail: "PMOC PMOC 2026/2027 — Clínica Vitta — Polar Climatização": palavra repetida no assunto: "PMOC PMOC"

