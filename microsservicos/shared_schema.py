import typing
import strawberry

@strawberry.type
class Categoria:
    nome: str

@strawberry.type
class Produto:
    id_produto: int
    nome: str
    categoria: str
    preco: float | None
    estoque: int | None