# @title: Enum, match and a state machine
# @level: 2
# @tags: enum, match, pattern matching, state machine

from dataclasses import dataclass
from enum import Enum, auto


class State(Enum):
    DRAFT = auto()
    PENDING = auto()
    PAID = auto()
    SHIPPED = auto()
    CANCELLED = auto()


@dataclass
class Event:
    kind: str
    amount: float = 0.0


def transition(state: State, event: Event) -> State:
    match state, event:
        case State.DRAFT, Event(kind="submit"):
            return State.PENDING
        case State.PENDING, Event(kind="pay", amount=a) if a > 0:
            return State.PAID
        case State.PAID, Event(kind="ship"):
            return State.SHIPPED
        case (State.DRAFT | State.PENDING), Event(kind="cancel"):
            return State.CANCELLED
        case _, Event(kind=kind):
            raise ValueError(f"cannot {kind} when {state.name}")


def parse(cmd: str) -> Event:
    match cmd.split():
        case ["pay", amount]:
            return Event("pay", float(amount))
        case [kind]:
            return Event(kind)
        case _:
            raise ValueError(f"bad command: {cmd!r}")


if __name__ == "__main__":
    state = State.DRAFT
    for cmd in ["submit", "pay 49.90", "ship", "cancel"]:
        try:
            state = transition(state, parse(cmd))
            print(f"{cmd:<10} -> {state.name}")
        except ValueError as exc:
            print(f"{cmd:<10} !! {exc}")
