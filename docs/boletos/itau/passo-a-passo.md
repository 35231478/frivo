# Boletos do Itaú: o passo a passo do Edione

No dia da ligação, seguir a folha curta: [roteiro do dia](roteiro-do-dia.md). Aqui fica o detalhe de cada campo.

O Itaú está pronto no Frivo e **desligado até a credencial existir**: enquanto nada for informado, o cartão do Itaú
em Configurações › Integrações bancárias diz "Desligado até a credencial do Itaú ser informada". Nenhum boleto sai
por ele, e o Inter continua exatamente como está.

Tudo é digitado pelo Edione, direto no Frivo. O Client Secret, o certificado e a chave privada ficam cifrados por
empresa e **nunca voltam para a tela**: depois de salvos, aparecem só como "Salvo", com o botão Trocar. O token
temporário é usado uma vez e não é guardado.

## 1. Antes, aplicar o SQL (uma vez)

`prisma/sql/2027-06-30_itau_pix_certificado.sql` é aditivo e idempotente: três colunas novas em
`integracoes_bancarias`, que ficam desligadas e vazias. Rodar no banco da `DATABASE_URL` de produção **antes do
merge**. Os SQLs anteriores do Itaú (`2027-06-06` a `2027-06-09`) precisam estar aplicados; o de 06-09 já foi
confirmado em produção.

## 2. O que pedir ao gerente do Itaú

1. **Cobrança por API** (Cash Management, carteira 109) na conta PJ, com o **Client ID** e o **token temporário**
   (vale 7 dias), que chegam por e-mail.
2. **Pix Bolecode** (Pix no boleto) na mesma conta, se quiser o QR Pix no boleto. A chave Pix da empresa precisa
   estar cadastrada nessa conta.
3. Confirmar os endereços da API que valem para a empresa (o Itaú anunciou domínios novos em 2026).

## 3. No Frivo, em Configurações › Integrações bancárias › Itaú

1. **Conta do Itaú em Contas financeiras:** cadastrar a conta PJ do Itaú (banco 341), se ainda não existir.
2. **Client ID:** colar o que veio no e-mail.
3. **Certificado:** colar o **token temporário** e clicar em **Gerar certificado**. O Frivo gera a chave, pede o
   certificado ao Itaú e salva o certificado (vale 1 ano), a chave e o Client Secret, tudo cifrado.
   - A cidade e o estado precisam estar em Configurações › Dados da empresa: vão no pedido.
   - Client ID e token trocados, token incompleto ou vencido: o Frivo avisa antes de enviar, e o token não é gasto.
   - Se o token já foi usado ou venceu, a mensagem diz isso, logo abaixo do botão: peça um novo ao gerente.
   - Depois de gerar, a linha **Próximo passo** da gaveta diz o que falta preencher.
   - Quem preferir pode gerar no computador e enviar o .crt e o .key em "Ou gere no computador e envie os arquivos".
4. **Beneficiário:** agência (4 números), conta com dígito e carteira **109**.
5. **Próximo nosso número:** 1, ou acima do último usado se a empresa já emitiu boletos do Itaú por outro sistema.
6. **Conta de recebimento:** a conta do Itaú do passo 1. É ela que escolhe o banco do boleto (item 5 abaixo).
7. **Pix no boleto:** ligar e informar a chave Pix (CNPJ, e-mail, celular ou chave aleatória), só depois que o
   gerente confirmar o Bolecode.
8. **Salvar** e **Testar conexão**: "Conexão com o Itaú funcionando".

## 4. Modo Teste, depois Produção

1. Com o **Modo: Teste**, clicar em **Ligar**. Emitir um boleto de uma conta a receber com a conta do Itaú. O Itaú
   confere e **não registra**: a mensagem é "Itaú em modo teste: o banco conferiu este boleto e ele está certo...".
   Se algo estiver errado, a mensagem traz o campo e o motivo, que o banco devolveu.
2. Trocar para **Produção** e salvar. O Frivo registra no Itaú o **aviso de pagamento**: na gaveta aparece
   "Registrado no Itaú em dd/mm/aaaa". Pago o boleto, o Itaú avisa e a conta a receber é baixada na hora, na conta
   do Itaú. Sem o aviso, a conferência diária baixa.
