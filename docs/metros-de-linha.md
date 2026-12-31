# Metros de linha no orçamento e na OS

🔵 **SQL aditivo e idempotente:** `prisma/sql/2027-03-28_metros_de_linha.sql` (rodar **antes do merge**, depois do SQL da
unidade de uso — este PR sai do PR da parte 2).
- **18 colunas novas** em seis tabelas, nenhuma tabela nova, nenhum enum, nenhum UPDATE. As booleanas nascem `false` nas
  linhas que já existem (o comportamento de sempre); as outras, vazias. Conferido em `tests/unit/sql-metros-de-linha.test.ts`.

| Tabela | Colunas |
|---|---|
| `kits_material` | `comprimento_padrao`, `valor_metro_adicional` |
| `kit_material_itens` | `escala_comprimento`, `arredonda_cima` |
| `orcamento_servicos`, `os_itens_orcamento` | `metros_linha`, `metros_padrao`, `valor_metro_adicional` |
| `orcamento_materiais`, `os_materiais` | `escala_comprimento`, `arredonda_cima`, `quantidade_por_metro`, `alterado_mao` |

## O kit

No editor do kit (Configurações › Kits de material), dois campos opcionais:
- **Comprimento padrão (m)** — os metros de linha que o kit já cobre (ex.: 3 m);
- **Valor do metro adicional (R$)** — o que o serviço soma por metro a mais (ex.: R$ 150,00).

Com o comprimento, cada item ganha:
- **Acompanha os metros** — a quantidade do item passa a ser **por metro** (tubo de cobre: 1 m por metro; isolamento em
  barra de 2 m: 0,5 por metro). A tela mostra quanto dá no comprimento padrão ("Em 3 m: 2 un");
- **Arredonda para cima (inteiro)** — só para quem acompanha (barra de 2 m: 3 m = 1,5 → **2**; 5 m = 2,5 → **3**).

Os outros itens (suporte, buchas) não mudam com os metros. Sem comprimento, o kit é como sempre.

## Na linha do serviço (orçamento e OS)

O serviço cujo kit tem comprimento ganha, no painel **Materiais e peças**, um campo único **Metros de linha** (padrão = o
comprimento do kit). Ao mudar:
- os itens que **acompanham** se recalculam (o padrão e a quantidade deles) e **não** somam pelo preço de venda;
- o serviço soma **(metros a mais × valor do metro adicional)** — "Metros a mais: + R$ 300,00" no resumo do painel;
- **metros a menos não abatem** (decisão; os materiais diminuem, o preço fica);
- item **mudado à mão** depois disso fica marcado **"alterado à mão"**, **não é sobrescrito** ao mudar os metros (o padrão
  dele acompanha), e a diferença dele soma pela regra de sempre ((quantidade − padrão) × venda). **Voltar ao padrão** (o
  ícone ↺) desfaz.
- Itens fora do kit seguem como hoje. O cliente continua vendo só a lista, sem valores.
- Empresa com a regra **"Cobrado à parte"** (Configurações › Orçamento): os materiais já vão em linha própria pela
  quantidade (que acompanha os metros), então o metro adicional **não** soma no serviço (não cobra duas vezes).

O servidor **refaz** o padrão dos itens que acompanham a partir dos metros (o que veio do navegador não vale) e grava os
metros da linha. **Gerar OS** copia os metros e os materiais; o serviço lançado **direto na OS** também vem com os metros
do kit; a **separação** separa a quantidade recalculada.

## Quantidade do serviço

SQL aditivo: `prisma/sql/2027-07-25_material_por_unidade.sql` (`quantidade_por_unidade` em `orcamento_materiais` e
`os_materiais`, vazia no que já existe).
- A composição e os metros são de **uma unidade** do serviço; o material da linha é esse valor **× a quantidade** (5 m de
  "Metro adicional", 1 m de tubo por metro: 5 m de tubo). Vale para reserva, baixa, custo e compra sugerida.
- Mudar a quantidade refaz o padrão; a quantidade mudada à mão fica. O avulso não multiplica.
- Material com a coluna vazia foi gravado antes da regra e não multiplica, nem ao editar a linha.
- O **valor do metro adicional** continua por linha: não multiplica pela quantidade.

## Contas (à mão, nos testes)
Kit "Linha split": 3 m, R$ 150,00; tubo de cobre (kg, uso em m, 1 m = 0,123 kg) 1 m/m; isolamento 0,5/m arredondando;
suporte 1. Instalação R$ 800,00:
- **3 m**: tubo 0,369 kg (3 m), isolamento 2, suporte 1 → R$ 800,00;
- **5 m**: tubo 0,615 kg (5 m), isolamento 3, suporte 1 → 800 + 2 × 150 = **R$ 1.100,00**;
- 5 m com o isolamento **à mão em 4**: 800 + (4 − 3) × R$ 30 + 300 = **R$ 1.130,00**;
- depois **6 m**: o isolamento fica em 4 (padrão 3), tubo 0,738 kg → 800 + 30 + 3 × 150 = **R$ 1.280,00**;
- **2 m**: materiais diminuem, o serviço fica em R$ 800,00.

## Testes
- `metros-linha` (puro): arredondamento, kit expandido, recálculo, alterado à mão, o servidor refazendo o padrão, a
  conferência do kit.
- `metros-linha-pg` (PostgreSQL real): o kit pela rota (e a recusa no campo), o orçamento pela rota (padrão refeito, totais),
  Gerar OS, o serviço novo na OS, a separação.
- `metros-linha-ui` (DOM real): o campo Metros de linha, "alterado à mão" e "voltar ao padrão"; linha sem metros como sempre.
- `sql-metros-de-linha`: o SQL.
