package services

import "testing"

func TestSlotDistribution(t *testing.T) {
	if len(pairs) != 60 || len(misses) != 60 {
		t.Fatalf("unexpected arrangement counts: %d pairs, %d misses", len(pairs), len(misses))
	}
	const bet = 17
	counts := make(map[[3]string]int)
	multipliers := map[string]int{"🌴": 2, "🍍": 3, "🐚": 4, "🔔": 8, "💎": 20}
	tripleCounts := map[string]int{"🌴": 600, "🍍": 360, "🐚": 240, "🔔": 120, "💎": 60}
	total := 0
	for draw := 0; draw < slotDraws; draw++ {
		r := resolveSlot(draw, bet)
		counts[r.Symbols]++
		a, b, c := r.Symbols[0], r.Symbols[1], r.Symbols[2]
		want := 0
		if a == b && b == c {
			want = multipliers[a]
		} else if a == b || b == c || a == c {
			want = 1
		}
		if r.Multiplier != want || r.WinAmount != bet*want {
			t.Fatalf("wrong payout for draw %d: %+v", draw, r)
		}
		total += r.WinAmount
	}
	if len(counts) != 125 || total*100 != 95*slotDraws*bet {
		t.Fatalf("got %d combinations and total payout %d", len(counts), total)
	}
	for symbols, count := range counts {
		a, b, c := symbols[0], symbols[1], symbols[2]
		want := 77
		if a == b && b == c {
			want = tripleCounts[a]
		} else if a == b || b == c || a == c {
			want = 100
		}
		if count != want {
			t.Errorf("%v occurred %d times, want %d", symbols, count, want)
		}
	}
}