3. **Homologação do Itaú:** depois do primeiro boleto em Produção, mandar ao Itaú 1 boleto em PDF com o QR code
   (Baixar PDF no Frivo), ou validar a linha digitável no Bankline: Mais › Transmissão de arquivos › Validação.
   Usar como pagador alguém da própria empresa: o boleto pode aparecer no DDA de quem paga.

## 5. Qual banco emite cada boleto

- Conta a receber com a **conta de recebimento do Itaú** sai pelo **Itaú**.
- Conta a receber **sem conta**, ou com a do Inter, sai pelo **Inter**, como hoje.
- Com o Itaú desligado, tudo segue pelo Inter.
- O boleto já emitido fica no banco que o emitiu: consultar, PDF, link público, alterar vencimento, cancelar e baixa
  vão sempre ao banco dele.

## 6. No dia a dia (igual ao Inter)

| Ação | Onde | O que acontece no Itaú |
|---|---|---|
| Gerar boleto | Contas a receber › linha › Gerar cobrança | Registro (efetivação), com Pix se ligado |
| Conferir no banco | Detalhe › Boleto | Consulta; pago vira recebido |
| Alterar vencimento | Editar o vencimento da conta | Instrução de vencimento |
| Cancelar | Ações › Cancelar boleto (pede confirmação: "Cancelar este boleto no Itaú?") | Baixa do boleto |
| Pagamento | Automático (aviso) ou conferência diária | Baixa na conta do Itaú |

**Conciliar:** o boleto pago já entra recebido na conta do Itaú. Depois, em Contas financeiras › Itaú › Importar
extrato, envie o OFX do banco: o Frivo encontra a baixa pelo valor e pelo dia, e **Conciliar** só liga as duas. Nada é
recebido outra vez.

## 7. Se algo der errado (mensagens que o Frivo mostra)

- "Antes de emitir de novo, confira no Itaú se saiu o boleto de nosso número ...": o banco não respondeu e a consulta
  por esse número não achou o boleto. Confira no Itaú. Não saiu: emita de novo. Saiu: cancele lá antes de emitir.
  Quando a consulta acha o boleto, ele é gravado e a mensagem não aparece. Na cobrança automática de contratos, a
  mensagem vira pendência, e só o "Tentar de novo" emite outro.

- "Ainda em emissão no banco": o Itaú aceitou o boleto e ainda o registra (resposta 202). A conta fica com esse número
  e não emite outro. "Conferir boleto no banco" traz a linha digitável e o Pix quando saírem.
- "O Itaú ainda não mostra este boleto": o mesmo caso, ao conferir, cancelar ou mudar o vencimento. Tentar em alguns
  minutos. Depois de um dia sem o banco achar o boleto, Cancelar boleto libera a conta.
- "O Itaú recusou o Client ID ou o Client Secret": conferir o Client ID; gerar o certificado de novo.
- "O Itaú recusou o token temporário": o token vale 7 dias e uma vez só; pedir outro.
- "O certificado do Itaú venceu em dd/mm/aaaa": token novo e Gerar certificado.
- "O Itaú recusou o boleto (400): ... campo: motivo": corrigir o campo indicado (endereço do cliente, vencimento...).
- "Os nossos números do Itaú acabaram": falar com o banco.
- "Para o Pix no boleto, informe a chave Pix" e "Chave Pix inválida": informar a chave cadastrada no Itaú.
- Cartão com "Erro": a última conversa com o banco falhou e o motivo aparece no cartão. Some no próximo sucesso.

## 8. Para testar sem banco (desenvolvimento e demonstração)

Com `ITAU_SIMULADO=1` (nunca na produção da Vercel), o Frivo responde no lugar do Itaú e a gaveta avisa "Banco
simulado". O token temporário pode ser qualquer texto com 8 ou mais caracteres. "Pagar" um boleto simulado:
`POST /api/integracoes/bancos/itau/simulado` com `{ "contaId": "..." }`. O simulado chama o aviso de pagamento do
Frivo pelo caminho de verdade, e a conta é baixada.
