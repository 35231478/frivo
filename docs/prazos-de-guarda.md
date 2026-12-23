# Prazos de guarda (LGPD, 23/12/2026)

Empresas › Prazos de guarda. Só o dono do Frivo.

A tela mostra, para a empresa escolhida e por assunto: quanto está guardado (registros, arquivos e tamanho), desde quando, o prazo, o motivo e quanto **venceria hoje**.

**Só prévia.** Não existe comando de exclusão, e nenhuma rotina agendada lê estes prazos. As contas rodam quando a tela abre. `tests/unit/guarda-regras.test.ts` reprova os dois.

## O prazo

Em meses, por assunto, igual para todas as empresas (`plataforma_config.prazos_guarda`). O que não foi mudado usa o sugerido de `lib/guarda/regras.ts`. O motivo escrito na tela nunca traz o número: ele vem da configuração.

| Assunto | Sugerido | Conta |
|---|---|---|
| Ordens de serviço, fotos e anexos | 60 meses | da conclusão ou do cancelamento da OS |
| Financeiro | 60 meses | de 1º de janeiro do ano seguinte ao da baixa |
| Notas fiscais | 60 meses (mínimo legal) | de 1º de janeiro do ano seguinte ao da emissão |
| Folha e colaboradores | 360 meses | da demissão |
| Contratos, propostas e obras | 120 meses | do fim do contrato ou do registro |
| PMOC, ART e laudos | 120 meses | do fim da vigência |
| Chat e WhatsApp | 24 meses | da mensagem |
| Registros de acesso | 12 meses (mínimo de 6) | do registro |
| Cadastros e configurações | sem prazo | não vence enquanto a conta existe |

Só notas e registros de acesso têm o prazo tratado como legal. Os outros são sugestão e aparecem como "Prazo a confirmar com o jurídico".

## O que nunca vence

O registro em aberto: OS não concluída, conta a receber ou a pagar sem baixa, contrato em vigor, colaborador na empresa ou inativo sem data de demissão. O que está preso a ele (foto, resposta, documento, pagamento) segue a mesma regra. Conta parcelada fica de fora, porque as parcelas podem estar abertas.

## Fora da conta

- Marcas técnicas sem empresa na tabela (tentativas de login).
- O tamanho só soma o que tem o tamanho gravado; foto e documento antigos sem ele contam como registro.

## Antes de existir exclusão

1. O jurídico confirma os prazos sugeridos, em especial folha, contratos e PMOC.
2. O Edione confere a prévia das empresas.
3. A exclusão nasce desligada e com a mesma lista desta tela.
