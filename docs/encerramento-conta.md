# Encerramento de conta (LGPD, 23/12/2026)

Configurações › Encerrar conta. Só o administrador da empresa.

## O pedido

1. A tela oferece o **Backup da conta** (a exportação completa: `docs/exportar-dados.md`) e mostra o que está em aberto: boletos emitidos, notas em transmissão, assinatura do Frivo ativa, arquivos e contatos no portal.
2. O administrador digita o nome da empresa e a senha (ou o código da verificação em duas etapas).
3. A empresa fica inativa (`empresas.ativo = false`) e nasce um registro em `empresa_encerramentos`, com o último dia para reativar.

A assinatura do Frivo é **cancelada no Asaas antes** de a conta fechar, com as faturas em aberto. Se o Asaas não responder, a conta não encerra: nunca fica uma conta fechada sendo cobrada. Quem reativa usa normalmente até o fim do mês pago e depois precisa assinar de novo: é a única coisa que a reativação não devolve. O teste grátis não muda.

A empresa em somente leitura por falta de pagamento também pode gerar o backup, encerrar e reativar.

## Durante o prazo

| Quem | O que acontece |
|---|---|
| Administrador | Entra em somente leitura. Pode exportar, mexer na própria conta (senha, foto) e reativar |
| Outros usuários, app do colaborador, portal | Não entram; a sessão aberta cai na requisição seguinte. O que está no app sem enviar continua no aparelho |
| Régua, lembretes, faturamento, recorrências, resumos, Frivo IA | Param |
| Conferência das NFS-e e dos boletos já emitidos | Continua: a nota em transmissão e o boleto pago precisam fechar |
| Links já enviados (orçamento, relatório, boleto, QR) | Continuam abrindo |

Reativar é um clique e devolve tudo como estava: nada foi mudado além de `ativo` e da assinatura cancelada. O dono do Frivo também reativa em Empresas, mesmo depois do prazo.

## O prazo

90 dias por padrão, de 30 a 365, em Empresas › Encerramentos (só o dono do Frivo; tabela `plataforma_config`). Mudar o prazo vale para os próximos pedidos.

## O fim do prazo

A rotina `/api/cron/encerramentos` (diária, 08:59 em Brasília):

- avisa os administradores por e-mail 30, 7 e 1 dia antes. O remetente é o do Frivo (`FRIVO_EMAIL_API_KEY` e `FRIVO_EMAIL_REMETENTE`); sem eles, o da própria empresa. Sem nenhum dos dois, o aviso não sai e a rotina tenta de novo no dia seguinte;
- depois do último dia, **grava a lista do que apagaria**, por tabela, e o administrador deixa de entrar.

**Nada é apagado.** A exclusão não está escrita: só depois de as listas serem conferidas e das respostas abaixo.

## O destino de cada tabela

Em `lib/encerramento/classificacao.ts`:

- **Guardar por lei**: notas e registros fiscais, 5 anos contados de 1º de janeiro do ano seguinte (CTN, arts. 173, 174 e 195).
- **Apagar**: cadastro e contato de cliente, conversas, fotos, acessos, integrações.
- **A decidir**: tudo o que tem dúvida jurídica e toda tabela nova ainda sem classificação.

Marcas de leitura de conversa e tentativas de login não têm a empresa na tabela e não aparecem na lista; entram junto com o usuário quando a exclusão for escrita.

## Dúvidas jurídicas em aberto

1. Folha, admissão, documentos e exames do colaborador: por quantos anos guardar.
2. Contas a receber, contas a pagar e extratos: se a empresa que sai precisa que o Frivo guarde a escrituração, ou se basta entregar o Backup da conta.
3. Contratos, orçamentos aprovados e aceites: prazo de prescrição a adotar.
4. PMOC, ART, laudos e histórico de OS: prazo e quem responde pela guarda.
5. Trilha de acesso e prova do pedido: por quanto tempo o Frivo guarda.
6. Notas: se o prazo de 5 anos vale também para o arquivo guardado no Frivo, já que a empresa leva o XML no backup.
7. Cópias de segurança do banco: em quanto tempo o dado apagado sai delas.
