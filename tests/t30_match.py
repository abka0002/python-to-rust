"""The match statement over literals, constants and alternatives."""
from enum import Enum


class Suit(Enum):
    HEARTS = 1
    SPADES = 2
    CLUBS = 3
    DIAMONDS = 4


def http_status(code: int) -> str:
    match code:
        case 200:
            return "OK"
        case 301 | 302:
            return "Redirect"
        case 404:
            return "Not found"
        case _:
            return "Other"


def command(word: str) -> int:
    match word:
        case "go" | "walk":
            steps = 1
        case "run":
            steps = 3
        case "stop":
            steps = 0
        case _:
            steps = -1
    return steps


def colour(suit: Suit) -> str:
    match suit:
        case Suit.HEARTS | Suit.DIAMONDS:
            return "red"
        case Suit.SPADES | Suit.CLUBS:
            return "black"


def classify(n: int) -> str:
    match n:
        case 0:
            return "zero"
        case 1 if n > 0:
            return "one"
        case other:
            if other < 0:
                return "negative"
            return f"many ({other})"


def log(level: str, msg: str):
    match level:
        case "error":
            print("E:", msg)
        case "warn":
            print("W:", msg)
        case _:
            print("I:", msg)


print(http_status(200), http_status(302), http_status(404), http_status(500))
print(command("walk"), command("run"), command("stop"), command("fly"))
print(colour(Suit.HEARTS), colour(Suit.CLUBS), classify(0), classify(1), classify(-4), classify(9))
log("error", "disk full")
log("info", "started")
