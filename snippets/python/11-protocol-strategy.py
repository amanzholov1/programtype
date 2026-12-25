# @title: Protocol, ABC, strategy pattern
# @level: 2
# @tags: protocol, abc, strategy, dependency injection

from abc import ABC, abstractmethod
from typing import Protocol


class Notifier(Protocol):
    def send(self, to: str, text: str) -> bool: ...


class EmailNotifier:
    def send(self, to: str, text: str) -> bool:
        print(f"email -> {to}: {text}")
        return True


class SmsNotifier:
    def __init__(self, max_len: int = 20) -> None:
        self.max_len = max_len

    def send(self, to: str, text: str) -> bool:
        print(f"sms   -> {to}: {text[: self.max_len]}")
        return len(text) <= self.max_len


class Discount(ABC):
    @abstractmethod
    def apply(self, amount: float) -> float: ...


class Percent(Discount):
    def __init__(self, pct: float) -> None:
        self.pct = pct

    def apply(self, amount: float) -> float:
        return amount * (1 - self.pct / 100)


class Fixed(Discount):
    def __init__(self, off: float) -> None:
        self.off = off

    def apply(self, amount: float) -> float:
        return max(0.0, amount - self.off)


class Checkout:
    def __init__(self, notifier: Notifier, discount: Discount) -> None:
        self.notifier = notifier
        self.discount = discount

    def pay(self, user: str, amount: float) -> float:
        total = round(self.discount.apply(amount), 2)
        self.notifier.send(user, f"charged {total:.2f} for your order")
        return total


if __name__ == "__main__":
    Checkout(EmailNotifier(), Percent(15)).pay("ann@mail.dev", 200)
    Checkout(SmsNotifier(), Fixed(30)).pay("+100200300", 120)
