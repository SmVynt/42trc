package services

type SlotOutcome struct {
	Symbols    [3]string `json:"symbols"`
	WinAmount  int       `json:"winAmount"`
	Multiplier int       `json:"multiplier"`
	Message    string    `json:"message"`
}

// Each ticket is 0.5% of spins. Multipliers include the original bet.
var slotPrizes = [...]struct {
	symbol              string
	tickets, multiplier int
}{
	{"🌴", 10, 2},
	{"🍍", 6, 3},
	{"🐚", 4, 4},
	{"🔔", 2, 8},
	{"💎", 1, 20},
}

const (
	slotTickets = 200
	pairTickets = 100
)

// With five symbols there are 60 ordered pairs (including the odd reel)
// and 60 all-distinct outcomes. Keep every arrangement equally likely per class.
var pairs, misses = slotArrangements()
var slotDraws = slotTickets * len(pairs)

func slotArrangements() (pairs, misses [][3]string) {
	for _, a := range slotPrizes {
		for _, b := range slotPrizes {
			for _, c := range slotPrizes {
				symbols := [3]string{a.symbol, b.symbol, c.symbol}
				switch {
				case a == b && b == c:
					continue
				case a == b || b == c || a == c:
					pairs = append(pairs, symbols)
				default:
					misses = append(misses, symbols)
				}
			}
		}
	}
	return
}

func resolveSlot(draw, bet int) SlotOutcome {
	ticket, variant := draw/len(pairs), draw%len(pairs)
	for _, prize := range slotPrizes {
		if ticket < prize.tickets {
			return SlotOutcome{
				Symbols:    [3]string{prize.symbol, prize.symbol, prize.symbol},
				Multiplier: prize.multiplier, WinAmount: bet * prize.multiplier,
				Message: "Three of a kind!",
			}
		}
		ticket -= prize.tickets
	}
	if ticket < pairTickets {
		return SlotOutcome{Symbols: pairs[variant], Multiplier: 1, WinAmount: bet, Message: "A matching pair returns your bet."}
	}
	return SlotOutcome{Symbols: misses[variant], Message: "No match this time."}
}
