# Cadastros: ações em lote que faltavam

Pedido: todos os cadastros com ações em lote, como no Conta Azul. Sete listas não tinham a seleção nem a barra.

| Cadastro | Antes | Agora |
|---|---|---|
| Equipes | sem seleção nem exportar; no celular, sem ordenar | seleção, Inativar (com motivo), Reativar, Exportar e ordenar no cartão |
| Tipos de OS, Motivos de pausa, Unidades de medida, Locais de estoque, Marcadores, Classificações | sem seleção | seleção, Inativar, Reativar e Exportar |

- As travas de cada registro valem no lote: o local de estoque padrão, por exemplo, não é inativado e aparece no resultado com o motivo.
- O lote usa a mesma função e a mesma permissão da ação de um registro só. Registro de outra empresa não é encontrado.
- Reativar em lote desfaz o Inativar em lote.

## Ficam sem lote, de propósito

- Usuários (acesso de pessoa, um a um), contas financeiras (saldo e conciliação), modelos de documento e de e-mail (poucos por empresa).
- Naturezas, regras fiscais e séries da NF-e: mudam a nota emitida, um a um.

Testes: `cacada-cadastros-pg` (lote, trava, outra empresa, exportar e filtro) e `dif-field-lote2-ui` (lista de Equipes).
Prints: `prints/cadastros-lote/`.
