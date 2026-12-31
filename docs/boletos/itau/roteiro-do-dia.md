# Itaú: roteiro do dia da ligação

Uma folha para seguir na ordem, com o e-mail do Itaú aberto ao lado. O detalhe de cada campo está no
[passo a passo](passo-a-passo.md). Tudo é digitado na tela do Frivo: **Client ID, token, certificado e chave não vão
para chat, e-mail, print nem documento**. O Inter continua emitindo como hoje durante todo o roteiro.

## Antes de começar

- [ ] O e-mail do Itaú chegou com o **Client ID** e o **token temporário**. O token vale 7 dias e **uma vez só**.
- [ ] O gerente confirmou a **cobrança por API, carteira 109**, e a agência e a conta com dígito.
- [ ] Em **Configurações › Dados da empresa**, a **cidade** e o **estado** estão preenchidos: vão no pedido do certificado.
- [ ] Para o QR Pix no boleto: o gerente ativou o **Pix Bolecode** e a chave Pix está nessa conta. Sem isso, deixar para depois.
- [ ] O gerente confirmou que a **tarifa do boleto é debitada à parte**, sem sair do valor creditado. Descontada do
      crédito, a linha do extrato não casa com a conta recebida.
- [ ] A conta do Itaú (banco 341) existe em **Contas financeiras**.
- [ ] Se já saiu boleto do Itaú por outro sistema: anotar o **último nosso número**.
- [ ] Há um cliente com CPF ou CNPJ e endereço completo, de alguém da própria empresa, para o primeiro boleto.

## Parte 1: ligar em Teste

Em **Configurações › Integrações bancárias › Itaú**.

| | O que fazer | O que deve aparecer | Se não aparecer |
|---|---|---|---|
| 1 | Colar o **Client ID** e o **Token temporário**, e clicar em **Gerar certificado**. Não mexer em outro campo antes: o botão só liga assim. O **Client Secret** fica em branco | "Certificado gerado e salvo, válido até dd/mm/aaaa. O Client Secret veio junto e também ficou salvo." | O motivo aparece logo abaixo do botão. Ver a tabela "Se der errado" |
| | Depois de gerar, a linha **Próximo passo**, no alto da gaveta, diz o que falta preencher | "Certificado salvo. Falta preencher…" | |
| 2 | Preencher **Agência** (4 números), **Conta com dígito** e **Carteira** 109 | Os três campos sem aviso | Conferir com o contrato: só números, sem traço |
| 3 | **Próximo nosso número**: 1, ou o último do outro sistema mais 1 | O número digitado | |
| 4 | **Conta de recebimento**: a conta do Itaú | O nome da conta | Cadastrar em Contas financeiras e voltar |
| 5 | **Pix no boleto**: só com o Bolecode confirmado; ligar e informar a **Chave PIX** | A chave digitada | "Chave Pix inválida": usar a chave como está cadastrada no Itaú |
| 6 | **Modo: Teste** e **Salvar** | "Integração do Itaú salva." | O motivo aparece em vermelho, no pé da gaveta |
| 7 | **Testar conexão** | "Conexão com o Itaú funcionando" | Ver a tabela "Se der errado" |
| 8 | **Ligar** | "Itaú ligado." | |

O Testar conexão confere o Client ID, o Client Secret e o certificado. **Agência, conta e carteira só são conferidas no
primeiro boleto**: por isso a Parte 2 vem antes de Produção.

## Parte 2: um boleto em Teste

1. Criar uma conta a receber de valor pequeno para o cliente separado, com a **conta do Itaú** como conta de recebimento.
2. Na linha dela, **Gerar cobrança**.
3. Deve aparecer, em azul: "Itaú em modo teste: o banco conferiu este boleto e ele está certo, mas não foi registrado."
4. Em vermelho, a mensagem traz o campo e o motivo que o banco devolveu. Corrigir e repetir até ficar azul.

Em Teste nenhum boleto existe no banco, e o cliente não recebe nada. Os contratos com conta do Itaú também não emitem:
**não deixar o Itaú em Teste de um dia para o outro**. Se for parar no meio, clicar em **Desligar**.

## Parte 3: Produção

