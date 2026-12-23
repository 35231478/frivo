# Cadastro público da empresa (/teste-gratis)

Quem ainda não é cliente entra sozinho: escolhe o plano, cadastra a empresa pelo CNPJ, confirma o e-mail e já entra na
Implantação com o teste grátis correndo.

## Como liga

| Variáveis na Vercel                                   | O que acontece                                                        |
|-------------------------------------------------------|-----------------------------------------------------------------------|
| nenhuma (padrão)                                      | `/teste-gratis` continua com o contato de vendas. As rotas dão 404.   |
| `CADASTRO_PUBLICO=ligado`, sem a chave do Asaas       | Continua desligado: a empresa nasceria sem teste e com uso livre.     |
| `CADASTRO_PUBLICO=ligado` e `ASAAS_API_KEY`           | `/teste-gratis` vira o formulário.                                     |

Sem nenhum plano ativo com valor e dias de teste, a página também volta ao contato de vendas.

O e-mail de confirmação sai do remetente do Frivo (`FRIVO_EMAIL_API_KEY` e `FRIVO_EMAIL_REMETENTE`, os mesmos dos
avisos da assinatura). Sem eles, sai pelo e-mail configurado na empresa do dono do Frivo. Sem nenhum dos dois, em
produção o pedido não vale e a tela pede para tentar de novo. No QA local, a tela mostra o link para abrir.

## O caminho

1. **Plano:** os planos ativos com valor e teste grátis, com o preço, os dias grátis, os limites e os recursos.
2. **Empresa:** o CNPJ. "Consultar" (ou sair do campo) preenche razão social, nome fantasia, e-mail e telefone pela
   Receita. CNPJ que não está ativo na Receita é recusado.
3. **Responsável:** nome e e-mail de acesso, que vira o login do 1º administrador. Cupom opcional (o link
   `/teste-gratis?cupom=FUNDADOR` já vem preenchido).
4. **Aceite** dos termos de uso e da política de privacidade.
5. **Confira o e-mail:** o link vale 24 horas e serve uma vez. Pedir de novo troca o link.
6. **Criar a senha:** nascem a empresa (com os padrões de sempre), o 1º administrador com a senha escolhida e o teste
   grátis do plano (com o cupom, se valer). A pessoa entra e cai na Implantação.

Nada é criado antes da confirmação: o pedido fica em `cadastros_publicos`, com só o hash do token.

## Proteções

- **Cadastro em massa:** limite por IP (5 pedidos por hora), por e-mail (3) e por CNPJ (3); teto de 100 pedidos por
  dia somando todos; a consulta do CNPJ tem limite próprio por IP (20 por hora), e o link errado também (20).
- **Robô:** campo escondido e tempo mínimo de 4 segundos no formulário (carimbo assinado pelo servidor). O robô
  recebe a mesma resposta de sucesso e nada é gravado.
- **CNPJ repetido:** o de uma empresa que já usa o Frivo é recusado na consulta, no pedido e de novo ao criar a senha
  (o CNPJ é único no banco). Um link por vez para o mesmo CNPJ.
- **E-mail que já é login:** a tela segue igual (ninguém descobre quem usa o Frivo) e chega a esse e-mail um aviso de
  que ele já tem acesso, com o caminho do login.
- **Dois cliques ao criar a senha:** o link é marcado como usado antes de criar a empresa; só uma nasce.
- **O teste não começa** (plano tirado do ar, cupom que acabou): sem o cupom, tenta o teste do plano; se nem assim, a
  empresa fica com a cobrança ligada e escolhe o plano em Plano e faturamento. Nunca fica com uso livre.

## SQL

`prisma/sql/2027-07-02_cadastro_publico.sql`: cria só a tabela `cadastros_publicos` e os índices dela. Aditivo,
idempotente (testado rodando 3 vezes) e igual ao que o Prisma espera (`migrate diff` vazio).

## Testes

- `tests/unit/cadastro-publico-pg.test.ts` (PostgreSQL real): desligado, robô, campos, CNPJ repetido e baixado,
  e-mail que já é login, limites e teto do dia, o caminho inteiro, dois cliques, link vencido e trocado, CNPJ que virou
  empresa no meio, cupom, plano tirado do ar e e-mail que não saiu.
- `tests/unit/cadastro-publico-ui.test.ts`: o formulário e a criação da senha num DOM de verdade.
- `tests/unit/sql-cadastro-publico.test.ts`: o SQL.

## Prints

Em `docs/cadastro-publico/prints/`, a 1440 e a 390: `02-formulario`, `03-cnpj-consultado`, `04-erros`,
`05-confira-o-email`, `06-criar-senha`, `07-implantacao` e `08-link-usado`. Desligada, a página é a de hoje (o contato de
vendas). Base local de QA, consulta da Receita simulada (o ambiente de testes não alcança a Receita).
