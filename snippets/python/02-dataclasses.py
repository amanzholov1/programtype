# @title: Dataclasses and typing
# @level: 1
# @tags: dataclass, typing, sorting, property

from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal


@dataclass(frozen=True)
class Item:
    sku: str
    price: Decimal
    qty: int = 1

    @property
    def total(self) -> Decimal:
        return self.price * self.qty


@dataclass
class Order:
    id: int
    customer: str
    created: date = field(default_factory=date.today)
    items: list[Item] = field(default_factory=list)

    def add(self, sku: str, price: str, qty: int = 1) -> "Order":
        self.items.append(Item(sku, Decimal(price), qty))
        return self

    @property
    def total(self) -> Decimal:
        return sum((i.total for i in self.items), Decimal("0"))


def main() -> None:
    orders = [
        Order(1, "ann").add("book", "12.50", 2).add("pen", "1.20", 5),
        Order(2, "bob").add("laptop", "999.99"),
        Order(3, "cid").add("mug", "8.00", 3),
    ]
    for order in sorted(orders, key=lambda o: o.total, reverse=True):
        print(f"#{order.id} {order.customer:<4} {order.total:>8}")

    biggest = max(orders, key=lambda o: o.total)
    print("biggest:", biggest.customer, len(biggest.items), "items")


if __name__ == "__main__":
    main()