| | O que fazer | O que deve aparecer | Se não aparecer |
|---|---|---|---|
| 1 | Trocar para **Modo: Produção** e **Salvar** | "Integração do Itaú salva." e, em **Aviso de pagamento**, "Registrado no Itaú em dd/mm/aaaa" | "Aviso de pagamento não registrado": dá para seguir. A baixa sai na conferência diária. Salvar de novo mais tarde |
| 2 | **Gerar cobrança** na mesma conta da Parte 2 | O boleto com linha digitável (e o QR Pix, se ligado) | Ver a tabela abaixo. **Não clicar várias vezes** |
| 3 | **Baixar PDF** e abrir o link do cliente no celular | Nome da empresa, valor, vencimento e código de barras certos | Cancelar o boleto e avisar o suporte |
| 4 | Conferir no aplicativo do banco, lendo o código de barras **sem pagar** | O nome da empresa e o valor | Não mandar a clientes. Falar com o gerente |
| 5 | Mandar ao Itaú o PDF desse boleto, para a homologação | O retorno do Itaú | |
| 6 | Pagar esse boleto | A conta a receber passa a **Recebido**, na conta do Itaú | Esperar 1 dia útil. Depois, **Conferir no banco**, no detalhe da conta |

Pago e baixado, o Itaú está pronto. Só então emitir em lote ou escolher a conta do Itaú nos contratos.

## Se der errado

| Mensagem | O que é | O que fazer |
|---|---|---|
| "No Client ID está um token", "igual ao Client ID", "incompleto" ou "venceu em…" | O Frivo viu antes de enviar: **o token não foi gasto** | Conferir os dois no e-mail e clicar de novo. Vencido: pedir outro |
| "Falta a cidade…" | O endereço da empresa está incompleto, e **o token não foi gasto** | Preencher em Dados da empresa e voltar |
| "O Itaú recusou o token temporário" | Venceu, já foi usado ou é de outro Client ID | Conferir se os dois são do mesmo e-mail. São: pedir outro token ao gerente |
| "Repita com o mesmo token" | O banco não respondeu ou caiu | Clicar de novo com o mesmo token. Recusado: ele já foi usado, pedir outro |
| "Certificado salvo. Falta o Client Secret" | O banco mandou só o certificado | Pedir o Client Secret ao gerente e preencher em Conexão. Não gerar outro certificado |
| "Ainda em emissão no banco" | O Itaú aceitou o boleto e ainda registra | Esperar alguns minutos e usar **Conferir boleto no banco**. Não é preciso emitir outro |
| "O Itaú recusou o Client ID ou o Client Secret" | Um dos dois não bate | Conferir o Client ID no e-mail. Certo e continua: token novo e **Gerar certificado** |
| "O Itaú recusou o certificado: ele venceu" ou "O certificado do Itaú venceu em…" | O certificado vale 1 ano | Token novo, **Trocar** e **Gerar certificado** |
| "O Itaú recusou o certificado: confira se ele é desta aplicação" | Certificado de outro Client ID | Gerar de novo, com o Client ID e o token do mesmo e-mail |
| "O certificado e a chave do Itaú não são do mesmo par" | Só para quem enviou os arquivos | Enviar o .crt e o .key do mesmo pedido |
| "Não foi possível falar com o Itaú agora" | O banco está fora ou lento | Esperar alguns minutos e repetir o **Testar conexão** |
| "O Itaú recusou o boleto (400): … campo: motivo" | Um dado do boleto está errado | Corrigir o campo que a mensagem diz e gerar de novo |
| "Antes de emitir de novo, confira no Itaú se saiu o boleto de nosso número…" | O banco não respondeu: o boleto pode existir | Procurar o número no Itaú. Existe: cancelar lá. Não existe: gerar de novo |
| "Já existe lá um aviso de um cadastro anterior" | O Itaú tem este endereço cadastrado, com um segredo que o Frivo não conhece | Pedir ao gerente para excluir o aviso e salvar de novo. Até lá, a conferência diária baixa |
| "Os nossos números do Itaú acabaram" | A faixa da carteira terminou | Falar com o gerente |

**Para voltar atrás a qualquer hora:** Itaú › **Desligar**. O que foi digitado fica salvo, e as cobranças seguem pelo
Inter. O boleto do Itaú já emitido continua valendo no banco.

## Depois, no dia a dia

- **Pago a menor:** entra o valor que veio, e a conta continua em aberto com o resto.
- **Pago depois de vencido:** os juros e a multa entram separados do valor.
- **Pago duas vezes:** a conta avisa. O segundo valor é devolvido ou acertado com o cliente.
- **Tarifa do Itaú no extrato:** na conciliação, lançar como despesa em **Novo lançamento**.
- **O certificado vence em 1 ano:** a tela **Pendências** avisa 30 dias antes. O token novo é pedido ao gerente.
