# Produto — unidade de uso (estoca em kg, usa em metro)

🔵 **SQL aditivo e idempotente:** `prisma/sql/2027-03-27_produto_unidade_uso.sql` (rodar **antes do merge**).
- **Duas colunas novas em `produtos`**, opcionais e vazias em toda linha: `unidade_uso` (TEXT) e `fator_uso` (DECIMAL 14,6).
- Nenhuma tabela nova, nenhum enum, nenhuma linha alterada. Conferido em `tests/unit/sql-produto-unidade-uso.test.ts`.

## O que muda

No cadastro do produto (Configurações › Produtos), dois campos opcionais:
- **Unidade de uso** (ex.: m) — a mesma lista de unidades do estoque; vazio = "a mesma do estoque";
- **1 unidade de uso vale (na unidade do estoque)** — o fator (ex.: tubo de cobre 1/4: **1 m = 0,123 kg**).

Os dois juntos ou nenhum; o fator é maior que zero (até 6 casas) e a unidade de uso é diferente da de estoque (o erro cai
no campo). **Sem eles, nada muda.**

Com a unidade de uso, a pessoa **digita em metro** e o sistema **guarda e baixa em kg**, mostrando os dois
("5 m · 0,615 kg"):

| Onde | O que aparece |
|---|---|
| **Kit de material** (editor) | Quantidade em m; embaixo, o que vai para o kit em kg |
| **Serviço › Materiais padrão** | Produto solto em m (com o kg embaixo); os itens do kit "6 m · 0,738 kg" |
| **Orçamento › Materiais e peças** | Padrão "3 m · 0,369 kg"; Qtd em m, com o kg embaixo |
| **OS › itens** (editar e só leitura) | O mesmo painel do orçamento |
| **Estoque › A separar** (separação da OS) | Necessário "6 m · 0,738 kg"; separa em kg |
| **Documento do cliente** (link e PDF) | O material em metro ("Tubo de cobre 1/4 · 5 m"), sem valor, como sempre |

O estoque, o razão, a separação, o consumo e a devolução continuam **só em kg** (a unidade do estoque).

## Contas (à mão, no teste)
- 5 m × 0,123 = **0,615 kg**; 0,615 ÷ 0,123 = **5 m**.
- Kit com 3 m = **0,369 kg**; o serviço com 2 kits = 0,738 kg = **6 m**.
- 2,5 m × 0,123 = 0,3075 → **0,308 kg** (o estoque guarda 3 casas; a tela mostra o metro com até 2).

## Testes
- `produto-unidade-uso` (puro): conversão, o texto com as duas unidades, a conferência do cadastro, o documento do cliente.
- `produto-unidade-uso-pg` (PostgreSQL real): cadastro pela rota (criar, recusar no campo, editar conferindo o que vale
  depois), kit e serviço gravando em kg, o orçamento materializando em kg, a separação mostrando os dois.
- `produto-unidade-uso-ui` (DOM real): o painel de materiais do orçamento em metro (gravando kg) e o campo do kit/composição.
- `sql-produto-unidade-uso`: o SQL.
