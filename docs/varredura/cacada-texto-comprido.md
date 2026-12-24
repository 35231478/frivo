# Caçada: texto comprido, valor alto e aba escondida no celular (34ª volta, 24/12/2026)

Base de QA e uma cópia descartável dela, com dados fictícios. Na cópia, todo nome e toda descrição ganharam um trecho
comprido sem espaço, como um nome de arquivo. Varridas 170 telas do escritório e 13 do portal em 390, e 125 em 1440.
Em outra passada, todo valor em reais da tela virou 1.234.567,89.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| X1 | Nome comprido sem espaço passa da caixa e some cortado, no escritório e no portal | Em 390, PMOC › um plano chamado PMOC_2026_2027_Clinica_Vitta_Torre_Norte: o nome sai da tela e fica por baixo da situação | O texto quebra dentro da caixa. Vale para o sistema todo |
| X2 | Valor da aba Cobrança da OS quebra no meio do número | Em 390, OS com orçamento de R$ 26.195,20: aparecia "26.195,2" e o "0" embaixo | Uma linha por valor no celular, com o número inteiro |
| X3 | A ficha abre numa aba que está fora da vista | Em 390, abrir o cliente na aba Comunicação ou Portal: a faixa mostrava só Geral, Anexos e Histórico | A faixa rola até a aba aberta. Vale em Cliente, Veículo, Equipamento, Local, Orçamento e Desempenho |
| X4 | Centro de custo usado em orçamento ou pedido de compra aparecia como "Não está em uso" ao inativar | Centro escolhido só num orçamento › Inativar | O aviso conta o orçamento, o pedido de compra, o produto e o serviço |
| X5 | Marcar como garantia duas vezes repetia a linha no Histórico | A mesma OS aberta em duas abas › Marcar como garantia nas duas | A segunda vez não muda nada |

## Conferido, sem defeito

- Com 1.234.567,89 em todo valor, as listas, os painéis, os relatórios e o portal não cortam nem empurram a tela.
- Configurações (46 telas) com nome comprido: nada cortado com a regra nova.
- Sessão expirada no meio do preenchimento: o servidor responde "Sessão expirada: nada foi salvo".
- Dezembro de 2026 depois do Pacote W: DRE, Competência, Extrato e Relação de vendas fecham centavo a centavo.
